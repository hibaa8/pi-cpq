---
name: cpq
description: Configure, Price, and Quote custom PC builds. Use this skill when the user asks for a PC build recommendation, hardware quote, or custom workstation/gaming rig configuration.
---

# CPQ Skill — PC Configure, Price, Quote

Use this skill for any request involving PC build recommendations, hardware configurations, or custom quotes.

## Workflow

Follow these steps in order. Do not skip steps.

### 1. Validate customer needs

Extract what you know from the conversation, then call `validate_customer_needs` with all fields you can infer.

- If `is_complete: false` → ask the customer the exact `clarifying_question` returned by the tool. **Do not call `build_boms` yet.** Wait for the customer's answer, then call `validate_customer_needs` again.
- If `is_complete: true` → proceed to step 2. If `recommended_fields` is non-empty (e.g. `gaming_resolution`), you may ask once or make a reasonable default assumption.

Required fields: `use_case`, `budget`.

### 2. Get inventory

Call `get_inventory` to confirm available parts. Do this once per session, not per quote.

### 3. Build initial BOMs

Call `build_boms` with the extracted customer needs. This returns three BOM tiers (good / better / best) as structured part-ID references.

### 4. Personalize

Call `personalize_quote` on the tier the customer is most likely to choose (usually "better" or "best"). Pass the BOM and needs. This applies brand preferences, no-RGB swaps, and quiet-build substitutions.

### 5. Evaluate

Call `evaluate_quote` on the personalized BOM. Review the result:
- `passed: true` → proceed to narrative
- `passed: false` → proceed to repair

### 6. Repair (if evaluation failed)

Call `repair_quote` with the BOM, needs, and the issue list from `evaluate_quote`. Then re-run `evaluate_quote` on the repaired BOM. Repeat at most twice. If still failing after two repairs, present the best available result and explain the issues to the customer.

### 7. Write the narrative

Write a customer-facing recommendation as a markdown section. Include:
- Summary of why this configuration fits the customer's needs
- Highlight of the key components (GPU, CPU)
- Any trade-offs or warnings from the BOM
- What the customer gets at each tier (if presenting all three)
- A note that prices are estimates based on demo inventory data

Do NOT invent parts outside the inventory. Do NOT claim live prices.

### 8. Export (optional, requires approval)

If the customer wants to save the quote, call `export_quote_markdown` with the finalized BOM and narrative. The extension will ask for user confirmation before writing the file.

### 9. Quote history

If the customer asks to review past quotes, call `search_quote_history`.

---

## Guardrails

- **Never exceed the customer's budget without explicitly flagging it.** If the best valid configuration is over budget, say so and explain what was cut.
- **Never recommend parts outside the inventory.** If you cannot build a suitable configuration from the available parts, say so.
- **Never claim live or real prices.** Always note that prices are demo data.
- **Never send an email, contact the customer, or modify external systems.** Only `export_quote_markdown` (file write) is permitted as an irreversible action, and only with user approval.
- **Ask for clarification** if use_case or budget are genuinely ambiguous.

---

## Tool reference

| Tool | When to use |
|------|------------|
| `validate_customer_needs` | Always first — gates entry to build_boms |
| `get_inventory` | Once per session, before the first quote |
| `build_boms` | Only after validate_customer_needs returns is_complete: true |
| `check_compatibility` | Optional standalone check on any BOM |
| `personalize_quote` | After build_boms, before evaluate_quote |
| `evaluate_quote` | Before presenting or exporting any quote |
| `repair_quote` | When evaluate_quote returns passed: false |
| `search_quote_history` | When customer asks about past quotes |
| `export_quote_markdown` | Only when customer explicitly asks to save/export |
