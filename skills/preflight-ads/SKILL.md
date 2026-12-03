---
name: preflight-ads
description: Pre-spend ranking and copy evolution for Meta, Instagram, TikTok, and Google Display still image ads using Preflight MCP (`decide`, `evolve`, `report`). Use before spending ad budget to cut weak creatives early.
---

# Preflight for Paid Ads (Still Images & Ad Copy)

Use this skill whenever an agent or growth workflow has 2 or more still image ad creatives (or ad copy variants) and needs to decide which ones deserve ad spend first.

## Benchmarks & Honest Limits

- **Meta still image ads (blind, 139 real pairs):** `72.3%` (`402/556`) overall, `80.4%` on confident unanimous calls (`verdict_status == "DECISIVE_WIN"`).
- **Not supported yet:** Video ads (still images and copy only). Google Search text ads remain unproven and carry a low-confidence warning.

## Connect Preflight

Use the hosted MCP server at `https://preflight.tech/api/mcp` (OAuth 2.1 or Bearer key from `https://preflight.tech/signup`) or run the zero-dependency CLI (`npx run-preflight decide ad_a.png ad_b.png --surface ad`).

## Recommended Ad Workflow

1. **Rank a batch before spend (`decide`):**
   - Pass 2..N image URLs or base64 data URIs (`media`) plus headline/primary text and `surface: "ad"` (the CLI automatically base64-encodes local PNG/JPG files).
   - Include real `context`: product price, offer, target geo, audience, and key buyer objections.
   - Launch the #1 pick when `verdict_status == "DECISIVE_WIN"`. If `TIED_LOW_SIGNAL`, test a bolder creative angle instead of micro-tweaking colors or phrasing.
2. **Generate stronger ad hooks or cooperative image briefs (`evolve`):**
   - Pass `surface: "ad_copy"` (for text) or attach `media` on `baseline_assets` to trigger cooperative image brief evolution.
   - Pass `verified_facts` and `banned_claims` with `strict_facts: true` so claims stay compliant.
3. **Optional post-launch grading (`report`, $0):**
   - Only if the user asks to grade Preflight against settled live ad results (and claim a 100% credit rebate), call `report` with `prediction_id`, `metric_name` (`"cpa"`, `"ctr"`, or `"roas"`), `outcomes` (including `impressions >= 200` or `spend >= 10`), and the original unmodified `variants`.
