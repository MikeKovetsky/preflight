/**
 * Preflight GitHub Action:
 * Calls Preflight `decide` comparing `baseline_url` (production) vs `candidate_url` (PR preview)
 * and posts a concise verdict, reasons, and `prediction_id` comment on the PR.
 */

import { readFileSync } from 'node:fs';

const MARKER = '<!-- preflight-conversion-gate -->';

function formatReasons(raw) {
  if (Array.isArray(raw)) {
    const clean = raw.map((s) => String(s).trim()).filter(Boolean);
    return clean.length ? clean.join(' ') : 'No summary returned.';
  }
  const text = typeof raw === 'string' ? raw.trim() : '';
  return text || 'No summary returned.';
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
          variants: [
            { id: 'production', url: baselineUrl, is_baseline: true },
            { id: 'pr_preview', url: candidateUrl },
          ],
          surface,
          audience,
          goal,
        },
      },
    }),
  });

  const rpc = await res.json();
  if (!res.ok || rpc?.error || rpc?.result?.isError) {
    const msg = rpc?.error?.message || rpc?.result?.content?.[0]?.text || `HTTP ${res.status}`;
    throw new Error(`Preflight decide failed: ${msg}`);
  }
  const out = rpc.result.structuredContent || JSON.parse(rpc.result.content[0].text);
  const items = (out.items || []).slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
  const winner = items[0]?.id || 'unknown';
  const verdict = out.verdict_status || 'DONE';
  const reason = formatReasons(out.meta?.judge?.why_winner);
  const mutations = Array.isArray(out.next_mutations) ? out.next_mutations.slice(0, 3) : [];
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
    '',
    `<sub>Report live outcomes after shipping with \`npx preflight-tech report ${pid} ...\` to earn a 100% credit rebate. Powered by [Preflight](https://preflight.tech).</sub>`,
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
      const existing = await fetch(`${apiBase}/issues/${prNumber}/comments`, { headers: ghHeaders }).then((r) => r.json());
      const prev = Array.isArray(existing) ? existing.find((c) => typeof c.body === 'string' && c.body.includes(MARKER)) : null;
      if (prev) {
        await fetch(`${apiBase}/issues/comments/${prev.id}`, {
          method: 'PATCH',
          headers: ghHeaders,
          body: JSON.stringify({ body: comment }),
        });
      } else {
        await fetch(`${apiBase}/issues/${prNumber}/comments`, {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({ body: comment }),
        });
      }
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
