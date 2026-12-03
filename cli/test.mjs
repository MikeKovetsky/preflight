import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, runCli, toVariantInput } from './bin/preflight.mjs';

test('parseArgs parses commands, positionals, and flags', () => {
  const res = parseArgs(['decide', 'Headline A', 'Headline B', '--surface', 'cta', '--json']);
  assert.equal(res.command, 'decide');
  assert.deepEqual(res.args, ['Headline A', 'Headline B']);
  assert.equal(res.flags.surface, 'cta');
  assert.equal(res.flags.json, true);
});

test('toVariantInput handles URLs and plain text strings', () => {
  assert.deepEqual(toVariantInput('https://example.com', 0), { id: 'v1', url: 'https://example.com' });
  assert.deepEqual(toVariantInput('Start free trial', 1), { id: 'v2', text: 'Start free trial' });
});

test('runCli signup and decide call expected endpoints with Bearer token', async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/api/billing/signup')) {
      return new Response(JSON.stringify({ api_key: 'pf_live_test123', balance_usd: 10 }), { status: 201 });
    }
    return new Response(
      JSON.stringify({
        result: {
          structuredContent: {
            prediction_id: 'pred_cli1',
            verdict_status: 'DECISIVE_WIN',
            items: [
              { id: 'v1', rank: 1, hybrid_score: 1.0 },
              { id: 'v2', rank: 2, hybrid_score: 0.0 },
            ],
            meta: {
              judge: {
                why_winner: ['Clearer offer.', 'More concrete outcome.'],
              },
            },
          },
        },
      }),
      { status: 200 },
    );
  };

  await runCli(['signup', 'founder@example.com'], { fetchImpl: fakeFetch, baseUrl: 'https://preflight.test', noSave: true });
  assert.equal(calls[0].url, 'https://preflight.test/api/billing/signup');
  assert.equal(calls[0].init.headers['X-Preflight-CLI'], '1');

  await runCli(['decide', 'A', 'B', '--surface', 'cta'], {
    fetchImpl: fakeFetch,
    baseUrl: 'https://preflight.test',
    apiKey: 'pf_live_test123',
  });
  assert.equal(calls[1].url, 'https://preflight.test/api/mcp');
  assert.equal(calls[1].init.headers.Authorization, 'Bearer pf_live_test123');
});
