# run-preflight

Zero-dependency CLI for [Preflight](https://preflight.tech): pre-launch conversion evals (`decide`), copy evolution (`evolve`), and outcome reporting with 100% credit rebates (`report`).

## Quick Start

```bash
# 1. Mint a free $10 API key (no credit card)
npx run-preflight signup you@company.com

# 2. Compare two variants (text, URLs, or local PNG/JPG files)
npx run-preflight decide "Variant A" "Variant B" \
  --surface cta \
  --audience "AI startup founders"

# 3. Evolve stronger copy from a baseline
npx run-preflight evolve "Ship faster with AI" \
  --surface landing_page_hero \
  --audience "AI startup founders" \
  --facts "free $10 starter key,no credit card"

# 4. Report real post-launch results for a 100% credit rebate
npx run-preflight report pred_abc123 \
  --outcomes outcomes.json \
  --variants variants.json \
  --metric cvr
```

## Install the Agent Skill

```bash
# Via skills.sh (recommended)
npx skills add MikeKovetsky/preflight

# Or via run-preflight
npx run-preflight install-skill          # .claude/skills/preflight/SKILL.md
npx run-preflight install-skill --cursor # .cursor/rules/preflight.mdc
```

## Full Documentation

See [preflight.tech/mcp](https://preflight.tech/mcp) and the [main repository](https://github.com/MikeKovetsky/preflight).
