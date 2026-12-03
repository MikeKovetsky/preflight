#!/usr/bin/env node
/**
 * Zero-dependency CLI for Preflight (`decide`, `evolve`, `report`, `signup`, `balance`, `install-skill`).
 * Talks directly to the hosted Streamable HTTP MCP endpoint (`https://preflight.tech/api/mcp`).
 */

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_BASE_URL = (process.env.PREFLIGHT_BASE_URL || 'https://preflight.tech').replace(/\/+$/, '');
const CONFIG_PATH = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'preflight', 'config.json');

const PKG_PATH = new URL('../package.json', import.meta.url);
export const CLI_VERSION = (() => {
  try {
    return JSON.parse(readFileSync(PKG_PATH, 'utf-8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

const IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const PATH_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg',
  '.txt', '.md', '.html', '.htm', '.json',
]);

const BOOLEAN_FLAGS = new Set([
  'json', 'cursor', 'agents', 'public', 'help', 'version',
]);

export function loadSavedKey() {
  if (process.env.PREFLIGHT_API_KEY) return process.env.PREFLIGHT_API_KEY.trim();
  try {
    if (existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(readFileSync(CONFIG_PATH, 'utf-8'));
      if (typeof parsed?.api_key === 'string' && parsed.api_key.trim()) return parsed.api_key.trim();
    }
  } catch {
    // ignore corrupt local config
  }
  return '';
}

export function saveKey(apiKey) {
  mkdirSync(dirname(CONFIG_PATH), { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify({ api_key: apiKey }, null, 2) + '\n', { mode: 0o600 });
}

export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '-h') {
      flags.help = true;
    } else if (tok === '-v') {
      flags.version = true;
    } else if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
        continue;
      }
      const key = tok.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positionals.push(tok);
    }
  }
  return { command: positionals[0] || '', args: positionals.slice(1), flags };
}

function expandHome(raw) {
  if (raw === '~') return homedir();
  if (raw.startsWith('~/')) return join(homedir(), raw.slice(2));
  return raw;
}

function looksLikeLocalPath(raw) {
  if (/^(?:\/|\.\.?\/|~\/)/.test(raw)) return true;
  if (raw.includes('\n')) return false;
  const ext = extname(raw).toLowerCase();
  if (ext && PATH_EXTENSIONS.has(ext) && !/\s/.test(raw.trim())) return true;
  return false;
}

export function toVariantInput(raw, index) {
  const id = `v${index + 1}`;
  if (/^https?:\/\//i.test(raw)) {
    return { id, url: raw };
  }
  const abs = resolve(expandHome(raw));
  if (existsSync(abs)) {
    const ext = extname(abs).toLowerCase();
    const mime = IMAGE_MIME[ext];
    if (mime) {
      const b64 = readFileSync(abs).toString('base64');
      return { id, label: raw, media: [`data:${mime};base64,${b64}`] };
    }
    const text = readFileSync(abs, 'utf-8').trim();
    return { id, label: raw, text };
  }
  if (looksLikeLocalPath(raw)) {
    throw new Error(`File not found: ${raw}`);
  }
  return { id, text: raw };
}

export async function parseMcpBody(res) {
  const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
  const rawText = await res.text();
  if (!rawText.trim()) return null;
  if (ct.includes('text/event-stream') || rawText.trimStart().startsWith('event:') || rawText.trimStart().startsWith('data:')) {
    const lines = rawText.split(/\r?\n/);
    let lastJson = null;
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) return parsed;
        lastJson = parsed;
      } catch {
        // skip non-JSON event frames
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

export async function callMcpTool(toolName, toolArgs, { baseUrl = DEFAULT_BASE_URL, apiKey = loadSavedKey(), fetchImpl = fetch } = {}) {
  const mcpUrl = `${baseUrl.replace(/\/+$/, '')}/api/mcp`;
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'X-Preflight-Source': 'cli',
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetchImpl(mcpUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: toolName, arguments: toolArgs },
    }),
  });
  const body = await parseMcpBody(res);
  if (res.status === 401) {
    throw new Error('Unauthorized. Run `npx run-preflight signup you@company.com` or set PREFLIGHT_API_KEY.');
  }
  if (!res.ok || body?.error) {
    throw new Error(body?.error?.message || `Preflight API error (HTTP ${res.status})`);
  }
  const result = body?.result;
  if (result?.isError) {
    throw new Error(result?.content?.[0]?.text || 'Preflight tool returned an error.');
  }
  if (result?.structuredContent) return result.structuredContent;
  if (typeof result?.content?.[0]?.text === 'string') return JSON.parse(result.content[0].text);
  return result;
}

function splitCsv(v) {
  if (!v || typeof v !== 'string') return undefined;
  const items = v.split(',').map((s) => s.trim()).filter(Boolean);
  return items.length ? items : undefined;
}

function formatWhyWinner(raw) {
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim()).filter(Boolean).join(' ');
  return typeof raw === 'string' ? raw.trim() : '';
}

function truncatePreview(s, max = 72) {
  const clean = String(s || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

export function toCursorRuleMdc(skillMd) {
  const fmMatch = skillMd.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  let desc = 'Preflight conversion evals (decide), copy evolution (evolve), and outcome grading (report) over MCP or CLI.';
  let body = skillMd;
  if (fmMatch) {
    const descLine = fmMatch[1].match(/^description:\s*(.+)$/m);
    if (descLine && descLine[1].trim()) desc = descLine[1].trim();
    body = fmMatch[2].replace(/^\r?\n+/, '');
  }
  return `---\ndescription: ${desc}\nglobs: ""\nalwaysApply: false\n---\n\n${body}`;
}

function printHelp() {
  console.log(`run-preflight v${CLI_VERSION} - conversion evals & evolution CLI for AI agents

Usage:
  npx run-preflight signup <email> [--json]                       Mint a free $10 API key (no card)
  npx run-preflight balance [--json]                              Check your API key balance
  npx run-preflight decide <v1> <v2> [...] [options]              Compare text, URLs, or local PNG/JPG files
  npx run-preflight evolve <baseline...> [options]                Generate and rank stronger messaging variants
  npx run-preflight report <prediction_id> --outcomes <file>      Grade real results & claim 100% credit rebate
  npx run-preflight install-skill [--cursor | --agents | --dir]   Install Preflight skill into your repo

Common options:
  --surface <surface>       decide: auto | landing_page | cta | paywall | pricing | ad | ui | onboarding | brand | concept
                            evolve: landing_page_hero | ad_copy | email | cta | paywall | pricing | google_rsa | modal
  --audience <text>         Target buyer description
  --goal <text>             Conversion goal
  --rounds <n>              Number of evolution rounds (1..5, evolve; use 1 for fast checks)
  --facts <a,b>             Comma-separated verified facts (evolve)
  --banned <a,b>            Comma-separated banned claims (evolve)
  --variants <file.json>    Original variants JSON for hash-verified 100% rebate (report)
  --metric <name>           cpa | ctr | cvr | roas | metric_value (report, default: cpa)
  --public --label <text>   Opt in to mark anonymized result as public (report)
  --json                    Print raw JSON output
  -v, --version             Print CLI version
  -h, --help                Show help (also works per subcommand, e.g. \`npx run-preflight report --help\`)`);
}

function printCommandHelp(command) {
  const helps = {
    signup: `Usage: npx run-preflight signup <email> [--json]

Mints a free $10 at-cost API key (no credit card) and saves it with 0600 permissions to:
  ${CONFIG_PATH}`,
    balance: `Usage: npx run-preflight balance [--json]

Checks the remaining balance for PREFLIGHT_API_KEY or your saved key in ${CONFIG_PATH}.`,
    decide: `Usage: npx run-preflight decide <v1> <v2> [...] [options]

Compare 2..N variants (copy strings, public URLs, or local .png/.jpg/.webp/.txt files).
Local image paths are auto-encoded as data URIs; missing path-like arguments fail fast before billing.

Options:
  --surface <surface>   auto | landing_page | cta | paywall | pricing | ad | ui | onboarding | brand | concept
                        (aliases landing_page_hero, ad_copy, email are also accepted)
  --audience <text>     Target buyer description
  --goal <text>         Conversion goal
  --json                Print raw JSON output`,
    evolve: `Usage: npx run-preflight evolve <baseline1> [baseline2...] [options]

Generates stronger messaging variants, lints them against verified facts and banned claims,
and ranks them head to head with a fresh 4-answer holdout check (overfit_warning).

Options:
  --surface <surface>   landing_page_hero | ad_copy | email | cta | paywall | pricing | google_rsa | modal
  --audience <text>     Target buyer description
  --goal <text>         Conversion goal
  --rounds <n>          Evolution rounds (1..5; default 3; use 1 for fast/low-cost checks)
  --facts <a,b>         Comma-separated verified facts the copy may cite
  --banned <a,b>        Comma-separated claims or buzzwords to forbid
  --json                Print raw JSON output`,
    report: `Usage: npx run-preflight report <prediction_id> --outcomes <outcomes.json> [--variants <variants.json>] [--metric cvr] [--json]

Grades a past prediction_id against real post-launch results (pure NumPy, $0) and rebates
100% of the call cost when original variants match the pre-registered SHA-256 hashes and
each variant meets at least one exposure minimum:
  impressions >= 200 | clicks >= 20 | conversions >= 5 | spend >= 10 | sample_size >= 100

Example outcomes.json:
  [
    { "id": "v1", "metric_value": 0.064, "impressions": 2500 },
    { "id": "v2", "metric_value": 0.041, "impressions": 2500 }
  ]

Example variants.json (exact variants submitted to decide):
  [
    { "id": "v1", "text": "Your agent writes 50 drafts. Preflight picks which one ships." },
    { "id": "v2", "text": "AI conversion optimization platform for modern teams." }
  ]

Options:
  --outcomes <file.json>  Required JSON array of per-variant real outcomes
  --variants <file.json>  Original variants JSON array for SHA-256 verified 100% credit rebate
  --metric <name>         cpa | ctr | cvr | roas | metric_value (default: cpa; set explicitly!)
  --public                Opt in to mark anonymized benchmark row as public
  --label <text>          Optional anonymized label when --public is set
  --json                  Print raw JSON output`,
    'install-skill': `Usage: npx run-preflight install-skill [--cursor | --agents | --dir <path>] [--json]

Downloads the Preflight Agent Skill from https://preflight.tech/skill.md and installs it:
  (default)   .claude/skills/preflight/SKILL.md
  --cursor    .cursor/rules/preflight.mdc (with valid Cursor .mdc frontmatter)
  --agents    .agents/skills/preflight/SKILL.md
  --dir <p>   Custom destination directory`,
  };
  if (helps[command]) {
    console.log(helps[command]);
  } else {
    printHelp();
  }
}

export async function runCli(argv, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const baseUrl = (deps.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const { command, args, flags } = parseArgs(argv);

  if (flags.version || command === 'version') {
    console.log(CLI_VERSION);
    return 0;
  }

  if (!command || command === 'help') {
    if (args[0]) printCommandHelp(args[0]);
    else printHelp();
    return 0;
  }

  if (flags.help) {
    printCommandHelp(command);
    return 0;
  }

  if (command === 'signup') {
    const email = args[0];
    if (!email) throw new Error('Usage: npx run-preflight signup <email>');
    const res = await fetchImpl(`${baseUrl}/api/billing/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Preflight-CLI': '1' },
      body: JSON.stringify({ email, source_page: 'cli' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.api_key) {
      throw new Error(data?.error?.message || `Signup failed (HTTP ${res.status})`);
    }
    if (!deps.noSave) saveKey(data.api_key);
    if (flags.json) {
      console.log(JSON.stringify(data, null, 2));
    } else {
      console.log(`API key created ($${Number(data.balance_usd || 10).toFixed(2)} starter balance):`);
      console.log(`  ${data.api_key}`);
      console.log(`Saved to ${CONFIG_PATH}`);
      console.log(`Or export: export PREFLIGHT_API_KEY=${data.api_key}`);
    }
    return 0;
  }

  if (command === 'balance') {
    const apiKey = deps.apiKey ?? loadSavedKey();
    if (!apiKey) throw new Error('No API key found. Run `npx run-preflight signup <email>` or set PREFLIGHT_API_KEY.');
    const res = await fetchImpl(`${baseUrl}/api/billing/balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Preflight': '1', Origin: baseUrl },
      body: JSON.stringify({ api_key: apiKey }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Balance check failed (HTTP ${res.status})`);
    if (flags.json) console.log(JSON.stringify(data, null, 2));
    else console.log(`Balance: $${Number(data.balance_usd || 0).toFixed(2)} (${data.plan_tier || 'payg'})`);
    return 0;
  }

  if (command === 'install-skill') {
    const dir = String(flags.dir || (flags.cursor ? '.cursor/rules' : flags.agents ? '.agents/skills/preflight' : '.claude/skills/preflight'));
    const filename = flags.cursor ? 'preflight.mdc' : 'SKILL.md';
    const res = await fetchImpl(`${baseUrl}/skill.md`);
    if (!res.ok) throw new Error(`Failed to fetch skill.md (HTTP ${res.status})`);
    const rawMd = await res.text();
    const content = flags.cursor ? toCursorRuleMdc(rawMd) : rawMd;
    const outPath = resolve(dir, filename);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, content, 'utf-8');
    if (flags.json) {
      console.log(JSON.stringify({ path: outPath, target: flags.cursor ? 'cursor' : flags.agents ? 'agents' : 'claude', bytes: Buffer.byteLength(content, 'utf-8') }, null, 2));
    } else {
      console.log(`Installed Preflight skill to ${outPath}`);
    }
    return 0;
  }

  if (command === 'decide') {
    if (args.length < 2) throw new Error('Usage: npx run-preflight decide <variant1> <variant2> [...]');
    const variants = args.map((raw, i) => toVariantInput(raw, i));
    const variantById = Object.fromEntries(variants.map((v) => [v.id, v]));
    const toolArgs = {
      variants,
      surface: String(flags.surface || 'auto'),
      audience: String(flags.audience || ''),
      goal: String(flags.goal || ''),
    };
    const out = await callMcpTool('decide', toolArgs, { baseUrl, apiKey: deps.apiKey ?? loadSavedKey(), fetchImpl });
    if (flags.json) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      const items = (out.items || []).slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
      console.log(`Verdict: ${out.verdict_status || 'DONE'} | prediction_id: ${out.prediction_id || ''}`);
      if (out.verdict_reason) console.log(`Call: ${out.verdict_reason}`);
      for (const it of items) {
        const src = variantById[it.id];
        const preview = truncatePreview(src?.label || src?.url || src?.text || '');
        const suffix = preview ? `  "${preview}"` : '';
        console.log(`  #${it.rank} ${it.id} (score=${it.hybrid_score ?? ''})${suffix}`);
      }
      const why = formatWhyWinner(out.meta?.judge?.why_winner);
      if (why) console.log(`Reason: ${why}`);
      const mutations = Array.isArray(out.next_mutations) ? out.next_mutations.slice(0, 3) : [];
      if (mutations.length) {
        console.log('Suggested changes:');
        for (const m of mutations) console.log(`  - ${m}`);
      }
      const warnings = Array.isArray(out.meta?.warnings) ? out.meta.warnings : [];
      for (const w of warnings) console.log(`Note: ${w}`);
      if (out.meta?.billing?.billed_cents != null) {
        console.log(`Billed: $${(out.meta.billing.billed_cents / 100).toFixed(2)} | Remaining: $${(out.meta.billing.remaining_balance_cents / 100).toFixed(2)}`);
      }
    }
    return 0;
  }

  if (command === 'evolve') {
    if (args.length < 1) throw new Error('Usage: npx run-preflight evolve <baseline1> [baseline2...]');
    const toolArgs = {
      baseline_assets: args,
      surface: String(flags.surface || 'landing_page_hero'),
      audience: String(flags.audience || ''),
      goal: String(flags.goal || ''),
    };
    if (flags.rounds !== undefined) {
      const n = Number(flags.rounds);
      if (!Number.isInteger(n) || n < 1 || n > 5) {
        throw new Error('--rounds must be an integer between 1 and 5.');
      }
      toolArgs.max_rounds = n;
    }
    const facts = splitCsv(flags.facts);
    const banned = splitCsv(flags.banned);
    if (facts) toolArgs.verified_facts = facts;
    if (banned) toolArgs.banned_claims = banned;
    if (!flags.json && !deps.quiet) {
      const r = toolArgs.max_rounds ?? 3;
      console.error(`Running evolve (${r} round${r === 1 ? '' : 's'}; typically 1-5 min)...`);
    }
    const out = await callMcpTool('evolve', toolArgs, { baseUrl, apiKey: deps.apiKey ?? loadSavedKey(), fetchImpl });
    if (flags.json) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(`prediction_id: ${out.prediction_id || ''} | rounds: ${out.rounds_completed ?? ''}`);
      (out.final_winners || []).forEach((w, i) => {
        const score = w.hybrid_score ?? w.score;
        const scorePart = score != null ? ` (score=${score})` : '';
        console.log(`  #${i + 1} [${w.id}]${scorePart} ${w.headline || w.text || w.cta || JSON.stringify(w)}`);
      });
      const bc = out.baseline_comparison;
      if (bc) {
        console.log(`Holdout check: ${bc.verdict || (bc.overfit_warning ? 'TIED_LOW_SIGNAL' : 'PASSED')} (overfit_warning=${Boolean(bc.overfit_warning)})`);
      }
      if (out.meta?.billing?.billed_cents != null) {
        console.log(`Billed: $${(out.meta.billing.billed_cents / 100).toFixed(2)} | Remaining: $${(out.meta.billing.remaining_balance_cents / 100).toFixed(2)}`);
      }
    }
    return 0;
  }

  if (command === 'report') {
    const predictionId = args[0];
    if (!predictionId || !flags.outcomes) {
      throw new Error('Usage: npx run-preflight report <prediction_id> --outcomes <outcomes.json> [--variants <variants.json>] [--metric cvr]');
    }
    const outcomesPath = resolve(expandHome(String(flags.outcomes)));
    if (!existsSync(outcomesPath)) throw new Error(`Outcomes file not found: ${flags.outcomes}`);
    const outcomes = JSON.parse(readFileSync(outcomesPath, 'utf-8'));
    const toolArgs = {
      prediction_id: predictionId,
      outcomes,
      metric_name: String(flags.metric || 'cpa'),
      public: Boolean(flags.public),
      public_label: String(flags.label || ''),
    };
    if (flags.variants) {
      const variantsPath = resolve(expandHome(String(flags.variants)));
      if (!existsSync(variantsPath)) throw new Error(`Variants file not found: ${flags.variants}`);
      toolArgs.variants = JSON.parse(readFileSync(variantsPath, 'utf-8'));
    }
    const out = await callMcpTool('report', toolArgs, { baseUrl, apiKey: deps.apiKey ?? loadSavedKey(), fetchImpl });
    if (flags.json) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(`Status: ${out.status} | Metric: ${toolArgs.metric_name} | Winner: ${out.actual_winner_id} (predicted: ${out.predicted_winner_id})`);
      if (out.rebate) {
        console.log(`Rebate: ${out.rebate.granted ? `$${Number(out.rebate.rebate_usd || 0).toFixed(2)} credited back!` : `not granted (${out.rebate.reason})`}`);
      }
    }
    return 0;
  }

  throw new Error(`Unknown command: ${command}. Run \`npx run-preflight --help\`.`);
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return import.meta.url === `file://${process.argv[1]}`;
  }
})();

if (isMain) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
