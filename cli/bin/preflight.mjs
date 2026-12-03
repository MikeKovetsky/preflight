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

const IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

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
    if (tok.startsWith('--')) {
      const key = tok.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positionals.push(tok);
    }
  }
  return { command: positionals[0] || 'help', args: positionals.slice(1), flags };
}

export function toVariantInput(raw, index) {
  const id = `v${index + 1}`;
  if (/^https?:\/\//i.test(raw)) {
    return { id, url: raw };
  }
  const abs = resolve(raw);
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
  return { id, text: raw };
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
  const body = await res.json().catch(() => null);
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

function printHelp() {
  console.log(`preflight - conversion evals & evolution CLI for AI agents

Usage:
  preflight signup <email>                                Mint a free $10 API key (no credit card)
  preflight balance                                       Check your API key balance
  preflight decide <v1> <v2> [...] [options]              Compare text, URLs, or local PNG/JPG files
  preflight evolve <baseline...> [options]                Generate and rank stronger messaging variants
  preflight report <prediction_id> --outcomes <file>      Grade real results & claim 100% credit rebate
  preflight install-skill [--dir <path>]                  Install Preflight SKILL.md into your repo

Common options:
  --surface <surface>       auto | landing_page | landing_page_hero | cta | paywall | pricing | ad | ad_copy | ui
  --audience <text>         Target buyer description
  --goal <text>             Conversion goal
  --facts <a,b>             Comma-separated verified facts (evolve)
  --banned <a,b>            Comma-separated banned claims (evolve)
  --variants <file.json>    Original variants JSON for hash-verified 100% rebate (report)
  --metric <name>           cpa | ctr | cvr | roas | metric_value (report)
  --public --label <text>   Opt in to publish anonymized result on /proof (report)
  --json                    Print raw JSON output`);
}

export async function runCli(argv, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const baseUrl = (deps.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const { command, args, flags } = parseArgs(argv);

  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return 0;
  }

  if (command === 'signup') {
    const email = args[0];
    if (!email) throw new Error('Usage: preflight signup <email>');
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
    if (!apiKey) throw new Error('No API key found. Run `preflight signup <email>` or set PREFLIGHT_API_KEY.');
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
    const md = await res.text();
    const outPath = resolve(dir, filename);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, md, 'utf-8');
    console.log(`Installed Preflight skill to ${outPath}`);
    return 0;
  }

  if (command === 'decide') {
    if (args.length < 2) throw new Error('Usage: preflight decide <variant1> <variant2> [...]');
    const variants = args.map((raw, i) => toVariantInput(raw, i));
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
      for (const it of items) {
        console.log(`  #${it.rank} ${it.id} (score=${it.hybrid_score ?? ''})`);
      }
      const why = formatWhyWinner(out.meta?.judge?.why_winner);
      if (why) console.log(`Reason: ${why}`);
      if (out.meta?.billing?.billed_cents != null) {
        console.log(`Billed: $${(out.meta.billing.billed_cents / 100).toFixed(2)} | Remaining: $${(out.meta.billing.remaining_balance_cents / 100).toFixed(2)}`);
      }
    }
    return 0;
  }

  if (command === 'evolve') {
    if (args.length < 1) throw new Error('Usage: preflight evolve <baseline1> [baseline2...]');
    const toolArgs = {
      baseline_assets: args,
      surface: String(flags.surface || 'landing_page_hero'),
      audience: String(flags.audience || ''),
      goal: String(flags.goal || ''),
    };
    const facts = splitCsv(flags.facts);
    const banned = splitCsv(flags.banned);
    if (facts) toolArgs.verified_facts = facts;
    if (banned) toolArgs.banned_claims = banned;
    const out = await callMcpTool('evolve', toolArgs, { baseUrl, apiKey: deps.apiKey ?? loadSavedKey(), fetchImpl });
    if (flags.json) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(`prediction_id: ${out.prediction_id || ''} | rounds: ${out.rounds_completed ?? ''}`);
      (out.final_winners || []).forEach((w, i) => {
        console.log(`  #${i + 1} [${w.id}] ${w.headline || w.text || w.cta || JSON.stringify(w)}`);
      });
      if (out.baseline_comparison?.overfit_warning) {
        console.log('Warning: overfit_warning=true (confirm winner in a live split test)');
      }
    }
    return 0;
  }

  if (command === 'report') {
    const predictionId = args[0];
    if (!predictionId || !flags.outcomes) {
      throw new Error('Usage: preflight report <prediction_id> --outcomes <outcomes.json> [--variants <variants.json>] [--metric cvr]');
    }
    const outcomes = JSON.parse(readFileSync(resolve(String(flags.outcomes)), 'utf-8'));
    const toolArgs = {
      prediction_id: predictionId,
      outcomes,
      metric_name: String(flags.metric || 'cpa'),
      public: Boolean(flags.public),
      public_label: String(flags.label || ''),
    };
    if (flags.variants) {
      toolArgs.variants = JSON.parse(readFileSync(resolve(String(flags.variants)), 'utf-8'));
    }
    const out = await callMcpTool('report', toolArgs, { baseUrl, apiKey: deps.apiKey ?? loadSavedKey(), fetchImpl });
    if (flags.json) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(`Status: ${out.status} | Winner: ${out.actual_winner_id} (predicted: ${out.predicted_winner_id})`);
      if (out.rebate) {
        console.log(`Rebate: ${out.rebate.granted ? `$${Number(out.rebate.rebate_usd || 0).toFixed(2)} credited back!` : `not granted (${out.rebate.reason})`}`);
      }
    }
    return 0;
  }

  throw new Error(`Unknown command: ${command}. Run \`preflight help\`.`);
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
