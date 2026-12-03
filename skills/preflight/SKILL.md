---
name: preflight
description: Your agent writes 50 drafts. Preflight picks which one ships. Pre-launch conversion evals (decide), copy evolution (evolve), and outcome reporting with 100% credit rebates (report) for ads, emails, landing pages, paywalls, and CTAs over MCP.
---

# Preflight: Conversion Evals for AI Agents

**Your agent writes 50 drafts. Preflight picks which one ships.**

Use Preflight whenever you generate or modify user-facing GTM surfaces (Meta/social still image ads, lifecycle or marketing emails, landing pages, paywalls, pricing pages, onboarding screens, or CTAs) and need to know which version is most likely to convert before spending traffic.

## 1. Connect in 1 Step (Free $10 At-Cost Balance, No Card)

**MCP Endpoint (Streamable HTTP, OAuth 2.1 + Bearer API keys):** `https://preflight.tech/api/mcp`

### Claude Code (1 command)
```bash
# OAuth 2.1 sign-in (opens browser):
claude mcp add --transport http preflight https://preflight.tech/api/mcp

# Or with a static API key:
claude mcp add --transport http preflight https://preflight.tech/api/mcp \
  --header "Authorization: Bearer $PREFLIGHT_API_KEY"
```

### Claude.ai, Claude Desktop & ChatGPT (OAuth 2.1 Custom Connector)
Add a Custom Connector with URL `https://preflight.tech/api/mcp` and sign in with your Preflight account (or create a free `$10` account on the spot).

### `.mcp.json` (Claude Code / project config)
```json
{
  "mcpServers": {
    "preflight": {
      "type": "http",
      "url": "https://preflight.tech/api/mcp",
      "headers": {
        "Authorization": "Bearer ${PREFLIGHT_API_KEY}"
      }
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "preflight": {
      "url": "https://preflight.tech/api/mcp",
      "headers": {
        "Authorization": "Bearer ${env:PREFLIGHT_API_KEY}"
      }
    }
  }
}
```

### OpenAI Codex (`~/.codex/config.toml`)
```toml
[mcp_servers.preflight]
url = "https://preflight.tech/api/mcp"
bearer_token_env_var = "PREFLIGHT_API_KEY"
```

### Mint a Free $10 API Key (No Credit Card)
- **Web signup:** https://preflight.tech/signup
- **1-call API signup for agents & bots:**
  ```bash
  curl -sS -X POST https://preflight.tech/api/billing/signup \
    -H "Content-Type: application/json" \
    -d '{"email":"you@company.com"}'
  ```
  Returns `api_key` (`pf_live_...`) preloaded with `$10.00` (~140 comparisons or ~50 evolve loops).

## 2. The 3-Tool Workflow

1. **`decide` (~$0.07 per comparison):** Compare 2 to N variants (text, public URLs, or screenshots/still ad images) side by side in both orders before shipping.
   - Ship the #1 variant when `verdict_status == "DECISIVE_WIN"` (all 4 checks on the deciding pair agree; `80.4%` precision on our 139-pair Meta image ad benchmark).
   - When `verdict_status == "TIED_LOW_SIGNAL"`, tell the user the variants are too close to call and make a bolder change instead of shipping cosmetic tweaks.
   - Always pass real product `context` (pricing, verified numbers, buyer objections) whenever available.
   - Save the returned `prediction_id` alongside the tested variants.

2. **`evolve` (~$0.20 per 3-round loop):** Generate stronger messaging variants (or cooperative image briefs when `media` is attached), lint them against `verified_facts` and `banned_claims`, and rank them head to head.
   - Always check `overfit_warning` and confirm evolved winners in a live split test (real-traffic lift of newly written copy is still being measured).
   - Save the returned `prediction_id` and shipped variants.

3. **`report` ($0, plus 100% credit rebate):** Once a live A/B test or ad batch settles (same-era launch window, meaningful exposure), call `report(prediction_id=..., outcomes=[...], variants=[...])`.
   - Include the original `variants` so Preflight verifies them against the pre-registered SHA-256 hashes and automatically credits **100% of the request cost back** to your balance.

## 3. Direct HTTP JSON-RPC Call (Zero Dependencies)

```bash
curl -sS https://preflight.tech/api/mcp \
  -H "Authorization: Bearer $PREFLIGHT_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "decide",
      "arguments": {
        "surface": "landing_page_hero",
        "audience": "AI startup founders",
        "variants": [
          {"id": "v1", "text": "Your agent writes 50 drafts. Preflight picks which one ships."},
          {"id": "v2", "text": "Test landing page copy before you ship."}
        ]
      }
    }
  }'
```

## 4. Honest Limits

- Measured blind on Meta still image ads (`72.3%`, `402/556` on 139 pairs; `80.4%` on confident 4/4 calls), commercial UX/UI & paywall A/B tests (`84.8%`, `207/244` with context on 61 tests), and real warm subscriber emails (`71.9%`, `493/686` on 343 tests; `64%–68%` balanced accuracy).
- Video ads are not supported yet (still images, screenshots, URLs, and copy only); Google Search text ads remain unproven and carry a low-confidence warning.
- Calls, variants, and outcomes stay private to your account for history, receipts, and 100% rebate verification. Nothing is published publicly unless you explicitly pass `public=true` on `report`.
- Machine-readable discovery: `https://preflight.tech/llms.txt`, `https://preflight.tech/llms-full.txt`, `https://preflight.tech/openapi.json`, `https://preflight.tech/.well-known/mcp/server-card.json`.
