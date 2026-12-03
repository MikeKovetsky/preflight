import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLI_VERSION, callMcpTool, parseArgs, runCli, toCursorRuleMdc, toVariantInput } from './bin/preflight.mjs';

test('parseArgs parses commands, positionals, boolean flags, and value flags', () => {
  const res = parseArgs(['decide', '--json', 'Headline A', 'Headline B', '--surface', 'cta']);
  assert.equal(res.command, 'decide');
  assert.deepEqual(res.args, ['Headline A', 'Headline B']);
  assert.equal(res.flags.surface, 'cta');
  assert.equal(res.flags.json, true);

  const ver = parseArgs(['-v']);
  assert.equal(ver.flags.version, true);

  const subHelp = parseArgs(['install-skill', '--help']);
  assert.equal(subHelp.command, 'install-skill');
  assert.equal(subHelp.flags.help, true);
});

test('toVariantInput handles URLs, plain text strings, and rejects missing file paths', () => {
  assert.deepEqual(toVariantInput('https://example.com', 0), { id: 'v1', url: 'https://example.com' });
  assert.deepEqual(toVariantInput('Start free trial', 1), { id: 'v2', text: 'Start free trial' });
  assert.throws(() => toVariantInput('/tmp/definitely-missing-preflight-test.png', 0), /File not found/);
  assert.throws(() => toVariantInput('./nope.jpg', 0), /File not found/);
  assert.throws(() => toVariantInput('missing-creative.webp', 0), /File not found/);
});

test('toCursorRuleMdc converts SKILL.md frontmatter to Cursor .mdc format', () => {
  const mdc = toCursorRuleMdc('---\nname: preflight\ndescription: Pick winners fast.\n---\n\n# Body\nHello\n');
  assert.match(mdc, /^---\ndescription: Pick winners fast\.\nglobs: ""\nalwaysApply: false\n---\n\n# Body/);
  assert.ok(!mdc.includes('name: preflight'));
});

test('install-skill --help and report --help have zero side effects and --version prints CLI_VERSION', async () => {
  let fetched = false;
  const fakeFetch = async () => {
    fetched = true;
    return new Response('should not be called', { status: 500 });
  };
  const tmp = mkdtempSync(join(tmpdir(), 'preflight-cli-help-'));
  try {
    const code1 = await runCli(['install-skill', '--help', '--dir', tmp], { fetchImpl: fakeFetch });
    assert.equal(code1, 0);
    assert.equal(fetched, false);
    assert.equal(existsSync(join(tmp, 'SKILL.md')), false);

    const code2 = await runCli(['report', '--help'], { fetchImpl: fakeFetch });
    assert.equal(code2, 0);

    const code3 = await runCli(['--version'], { fetchImpl: fakeFetch });
    assert.equal(code3, 0);
    assert.match(CLI_VERSION, /^0\.\d+\.\d+/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('install-skill --cursor writes valid .mdc rule file', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'preflight-cli-cursor-'));
  try {
    const fakeFetch = async () =>
      new Response('---\nname: preflight\ndescription: Pre-launch evals.\n---\n\n# Preflight\n', { status: 200 });
    await runCli(['install-skill', '--cursor', '--dir', tmp], { fetchImpl: fakeFetch, baseUrl: 'https://preflight.test' });
    const out = readFileSync(join(tmp, 'preflight.mdc'), 'utf-8');
    assert.ok(out.includes('globs: ""'));
    assert.ok(out.includes('alwaysApply: false'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('callMcpTool parses text/event-stream SSE responses', async () => {
  const sseBody = 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"structuredContent":{"prediction_id":"pred_sse1","verdict_status":"DECISIVE_WIN"}}}\n\n';
  const fakeFetch = async () => new Response(sseBody, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  const out = await callMcpTool('decide', { variants: ['A', 'B'] }, { fetchImpl: fakeFetch, baseUrl: 'https://preflight.test', apiKey: 'pf_live_x' });
  assert.equal(out.prediction_id, 'pred_sse1');
});

test('runCli signup, decide, and evolve --rounds call expected endpoints with Bearer token', async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/api/billing/signup')) {
      return new Response(JSON.stringify({ api_key: 'pf_live_test123', balance_usd: 10 }), { status: 201 });
    }
    const req = JSON.parse(init.body);
    if (req.params.name === 'evolve') {
      return new Response(
        JSON.stringify({
          result: {
            structuredContent: {
              prediction_id: 'pred_ev1',
              rounds_completed: 1,
              final_winners: [{ id: 'cand_1', headline: 'Sharper hero', hybrid_score: 0.9 }],
              baseline_comparison: { verdict: 'DECISIVE_WIN', overfit_warning: false },
            },
          },
        }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({
        result: {
          structuredContent: {
            prediction_id: 'pred_cli1',
            verdict_status: 'DECISIVE_WIN',
            verdict_reason: 'All 4 answers picked the top option.',
            items: [
              { id: 'v1', rank: 1, hybrid_score: 1.0 },
              { id: 'v2', rank: 2, hybrid_score: 0.0 },
            ],
            next_mutations: ['Add concrete proof point.'],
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

  await runCli(['evolve', 'Ship faster with AI', '--rounds', '1'], {
    fetchImpl: fakeFetch,
    baseUrl: 'https://preflight.test',
    apiKey: 'pf_live_test123',
    quiet: true,
  });
  const evolveReq = JSON.parse(calls[2].init.body);
  assert.equal(evolveReq.params.arguments.max_rounds, 1);
});
