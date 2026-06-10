/**
 * CPQ Extension — Configure, Price, Quote for custom PC builds.
 *
 * Pi harness layer: registers CPQ tools and a guardrail hook.
 * Domain logic lives in bom-builder.ts, rules.ts, compatibility.ts, inventory.ts.
 *
 * Load this extension by placing it (or a symlink) in .pi/extensions/cpq/
 * or run: pi --extensions /path/to/cpq
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import type { BomRef, CustomerNeeds } from "./bom-builder.ts";
import { buildGoodBetterBestBoms } from "./bom-builder.ts";
import { checkCompatibility } from "./compatibility.ts";
import { getAllParts, INVENTORY } from "./inventory.ts";
import { evaluateQuote, formatBomAsMarkdown, personalizeQuote, repairQuote, validateCustomerNeeds } from "./rules.ts";

// ---------------------------------------------------------------------------
// Shared TypeBox schemas
// ---------------------------------------------------------------------------

// A BOM expressed as inventory part IDs — passed between tools by the LLM.
const BomRefSchema = Type.Object({
	tier: Type.Union([Type.Literal("good"), Type.Literal("better"), Type.Literal("best")], {
		description: "Which tier this BOM represents",
	}),
	cpu_id: Type.String({ description: "CPU part ID from inventory" }),
	gpu_id: Type.String({ description: "GPU part ID from inventory" }),
	motherboard_id: Type.String({ description: "Motherboard part ID from inventory" }),
	ram_id: Type.String({ description: "RAM part ID from inventory" }),
	storage_id: Type.String({ description: "Storage part ID from inventory" }),
	psu_id: Type.String({ description: "PSU part ID from inventory" }),
	case_id: Type.String({ description: "Case part ID from inventory" }),
	cooler_id: Type.String({ description: "Cooler part ID from inventory" }),
	total_price: Type.Number({ description: "Sum of all part prices" }),
	warnings: Type.Array(Type.String(), { description: "Non-fatal issues detected during BOM construction" }),
});

const CustomerNeedsSchema = Type.Object({
	use_case: Type.Union(
		[Type.Literal("gaming"), Type.Literal("workstation"), Type.Literal("gaming_and_ai"), Type.Literal("general")],
		{ description: "Primary use case for the build" },
	),
	budget: Type.Number({ description: "Customer budget in USD" }),
	performance_priorities: Type.Array(Type.String(), {
		description: "e.g. ['high_fps', 'quiet', 'ai_inference', '4k_gaming']",
	}),
	prefer_nvidia: Type.Optional(Type.Boolean({ description: "Customer prefers NVIDIA GPUs" })),
	prefer_amd_gpu: Type.Optional(Type.Boolean({ description: "Customer prefers AMD GPUs" })),
	prefer_intel_cpu: Type.Optional(Type.Boolean({ description: "Customer prefers Intel CPUs" })),
	prefer_amd_cpu: Type.Optional(Type.Boolean({ description: "Customer prefers AMD CPUs" })),
	quiet_build: Type.Optional(Type.Boolean({ description: "Customer wants a quiet system" })),
	no_rgb: Type.Optional(Type.Boolean({ description: "Customer does not want RGB lighting" })),
	gaming_resolution: Type.Optional(
		Type.Union([Type.Literal("1080p"), Type.Literal("1440p"), Type.Literal("4k")], {
			description: "Target gaming resolution",
		}),
	),
});

// Partial schema for validate_customer_needs — all fields optional because the
// LLM may call this before all details are known.
const PartialCustomerNeedsSchema = Type.Object({
	use_case: Type.Optional(
		Type.Union(
			[Type.Literal("gaming"), Type.Literal("workstation"), Type.Literal("gaming_and_ai"), Type.Literal("general")],
			{ description: "Primary use case, if known" },
		),
	),
	budget: Type.Optional(Type.Number({ description: "Total budget in USD, if known" })),
	performance_priorities: Type.Optional(Type.Array(Type.String(), { description: "e.g. ['high_fps', 'quiet']" })),
	prefer_nvidia: Type.Optional(Type.Boolean()),
	prefer_amd_gpu: Type.Optional(Type.Boolean()),
	prefer_intel_cpu: Type.Optional(Type.Boolean()),
	prefer_amd_cpu: Type.Optional(Type.Boolean()),
	quiet_build: Type.Optional(Type.Boolean()),
	no_rgb: Type.Optional(Type.Boolean()),
	gaming_resolution: Type.Optional(Type.Union([Type.Literal("1080p"), Type.Literal("1440p"), Type.Literal("4k")])),
});

// ---------------------------------------------------------------------------
// Extension entry point (Pi harness)
// ---------------------------------------------------------------------------

export default function cpqExtension(pi: ExtensionAPI) {
	// --- Guardrail: confirm before writing files (Pi harness hook) ---
	pi.on("tool_call", async (event, ctx) => {
		if (event.toolName === "export_quote_markdown") {
			if (!ctx.hasUI) {
				return { block: true, reason: "export_quote_markdown requires interactive mode for confirmation." };
			}
			const outputPath = (event.input as { output_path?: string }).output_path ?? "a markdown file";
			const confirmed = await ctx.ui.confirm(
				"Export quote?",
				`Write quote to: ${outputPath}\n\nThis will create or overwrite the file.`,
			);
			if (!confirmed) {
				return { block: true, reason: "Quote export cancelled by user." };
			}
		}
		return undefined;
	});

	// --- Tool: validate_customer_needs (CPQ domain) ---
	pi.registerTool({
		name: "validate_customer_needs",
		label: "Validate Customer Needs",
		description:
			"Check whether the customer needs are complete enough to build a quote. Always call this before build_boms. Returns is_complete, missing_fields, and a clarifying_question to ask the customer if anything required is missing.",
		parameters: PartialCustomerNeedsSchema,
		async execute(_id, params) {
			// Pi harness passes validated params; domain logic is pure
			const result = validateCustomerNeeds(params as Parameters<typeof validateCustomerNeeds>[0]);

			const lines: string[] = [];
			lines.push(`**is_complete:** ${result.is_complete}`);
			if (result.missing_fields.length > 0) {
				lines.push(`**missing_fields:** ${result.missing_fields.join(", ")}`);
			}
			if (result.recommended_fields && result.recommended_fields.length > 0) {
				lines.push(`**recommended_fields:** ${result.recommended_fields.join(", ")} (not blocking)`);
			}
			if (result.clarifying_question) {
				lines.push(`**clarifying_question:** ${result.clarifying_question}`);
			}

			return {
				content: [{ type: "text", text: lines.join("\n") }],
				details: result,
			};
		},
	});

	// --- Tool: get_inventory (CPQ domain) ---
	pi.registerTool({
		name: "get_inventory",
		label: "Get Inventory",
		description:
			"Return the full fake PC parts catalog. Call this first to understand available parts and their IDs before building any quote.",
		parameters: Type.Object({}),
		async execute() {
			const summary = {
				cpus: INVENTORY.cpus.map((p) => ({
					id: p.id,
					name: p.name,
					socket: p.socket,
					cores: p.cores,
					tdp: p.tdp,
					price: p.price,
					in_stock: p.in_stock,
				})),
				gpus: INVENTORY.gpus.map((p) => ({
					id: p.id,
					name: p.name,
					brand: p.brand,
					vram_gb: p.vram_gb,
					tdp: p.tdp,
					price: p.price,
					has_rgb: p.has_rgb,
					in_stock: p.in_stock,
				})),
				motherboards: INVENTORY.motherboards.map((p) => ({
					id: p.id,
					name: p.name,
					socket: p.socket,
					price: p.price,
				})),
				ram: INVENTORY.ram.map((p) => ({
					id: p.id,
					name: p.name,
					capacity_gb: p.capacity_gb,
					price: p.price,
					has_rgb: p.has_rgb,
				})),
				storage: INVENTORY.storage.map((p) => ({
					id: p.id,
					name: p.name,
					capacity_gb: p.capacity_gb,
					price: p.price,
				})),
				psus: INVENTORY.psus.map((p) => ({ id: p.id, name: p.name, wattage: p.wattage, price: p.price })),
				cases: INVENTORY.cases.map((p) => ({
					id: p.id,
					name: p.name,
					quiet: p.quiet,
					has_rgb: p.has_rgb,
					price: p.price,
				})),
				coolers: INVENTORY.coolers.map((p) => ({
					id: p.id,
					name: p.name,
					tdp_support: p.tdp_support,
					quiet: p.quiet,
					has_rgb: p.has_rgb,
					price: p.price,
				})),
			};

			return {
				content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
				details: summary,
			};
		},
	});

	// --- Tool: build_boms (CPQ domain) ---
	pi.registerTool({
		name: "build_boms",
		label: "Build BOMs",
		description:
			"Build good / better / best PC configurations from customer needs. Returns three BOMs with part IDs and totals. Always call this before evaluate_quote.",
		parameters: CustomerNeedsSchema,
		async execute(_id, params) {
			// Pi harness passes validated params; domain logic is pure
			const needs = params as CustomerNeeds;
			const boms = buildGoodBetterBestBoms(needs);

			const text = [
				`## Good ($${boms.good.total_price})`,
				formatBomAsMarkdown(boms.good),
				`## Better ($${boms.better.total_price})`,
				formatBomAsMarkdown(boms.better),
				`## Best ($${boms.best.total_price})`,
				formatBomAsMarkdown(boms.best),
			].join("\n\n");

			return { content: [{ type: "text", text }], details: boms };
		},
	});

	// --- Tool: check_compatibility (CPQ domain) ---
	pi.registerTool({
		name: "check_compatibility",
		label: "Check Compatibility",
		description:
			"Check CPU socket, PSU wattage, and cooler TDP adequacy for a BOM. Returns a list of compatibility issues (empty = compatible).",
		parameters: BomRefSchema,
		async execute(_id, params) {
			const bom = params as BomRef;
			const issues = checkCompatibility(bom);

			if (issues.length === 0) {
				return {
					content: [{ type: "text", text: "All compatibility checks passed." }],
					details: { issues: [] },
				};
			}

			const lines = issues.map((i) => `- [${i.severity.toUpperCase()}] ${i.message}`).join("\n");
			return {
				content: [{ type: "text", text: `Compatibility issues found:\n${lines}` }],
				details: { issues },
			};
		},
	});

	// --- Tool: personalize_quote (CPQ domain) ---
	pi.registerTool({
		name: "personalize_quote",
		label: "Personalize Quote",
		description:
			"Apply customer brand preferences, RGB constraints, and quiet-build requirements to an existing BOM. Swaps parts that violate preferences. Returns an updated BOM.",
		parameters: Type.Object({
			bom: BomRefSchema,
			needs: CustomerNeedsSchema,
		}),
		async execute(_id, params) {
			const bom = params.bom as BomRef;
			const needs = params.needs as CustomerNeeds;
			const updated = personalizeQuote(bom, needs);

			const text = `## Personalized BOM ($${updated.total_price})\n\n${formatBomAsMarkdown(updated)}`;
			return { content: [{ type: "text", text }], details: updated };
		},
	});

	// --- Tool: evaluate_quote (CPQ domain) ---
	pi.registerTool({
		name: "evaluate_quote",
		label: "Evaluate Quote",
		description:
			"Comprehensive quote evaluation: checks budget, inventory availability, hardware compatibility, brand preferences, and RGB/quiet constraints. Returns passed/failed with a list of issues.",
		parameters: Type.Object({
			bom: BomRefSchema,
			needs: CustomerNeedsSchema,
		}),
		async execute(_id, params) {
			const bom = params.bom as BomRef;
			const needs = params.needs as CustomerNeeds;
			const result = evaluateQuote(bom, needs);

			const statusLine = result.passed
				? "PASSED — quote is valid."
				: `FAILED — ${result.issues.filter((i) => i.severity === "error").length} error(s), ${result.issues.filter((i) => i.severity === "warning").length} warning(s).`;
			const issueLines = result.issues
				.map((i) => `- [${i.severity.toUpperCase()}] ${i.message}${i.suggested_fix ? ` → ${i.suggested_fix}` : ""}`)
				.join("\n");

			const text = [
				`**Status:** ${statusLine}`,
				`**Total:** $${result.total_price} / Budget: $${result.budget}${result.over_budget_by > 0 ? ` (over by $${result.over_budget_by})` : ""}`,
				result.issues.length > 0 ? `\n**Issues:**\n${issueLines}` : "",
			]
				.filter(Boolean)
				.join("\n");

			return { content: [{ type: "text", text }], details: result };
		},
	});

	// --- Tool: repair_quote (CPQ domain) ---
	pi.registerTool({
		name: "repair_quote",
		label: "Repair Quote",
		description:
			"Attempt to fix evaluation issues by substituting parts. Handles over-budget (downgrade most expensive part), preference violations, RGB conflicts, and quiet conflicts. Returns an updated BOM.",
		parameters: Type.Object({
			bom: BomRefSchema,
			needs: CustomerNeedsSchema,
			issues: Type.Array(
				Type.Object({
					type: Type.String(),
					severity: Type.Union([Type.Literal("error"), Type.Literal("warning")]),
					message: Type.String(),
					part_id: Type.Optional(Type.String()),
					suggested_fix: Type.Optional(Type.String()),
				}),
				{ description: "Issues from evaluate_quote to fix" },
			),
		}),
		async execute(_id, params) {
			const bom = params.bom as BomRef;
			const needs = params.needs as CustomerNeeds;
			const repaired = repairQuote(bom, params.issues as ReturnType<typeof evaluateQuote>["issues"], needs);

			const text = `## Repaired BOM ($${repaired.total_price})\n\n${formatBomAsMarkdown(repaired)}`;
			return { content: [{ type: "text", text }], details: repaired };
		},
	});

	// --- Tool: search_quote_history (CPQ domain) ---
	pi.registerTool({
		name: "search_quote_history",
		label: "Search Quote History",
		description:
			"List previously exported quotes from the cpq-quotes/ directory in the working directory. Returns filenames, dates, and first lines of each quote.",
		parameters: Type.Object({
			query: Type.Optional(Type.String({ description: "Optional substring to filter quote filenames" })),
		}),
		async execute(_id, params, _signal, _onUpdate, ctx) {
			// Pi harness ctx provides the working directory
			const quotesDir = path.join(ctx.cwd, "cpq-quotes");

			if (!fs.existsSync(quotesDir)) {
				return {
					content: [{ type: "text", text: "No quote history found. No cpq-quotes/ directory exists yet." }],
					details: { quotes: [] },
				};
			}

			const files = fs.readdirSync(quotesDir).filter((f) => f.endsWith(".md"));
			const filtered = params.query ? files.filter((f) => f.includes(params.query!)) : files;

			const quotes = filtered.map((filename) => {
				const fullPath = path.join(quotesDir, filename);
				const stat = fs.statSync(fullPath);
				const firstLine = fs.readFileSync(fullPath, "utf-8").split("\n")[0] ?? "";
				return { filename, created: stat.birthtime.toISOString(), title: firstLine.replace(/^#+\s*/, "") };
			});

			if (quotes.length === 0) {
				return {
					content: [{ type: "text", text: "No quotes found matching the query." }],
					details: { quotes: [] },
				};
			}

			const lines = quotes.map((q) => `- **${q.filename}** (${q.created.slice(0, 10)}): ${q.title}`).join("\n");
			return {
				content: [{ type: "text", text: `Found ${quotes.length} quote(s):\n\n${lines}` }],
				details: { quotes },
			};
		},
	});

	// --- Tool: export_quote_markdown (CPQ domain + Pi harness guardrail) ---
	// The tool_call hook above handles the confirm() gate before this runs.
	pi.registerTool({
		name: "export_quote_markdown",
		label: "Export Quote",
		description:
			"Write a quote to a Markdown file in the cpq-quotes/ directory. Requires user confirmation (handled by extension guardrail). Do not call this for emails or external systems.",
		parameters: Type.Object({
			bom: BomRefSchema,
			narrative: Type.String({ description: "Customer-facing recommendation narrative written by the assistant" }),
			customer_ref: Type.Optional(
				Type.String({ description: "Short customer reference slug, e.g. 'jane-gaming-2200'" }),
			),
		}),
		async execute(_id, params, _signal, _onUpdate, ctx) {
			// Pi harness ctx provides the working directory for file output
			const quotesDir = path.join(ctx.cwd, "cpq-quotes");
			if (!fs.existsSync(quotesDir)) {
				fs.mkdirSync(quotesDir, { recursive: true });
			}

			const bom = params.bom as BomRef;
			const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
			const slug = params.customer_ref ?? `quote-${bom.tier}`;
			const filename = `${timestamp}-${slug}.md`;
			const outputPath = path.join(quotesDir, filename);

			const totalParts = getAllParts();
			const partNames: Record<string, string> = {};
			for (const p of totalParts) partNames[p.id] = p.name;

			const content = [
				`# PC Build Quote — ${slug}`,
				``,
				`**Generated:** ${new Date().toISOString()}`,
				`**Tier:** ${bom.tier.charAt(0).toUpperCase() + bom.tier.slice(1)}`,
				`**Total:** $${bom.total_price}`,
				``,
				`---`,
				``,
				`## Recommendation`,
				``,
				params.narrative,
				``,
				`---`,
				``,
				`## Bill of Materials`,
				``,
				formatBomAsMarkdown(bom),
				``,
				`---`,
				``,
				`> **Disclaimer:** All prices are estimates based on fake inventory data for demonstration purposes only.`,
				`> Do not use these prices for actual purchasing decisions.`,
			].join("\n");

			fs.writeFileSync(outputPath, content, "utf-8");

			return {
				content: [{ type: "text", text: `Quote exported to: ${outputPath}` }],
				details: { outputPath, filename },
			};
		},
	});

	pi.on("session_start", (_event, ctx) => {
		ctx.ui.notify("CPQ extension loaded — PC Configure/Price/Quote tools available.", "info");
	});
}
