/**
 * Preflight GitHub Action:
 * Calls Preflight `decide` comparing `baseline_url` (production) vs `candidate_url` (PR preview)
 * and posts a concise verdict, reasons, warnings, and rebate payload comment on the PR.
 */

import { readFileSync } from 'node:fs';

const MARKER = '<!-- preflight-conversion-gate -->';

function formatReasons(raw, fallback = '') {
  if (Array.isArray(raw)) {
    const clean = raw.map((s) => String(s).trim()).filter(Boolean);
    if (clean.length) return clean.join(' ');
  } else if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  const fb = typeof fallback === 'string' ? fallback.trim() : '';
  return fb || 'No summary returned.';
}

async function parseMcpResponse(res) {
  const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
  const rawText = await res.text();
  if (!rawText.trim()) return null;
  if (ct.includes('text/event-stream') || rawText.trimStart().startsWith('event:') || rawText.trimStart().startsWith('data:')) {
    let lastJson = null;
    for (const line of rawText.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) return parsed;
        lastJson = parsed;
      } catch {
        // skip non-JSON SSE frames
      }
    }
    return lastJson;
  }
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

async function assertGitHubOk(res, step) {
  if (res.ok) return;
  const detail = await res.text().catch(() => '');
  throw new Error(
    `GitHub API ${step} failed (HTTP ${res.status}). Ensure your workflow grants \`permissions: { pull-requests: write }\`. ${detail.slice(0, 240)}`.trim(),
  );
}

async function main() {
  const apiKey = (process.env.INPUT_API_KEY || process.env.PREFLIGHT_API_KEY || '').trim();
  const baselineUrl = (process.env.INPUT_BASELINE_URL || '').trim();
  const candidateUrl = (process.env.INPUT_CANDIDATE_URL || '').trim();
  const surface = (process.env.INPUT_SURFACE || 'landing_page').trim();
  const audience = (process.env.INPUT_AUDIENCE || '').trim();
  const goal = (process.env.INPUT_GOAL || '').trim();
  const endpoint = (process.env.INPUT_ENDPOINT || 'https://preflight.tech/api/mcp').trim();
  const ghToken = (process.env.INPUT_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '').trim();

  if (!apiKey) throw new Error('Missing Preflight api_key input.');
  if (!baselineUrl || !candidateUrl) throw new Error('Both baseline_url and candidate_url are required.');

  const variants = [
    { id: 'production', url: baselineUrl, is_baseline: true },
    { id: 'pr_preview', url: candidateUrl },
  ];

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${apiKey}`,
      'X-Preflight-Source': 'github_action',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'decide',
        arguments: {
          variants,
          surface,
          audience,
          goal,
        },
      },
    }),
  });

  const rpc = await parseMcpResponse(res);
  if (!res.ok || rpc?.error || rpc?.result?.isError) {
    const msg = rpc?.error?.message || rpc?.result?.content?.[0]?.text || `HTTP ${res.status}`;
    throw new Error(`Preflight decide failed: ${msg}`);
  }
  const out = rpc.result.structuredContent || JSON.parse(rpc.result.content[0].text);
  const items = (out.items || []).slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
  const winner = items[0]?.id || 'unknown';
  const verdict = out.verdict_status || 'DONE';
  const reason = formatReasons(out.meta?.judge?.why_winner, out.verdict_reason);
  const mutations = Array.isArray(out.next_mutations) ? out.next_mutations.slice(0, 3) : [];
  const warnings = Array.isArray(out.meta?.warnings) ? out.meta.warnings.filter(Boolean) : [];
  const pid = out.prediction_id || '';

  const headline =
    verdict === 'TIED_LOW_SIGNAL'
      ? 'Too close to call (no clear conversion winner)'
      : winner === 'pr_preview'
        ? 'Likely winner: PR preview beats production'
        : 'Likely winner: current production still leads';

  const comment = [
    MARKER,
    `### Preflight Conversion Gate: ${headline}`,
    '',
    `- **Verdict:** \`${verdict}\` · **Surface:** \`${surface}\` · **Prediction ID:** \`${pid}\``,
    `- **Why:** ${reason}`,
    ...(mutations.length ? ['', '**Suggested changes:**', ...mutations.map((m) => `- ${m}`)] : []),
    ...(warnings.length ? ['', '**Notes:**', ...warnings.map((w) => `- ${w}`)] : []),
    '',
    '<details>',
    '<summary>Report live outcomes for a 100% credit rebate</summary>',
    '',
    'Save the exact `variants.json` below and run:',
    '```bash',
    `npx run-preflight report ${pid} --outcomes outcomes.json --variants variants.json --metric cvr`,
    '```',
    '```json',
    JSON.stringify(variants, null, 2),
    '```',
    '</details>',
    '',
    '<sub>Powered by [Preflight](https://preflight.tech).</sub>',
  ].join('\n');

  console.log(comment);

  const eventPath = process.env.GITHUB_EVENT_PATH;
  const repo = process.env.GITHUB_REPOSITORY;
  if (ghToken && eventPath && repo) {
    const ev = JSON.parse(readFileSync(eventPath, 'utf-8'));
    const prNumber = ev?.pull_request?.number || ev?.number;
    if (prNumber) {
      const apiBase = `https://api.github.com/repos/${repo}`;
      const ghHeaders = {
        Authorization: `Bearer ${ghToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      };
      const listRes = await fetch(`${apiBase}/issues/${prNumber}/comments`, { headers: ghHeaders });
      await assertGitHubOk(listRes, 'list PR comments');
      const existing = await listRes.json();
      const prev = Array.isArray(existing) ? existing.find((c) => typeof c.body === 'string' && c.body.includes(MARKER)) : null;
      if (prev) {
        const patchRes = await fetch(`${apiBase}/issues/comments/${prev.id}`, {
          method: 'PATCH',
          headers: ghHeaders,
          body: JSON.stringify({ body: comment }),
        });
        await assertGitHubOk(patchRes, 'update PR comment');
      } else {
        const postRes = await fetch(`${apiBase}/issues/${prNumber}/comments`, {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({ body: comment }),
        });
        await assertGitHubOk(postRes, 'post PR comment');
      }
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
