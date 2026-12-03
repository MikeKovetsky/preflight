# run-preflight

Zero-dependency CLI for [Preflight](https://preflight.tech): pre-launch conversion evals (`decide`), copy evolution (`evolve`), and outcome reporting with 100% credit rebates (`report`).

## Quick Start

```bash
# 1. Mint a free $10 API key (no credit card; saved to ~/.config/preflight/config.json with 0600 perms)
npx run-preflight signup you@company.com

# 2. Compare two variants (text, public URLs, or local PNG/JPG/WebP files)
npx run-preflight decide "Variant A" "Variant B" \
  --surface landing_page \
  --audience "AI startup founders"

# 3. Evolve stronger copy from a baseline (use --rounds 1 for fast checks, default 3)
npx run-preflight evolve "Ship faster with AI" \
  --surface landing_page_hero \
  --rounds 1 \
  --audience "AI startup founders" \
  --facts "free $10 starter key,no credit card"

# 4. Report real post-launch results for a 100% credit rebate
npx run-preflight report pred_abc123 \
  --outcomes outcomes.json \
  --variants variants.json \
  --metric cvr
```

## `report` JSON Formats & Rebate Minimums

To claim the automatic **100% credit rebate**, pass the exact `variants.json` array from the `decide` call (verified via SHA-256) and real per-variant exposure meeting at least one minimum (`impressions >= 200`, `clicks >= 20`, `conversions >= 5`, `spend >= 10`, or `sample_size >= 100`). Always set `--metric` explicitly (`cpa`, `ctr`, `cvr`, `roas`; default is `cpa`).

`outcomes.json`:
```json
[
  { "id": "v1", "metric_value": 0.064, "impressions": 2500 },
  { "id": "v2", "metric_value": 0.041, "impressions": 2500 }
]
```

`variants.json`:
```json
[
  { "id": "v1", "text": "Your agent writes 50 drafts. Preflight picks which one ships." },
  { "id": "v2", "text": "AI conversion optimization platform for modern teams." }
]
```

Run `npx run-preflight report --help` at any time for full options.

## Install the Agent Skill

```bash
# Via skills.sh (recommended, installs all 4 skills)
npx skills add MikeKovetsky/preflight

# Or via run-preflight
npx run-preflight install-skill          # .claude/skills/preflight/SKILL.md
npx run-preflight install-skill --cursor # .cursor/rules/preflight.mdc
npx run-preflight install-skill --agents # .agents/skills/preflight/SKILL.md
```

## Full Documentation

See [preflight.tech/mcp](https://preflight.tech/mcp) and the [main repository](https://github.com/MikeKovetsky/preflight).
