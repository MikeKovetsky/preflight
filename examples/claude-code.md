# Using Preflight in Claude Code & Cursor

## 1. Install the Skill and MCP Server

```bash
# Add the Preflight skills so your agent knows when and how to call decide/evolve/report
npx skills add MikeKovetsky/preflight

# Connect the hosted MCP server via OAuth 2.1 (opens browser; includes free $10 balance, no card)
claude mcp add --transport http preflight https://preflight.tech/api/mcp
```

## 2. Example Prompts

### Compare two ad creatives before spending budget
> "Compare `ads/v1.png` and `ads/v2.png` with Preflight for US DTC founders spending $10k+/mo on Meta ads. Tell me if it is a `DECISIVE_WIN` or `TIED_LOW_SIGNAL`, and save the `prediction_id`."

Note on local image files: the hosted MCP endpoint (`https://preflight.tech/api/mcp`) cannot read local disk paths directly. Pass public HTTPS image URLs or base64 data URIs (`data:image/png;base64,...`), or run the zero-dependency CLI to auto-encode local files:
```bash
npx run-preflight decide ads/v1.png ads/v2.png --surface ad --audience "US DTC founders spending $10k+/mo on Meta ads"
```

### Evolve a sharper hero headline without inventing claims
> "Use Preflight `evolve` on our current hero `'Ship faster with AI'` for `surface="landing_page_hero"`. Audience: indie developers using Claude Code. Only use these verified facts: `free $10 starter key`, `no credit card`, `one command setup`. Ban hype words (`magic`, `10x`, `AI-powered`). Check `overfit_warning` before editing `index.astro`."

### Report live results for a 100% credit rebate
> "Our email split test for `pred_abc123` finished: `v1` got 4.1% CTR and `v2` got 6.3% CTR over 8,000 sends. Call Preflight `report` with `metric_name="ctr"` and the original variants so we grade accuracy and claim the 100% rebate."
