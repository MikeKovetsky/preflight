---
name: preflight-copy
description: Bounded evolutionary copy optimization for landing-page heroes, headlines, CTAs, paywalls, pricing tables, and onboarding screens using Preflight MCP (`evolve`, `decide`, `report`).
---

# Preflight for Copy Evolution (Headlines, CTAs, Paywalls, Pricing)

Use this skill whenever an agent writes or rewrites user-facing product copy and needs structured exploration, deterministic claim linting, and blind pairwise selection before shipping.

## Benchmarks & Honest Limits

- **Commercial UX/UI & paywall A/B tests (61 pairs with context):** `84.8%` (`207/244`).
- **Important nuance:** Subtle layout-only tweaks on landing pages are much noisier than meaningful offer, headline, or CTA differences. Real-traffic lift of newly evolved copy should still be confirmed with a live A/B test on high-traffic pages.

## Connect Preflight MCP

Endpoint: `https://preflight.tech/api/mcp` (Streamable HTTP, OAuth 2.1 or Bearer API key; free `$10` starter key with no card at `https://preflight.tech/signup`).

```bash
claude mcp add --transport http preflight https://preflight.tech/api/mcp
```

## Recommended Copy Loop

1. **Run `evolve` from 1..N baselines:**
   - Set `surface` to `"landing_page_hero"`, `"cta"`, `"paywall"`, `"pricing"`, `"onboarding"`, or `"ui"`.
   - Always pass real product `context`, `audience`, `goal`, `verified_facts`, and `banned_claims` with `strict_facts: true` so the mutator cannot invent fake numbers or hype words.
   - Start broad (`explore_ratio: 0.6` to `0.7`) when exploring new positioning angles; tighten `max_chars` to match the exact UI slot.
   - Check `baseline_comparison.overfit_warning`: if `true`, the top generated candidate did not unanimously beat your baseline on the fresh 4-answer exit check, so keep your baseline or explore a bolder angle.
2. **Compare rendered screenshots before merging (`decide`):**
   - Once copy is placed in the actual UI, pass before/after screenshots or preview URLs to `decide` so visual hierarchy is evaluated too.
3. **Report live outcomes (`report`, $0 + 100% credit rebate):**
   - Submit post-launch conversion results with the original `variants` to earn an automatic 100% credit rebate.
