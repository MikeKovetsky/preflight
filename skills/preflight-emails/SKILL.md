---
name: preflight-emails
description: Pre-send A/B evaluation and copy evolution for marketing, onboarding, lifecycle, and fundraising emails using Preflight MCP (`decide`, `evolve`, `report`). Use before sending to a subscriber list.
---

# Preflight for Emails (Subject Lines & Email Body)

Use this skill whenever an agent drafts lifecycle, onboarding, newsletter, or promotional emails and needs to pick the strongest version before sending.

## Benchmarks & Honest Limits

- **Real subscriber email A/B tests (343 pairs, blind):** `71.9%` (`493/686`) overall (`64%–68%` balanced accuracy, `5–12` points ahead of Claude Fable 5.2 asked the same question).
- **Important nuance:** Measured on warm subscriber emails (screenshots and full copy). Cold outbound spam or deliverability issues are outside scope. Big sends still benefit from a live holdout split.

## Connect Preflight

Use the hosted MCP server at `https://preflight.tech/api/mcp` (OAuth 2.1 or Bearer key from `https://preflight.tech/signup`) or run the zero-dependency CLI (`npx run-preflight decide email_a.txt email_b.txt --surface email`).

## Recommended Email Workflow

1. **Compare two drafts or screenshots (`decide`):**
   - Pass both full drafts (subject line + preview text + body, or rendered email screenshots via `media`) with `surface: "email"` (or `"cta"`), target `audience`, and `goal` (e.g., `"get trial users to book onboarding"` or `"increase click-through to pricing"`).
   - Ship the winner on `DECISIVE_WIN`. On `TIED_LOW_SIGNAL`, test a genuinely different hook, offer framing, or CTA structure.
2. **Evolve subject lines or email hooks (`evolve`):**
   - Pass your current best email or subject line in `baseline_assets`, supply `verified_facts` and `banned_claims`, and inspect `overfit_warning` before sending.
3. **Optional post-send grading (`report`, $0):**
   - Only if the user asks to grade Preflight against settled live send metrics (and claim a 100% credit rebate), call `report` with `prediction_id`, `metric_name: "ctr"`, `outcomes` (including `impressions >= 200` or `sample_size >= 100`), and the original unmodified `variants`.
