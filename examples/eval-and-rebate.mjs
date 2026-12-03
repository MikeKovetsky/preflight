/**
 * Zero-dependency Node 18+ example:
 * 1. Compare two variants with Preflight `decide` over Streamable HTTP MCP.
 * 2. Later, submit real post-launch outcomes via `report` for a 100% credit rebate.
 *
 * Run:
 *   export PREFLIGHT_API_KEY=pf_live_...   # mint free ($10) at https://preflight.tech/signup
 *   node examples/eval-and-rebate.mjs
 */

const MCP_URL = process.env.PREFLIGHT_MCP_URL || 'https://preflight.tech/api/mcp';
const API_KEY = process.env.PREFLIGHT_API_KEY || '';

if (!API_KEY) {
  console.error('Set PREFLIGHT_API_KEY first (free $10 key at https://preflight.tech/signup).');
  process.exit(1);
}

async function parseMcpBody(res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  if (ct.includes('text/event-stream') || text.trimStart().startsWith('data:')) {
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) return parsed;
      } catch {
        // skip non-JSON SSE frames
      }
    }
  }
  return JSON.parse(text);
}

async function callTool(name, args) {
  const res = await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  const body = await parseMcpBody(res);
  if (!res.ok || body?.error || body?.result?.isError) {
    throw new Error(body?.error?.message || body?.result?.content?.[0]?.text || `HTTP ${res.status}`);
  }
  return body.result.structuredContent || JSON.parse(body.result.content[0].text);
}

const variants = [
  { id: 'v1', text: 'Your agent writes 50 drafts. Preflight picks which one ships.' },
  { id: 'v2', text: 'AI-powered conversion optimization platform for modern teams.' },
];

const decision = await callTool('decide', {
  surface: 'landing_page',
  audience: 'AI founders and developers using Claude Code or Cursor',
  goal: 'Connect Preflight MCP or claim a free $10 API key',
  variants,
});

console.log('Prediction ID:', decision.prediction_id);
console.log('Verdict:', decision.verdict_status);
console.log('Ranked:', decision.items.map((it) => `#${it.rank} ${it.id} (${it.hybrid_score})`).join(', '));
if (decision.meta?.judge?.why_winner?.length) {
  console.log('Why:', decision.meta.judge.why_winner.join(' '));
}

// After your live split test settles, pass the original `variants` alongside `outcomes`
// (each variant meeting at least one exposure minimum: impressions>=200, clicks>=20,
// conversions>=5, spend>=10, or sample_size>=100) so Preflight verifies the SHA-256
// hashes and refunds 100% of the call cost:
//
// const graded = await callTool('report', {
//   prediction_id: decision.prediction_id,
//   metric_name: 'cvr',
//   higher_is_better: true,
//   variants,
//   outcomes: [
//     { id: 'v1', metric_value: 0.064, impressions: 2500 },
//     { id: 'v2', metric_value: 0.041, impressions: 2500 },
//   ],
// });
// console.log('Rebate:', graded.rebate);
