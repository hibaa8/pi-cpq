# CPQ Extension — PC Configure, Price, Quote

A Pi extension that adds CPQ (Configure, Price, Quote) capability for custom PC builds.

This is an example of using Pi as a domain agent harness: all Pi plumbing lives in
`index.ts`; all CPQ business logic is in pure TypeScript files with no Pi imports.

## Architecture

```
Pi base harness                     CPQ domain layer
─────────────────                   ─────────────────
index.ts                            inventory.ts      — fake parts catalog
  pi.registerTool(...)              bom-builder.ts    — deterministic BOM builder
  pi.on("tool_call", ...)           compatibility.ts  — socket/PSU/cooler checks
  pi.on("session_start", ...)       rules.ts          — pricing, personalization,
                                                         evaluation, repair
                                    SKILL.md          — LLM workflow instructions
```

## Running

From the repo root:

```bash
./pi-test.sh
```

The extension lives in `.pi/extensions/cpq/` and is auto-discovered on every run. You need an `ANTHROPIC_API_KEY` (or other provider key) in your environment.

**Example opening prompt:**

```
I need a PC build for gaming and AI workloads. My budget is $2000.
I prefer NVIDIA and no RGB. Something quiet would be great.
```

### Expected workflow

| Step | Agent action | What you see |
|------|-------------|--------------|
| 1 | Calls `validate_customer_needs` | Checks use_case + budget are present |
| 1a | *(if incomplete)* | Agent asks you the exact clarifying question from the tool |
| 2 | Calls `get_inventory` | Loads the parts catalog (once per session) |
| 3 | Calls `build_boms` | Produces good / better / best BOM tiers |
| 4 | Calls `personalize_quote` | Applies NVIDIA preference, no-RGB swaps, quiet-build choices |
| 5 | Calls `evaluate_quote` | Validates budget, compatibility, constraints |
| 5a | *(if failed)* | Calls `repair_quote`, then re-evaluates (max 2 attempts) |
| 6 | Writes narrative | Customer-facing markdown recommendation with trade-offs |
| 7 | *(if asked)* | Calls `export_quote_markdown` — prompts for confirmation before writing |

**To test the clarification flow:** start with only a vague request like `"I want a new PC"` — the agent will call `validate_customer_needs`, get `is_complete: false`, and ask you for use_case and budget before proceeding.

## What it does

1. Calls `validate_customer_needs` — gates entry; asks clarifying question if use_case or budget is missing
2. Calls `build_boms` to get good / better / best configurations
3. Calls `personalize_quote` to apply brand/RGB/quiet preferences
4. Calls `evaluate_quote` to validate budget, compatibility, and constraints
5. Calls `repair_quote` if evaluation fails
6. Writes a customer-facing narrative
7. Optionally exports to Markdown (always asks for confirmation first)

## Guardrails

- Export requires interactive confirmation (`ctx.ui.confirm`) via the `tool_call` hook
- No email, no external API calls, no real prices
- Parts are sourced exclusively from the fake inventory in `inventory.ts`

## Extending

- Add real parts to `inventory.ts`
- Update allocation fractions in `bom-builder.ts` for different use cases
- Add new evaluation rules in `rules.ts`
- Add new tools in `index.ts` following the same `pi.registerTool(...)` pattern
