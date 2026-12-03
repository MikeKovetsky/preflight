---
name: preflight-ads
description: Pre-spend ranking and copy evolution for Meta, Instagram, TikTok, and Google Display still image ads using Preflight MCP (`decide`, `evolve`, `report`). Use before spending ad budget to cut weak creatives early.
---

# Preflight for Paid Ads (Still Images & Ad Copy)

Use this skill whenever an agent or growth workflow has 2 or more still image ad creatives (or ad copy variants) and needs to decide which ones deserve ad spend first.

## Benchmarks & Honest Limits

- **Meta still image ads (blind, 139 real pairs):** `72.3%` (`402/556`) overall, `80.4%` on confident unanimous calls (`verdict_status == "DECISIVE_WIN"`).
- **Not supported yet:** Video ads (still images and copy only). Google Search text ads remain unproven and carry a low-confidence warning.

## Connect Preflight MCP

Endpoint: `https://preflight.tech/api/mcp` (Streamable HTTP, OAuth 2.1 or Bearer API key; free `$10` starter key with no card at `https://preflight.tech/signup`).

```bash
claude mcp add --transport http preflight https://preflight.tech/api/mcp
```

## Recommended Ad Workflow

1. **Rank a batch before spend (`decide`):**
   - Pass 2..N image URLs or base64 data URIs (`media`) plus headline/primary text and `surface: "ad"`.
   - Include real `context`: product price, offer, target geo, audience, and key buyer objections.
   - Launch the #1 pick when `verdict_status == "DECISIVE_WIN"`. If `TIED_LOW_SIGNAL`, test a bolder creative angle instead of micro-tweaking colors or phrasing.
2. **Generate stronger ad hooks or cooperative image briefs (`evolve`):**
   - Pass `surface: "ad_copy"` (for text) or attach `media` on `baseline_assets` to trigger cooperative image brief evolution.
   - Pass `verified_facts` and `banned_claims` with `strict_facts: true` so claims stay compliant.
3. **Close the loop (`report`, $0 + 100% credit rebate):**
   - After a same-era spend window settles, call `report(prediction_id=..., outcomes=[...], variants=[...], metric_name="cpa")` (or `ctr`/`roas`) to grade accuracy and earn an automatic 100% credit rebate.
