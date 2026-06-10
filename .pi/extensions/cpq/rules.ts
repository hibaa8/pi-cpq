/**
 * CPQ domain — pricing, personalization, evaluation, and repair rules.
 *
 * Pure logic. No Pi harness imports.
 */

import type { BomRef, CustomerNeeds } from "./bom-builder.ts";
import { checkCompatibility } from "./compatibility.ts";
import type { Cooler, Cpu, Gpu, Part, PcCase, Ram } from "./inventory.ts";
import { findPartById, INVENTORY } from "./inventory.ts";

// --- Types ---

export interface ValidationResult {
	is_complete: boolean;
	/** Required fields that are missing or invalid. Non-empty means is_complete: false. */
	missing_fields: string[];
	/** Optional soft-missing fields (present but recommended). Only set when is_complete: true. */
	recommended_fields?: string[];
	/** A single targeted question to ask the customer. Only set when is_complete: false. */
	clarifying_question?: string;
}

export interface EvaluationIssue {
	type: "over_budget" | "compatibility" | "out_of_stock" | "preference_violated" | "rgb_conflict" | "quiet_conflict";
	severity: "error" | "warning";
	message: string;
	part_id?: string;
	suggested_fix?: string;
}

export interface EvaluationResult {
	passed: boolean;
	issues: EvaluationIssue[];
	total_price: number;
	budget: number;
	over_budget_by: number;
}

// --- Helpers ---

function partsInBom(bom: BomRef): Part[] {
	const ids = [
		bom.cpu_id,
		bom.gpu_id,
		bom.motherboard_id,
		bom.ram_id,
		bom.storage_id,
		bom.psu_id,
		bom.case_id,
		bom.cooler_id,
	];
	return ids.map((id) => findPartById(id)).filter((p): p is Part => p !== undefined);
}

function totalPrice(bom: BomRef): number {
	return partsInBom(bom).reduce((sum, p) => sum + p.price, 0);
}

/** Find the cheapest substitute in the same category that meets the constraints. */
function findSubstitute<T extends Part>(
	parts: T[],
	currentId: string,
	maxPrice: number,
	requiredTags: string[] = [],
	avoidTags: string[] = [],
): T | undefined {
	return parts
		.filter((p) => p.id !== currentId && p.in_stock && p.price <= maxPrice)
		.filter((p) => requiredTags.every((t) => p.tags.includes(t)))
		.filter((p) => !avoidTags.some((t) => p.tags.includes(t)))
		.sort((a, b) => b.price - a.price)[0]; // best quality within budget
}

// --- Validation ---

/**
 * Validate that customer needs are complete enough to build a quote.
 *
 * Required: use_case, budget (> 0).
 * Recommended: gaming_resolution for gaming/gaming_and_ai builds.
 *
 * Returns is_complete: false with a targeted clarifying_question if required
 * fields are missing. The LLM should ask the clarifying_question and wait for
 * the customer's answer before calling build_boms.
 */
export function validateCustomerNeeds(needs: Partial<CustomerNeeds>): ValidationResult {
	const missing: string[] = [];

	if (!needs.use_case) missing.push("use_case");
	if (needs.budget === undefined || needs.budget === null || needs.budget <= 0) missing.push("budget");

	if (missing.length > 0) {
		let clarifying_question: string;
		if (missing.includes("use_case") && missing.includes("budget")) {
			clarifying_question =
				"What will this PC primarily be used for (gaming, AI workstation, both, or general use), and what is your total budget in USD?";
		} else if (missing.includes("use_case")) {
			clarifying_question =
				"What will this PC primarily be used for — gaming, AI/ML workstation, a mix of both, or general use?";
		} else {
			clarifying_question = "What is your total budget for this build in USD?";
		}
		return { is_complete: false, missing_fields: missing, clarifying_question };
	}

	// Soft recommendations — present but not blocking
	const recommended: string[] = [];
	if ((needs.use_case === "gaming" || needs.use_case === "gaming_and_ai") && !needs.gaming_resolution) {
		recommended.push("gaming_resolution");
	}

	return {
		is_complete: true,
		missing_fields: [],
		recommended_fields: recommended.length > 0 ? recommended : undefined,
	};
}

// --- Evaluation ---

/**
 * Comprehensive quote evaluation.
 * Checks: budget, inventory, compatibility, brand preferences, RGB/quiet constraints.
 */
export function evaluateQuote(bom: BomRef, needs: CustomerNeeds): EvaluationResult {
	const issues: EvaluationIssue[] = [];
	const total = totalPrice(bom);
	const overBy = Math.max(0, total - needs.budget);

	// Budget check
	if (total > needs.budget) {
		issues.push({
			type: "over_budget",
			severity: "error",
			message: `Total $${total} exceeds budget $${needs.budget} by $${overBy}.`,
			suggested_fix: "Call repair_quote to downgrade the most expensive components.",
		});
	}

	// Inventory / stock check
	const ids = [
		bom.cpu_id,
		bom.gpu_id,
		bom.motherboard_id,
		bom.ram_id,
		bom.storage_id,
		bom.psu_id,
		bom.case_id,
		bom.cooler_id,
	];
	for (const id of ids) {
		const part = findPartById(id);
		if (!part) {
			issues.push({
				type: "out_of_stock",
				severity: "error",
				message: `Part ID "${id}" not found in inventory.`,
				part_id: id,
			});
		} else if (!part.in_stock) {
			issues.push({
				type: "out_of_stock",
				severity: "error",
				message: `${part.name} is out of stock.`,
				part_id: id,
				suggested_fix: "Call repair_quote to substitute an in-stock alternative.",
			});
		}
	}

	// Compatibility checks
	const compatIssues = checkCompatibility(bom);
	for (const ci of compatIssues) {
		issues.push({ type: "compatibility", severity: ci.severity, message: ci.message });
	}

	// Brand preference checks
	const gpu = findPartById(bom.gpu_id) as Gpu | undefined;
	const cpu = findPartById(bom.cpu_id) as Cpu | undefined;

	if (gpu && needs.prefer_nvidia && gpu.brand !== "nvidia") {
		issues.push({
			type: "preference_violated",
			severity: "warning",
			message: `GPU ${gpu.name} is ${gpu.brand.toUpperCase()}, but customer prefers NVIDIA.`,
			part_id: bom.gpu_id,
			suggested_fix: "Call personalize_quote to swap to an NVIDIA GPU.",
		});
	}
	if (gpu && needs.prefer_amd_gpu && gpu.brand !== "amd") {
		issues.push({
			type: "preference_violated",
			severity: "warning",
			message: `GPU ${gpu.name} is ${gpu.brand.toUpperCase()}, but customer prefers AMD.`,
			part_id: bom.gpu_id,
			suggested_fix: "Call personalize_quote to swap to an AMD GPU.",
		});
	}
	if (cpu && needs.prefer_intel_cpu && cpu.brand !== "intel") {
		issues.push({
			type: "preference_violated",
			severity: "warning",
			message: `CPU ${cpu.name} is AMD, but customer prefers Intel.`,
			part_id: bom.cpu_id,
			suggested_fix: "Call personalize_quote to swap to an Intel CPU.",
		});
	}
	if (cpu && needs.prefer_amd_cpu && cpu.brand !== "amd") {
		issues.push({
			type: "preference_violated",
			severity: "warning",
			message: `CPU ${cpu.name} is Intel, but customer prefers AMD.`,
			part_id: bom.cpu_id,
			suggested_fix: "Call personalize_quote to swap to an AMD CPU.",
		});
	}

	// RGB constraint
	if (needs.no_rgb) {
		const rgbParts = partsInBom(bom).filter((p) => "has_rgb" in p && (p as Gpu | Ram | PcCase).has_rgb);
		for (const rp of rgbParts) {
			issues.push({
				type: "rgb_conflict",
				severity: "warning",
				message: `${rp.name} has RGB lighting, but customer requested no RGB.`,
				part_id: rp.id,
				suggested_fix: "Call personalize_quote to swap this part for a non-RGB alternative.",
			});
		}
	}

	// Quiet constraint
	if (needs.quiet_build) {
		const pc_case = findPartById(bom.case_id) as PcCase | undefined;
		const cooler = findPartById(bom.cooler_id) as Cooler | undefined;
		if (pc_case && !pc_case.quiet) {
			issues.push({
				type: "quiet_conflict",
				severity: "warning",
				message: `Case ${pc_case.name} is not optimized for quiet operation.`,
				part_id: bom.case_id,
				suggested_fix: "Call personalize_quote to swap to a quiet case.",
			});
		}
		if (cooler && !cooler.quiet) {
			issues.push({
				type: "quiet_conflict",
				severity: "warning",
				message: `Cooler ${cooler.name} is not a quiet model.`,
				part_id: bom.cooler_id,
				suggested_fix: "Call personalize_quote to swap to a quiet cooler.",
			});
		}
	}

	const hasErrors = issues.some((i) => i.severity === "error");
	return { passed: !hasErrors, issues, total_price: total, budget: needs.budget, over_budget_by: overBy };
}

// --- Personalization ---

/**
 * Apply brand, RGB, and quiet preferences to an existing BOM.
 * Swaps parts that violate preferences for the best available alternative.
 * Returns a new BomRef (original is not mutated).
 */
export function personalizeQuote(bom: BomRef, needs: CustomerNeeds): BomRef {
	const result: BomRef = { ...bom, warnings: [...bom.warnings] };
	const total = totalPrice(bom);
	const budget = needs.budget;

	// GPU brand swap
	const gpu = findPartById(bom.gpu_id) as Gpu | undefined;
	if (gpu) {
		const needsNvidia = needs.prefer_nvidia && gpu.brand !== "nvidia";
		const needsAmd = needs.prefer_amd_gpu && gpu.brand !== "amd";
		if (needsNvidia || needsAmd) {
			const brandTag = needsNvidia ? "nvidia" : "amd";
			const budget_for_gpu = gpu.price + (budget - total); // headroom
			const sub = findSubstitute<Gpu>(INVENTORY.gpus, bom.gpu_id, Math.max(gpu.price, budget_for_gpu), [brandTag]);
			if (sub) {
				result.gpu_id = sub.id;
			} else {
				result.warnings.push(
					`No ${brandTag.toUpperCase()} GPU available at or near current price point; keeping ${gpu.name}.`,
				);
			}
		}
	}

	// CPU brand swap
	const cpu = findPartById(bom.cpu_id) as Cpu | undefined;
	if (cpu) {
		const needsIntel = needs.prefer_intel_cpu && cpu.brand !== "intel";
		const needsAmdCpu = needs.prefer_amd_cpu && cpu.brand !== "amd";
		if (needsIntel || needsAmdCpu) {
			const brandTag = needsIntel ? "intel" : "amd";
			const sub = findSubstitute<Cpu>(INVENTORY.cpus, bom.cpu_id, cpu.price * 1.1, [brandTag]);
			if (sub) {
				// CPU brand change may require a different motherboard socket
				result.cpu_id = sub.id;
				if (sub.socket !== cpu.socket) {
					const mbTag = sub.socket === "AM5" ? "am5" : "lga1700";
					const mbSub = findSubstitute(INVENTORY.motherboards, bom.motherboard_id, budget * 0.15, [mbTag]);
					if (mbSub) result.motherboard_id = mbSub.id;
					else
						result.warnings.push(
							`Switched CPU to ${sub.name} but no compatible motherboard found; review manually.`,
						);
				}
			} else {
				result.warnings.push(`No ${brandTag} CPU available at this price point; keeping ${cpu.name}.`);
			}
		}
	}

	// RGB swap for RAM, case, cooler (GPU handled above; GPU RGB is a known inventory gap)
	if (needs.no_rgb) {
		const ram = findPartById(bom.ram_id) as Ram | undefined;
		if (ram?.has_rgb) {
			const sub = findSubstitute<Ram>(INVENTORY.ram, bom.ram_id, ram.price, [], ["rgb"]);
			if (sub) result.ram_id = sub.id;
		}

		const pc_case = findPartById(bom.case_id) as PcCase | undefined;
		if (pc_case?.has_rgb) {
			const sub = findSubstitute<PcCase>(INVENTORY.cases, bom.case_id, pc_case.price * 1.2, [], ["rgb"]);
			if (sub) result.case_id = sub.id;
		}

		const cooler = findPartById(bom.cooler_id) as Cooler | undefined;
		if (cooler?.has_rgb) {
			const sub = findSubstitute<Cooler>(
				INVENTORY.coolers.filter((c) => c.tdp_support >= (findPartById(result.cpu_id) as Cpu).tdp),
				bom.cooler_id,
				cooler.price * 1.2,
				[],
				["rgb"],
			);
			if (sub) result.cooler_id = sub.id;
		}
	}

	// Quiet swap for case and cooler
	if (needs.quiet_build) {
		const pc_case = findPartById(result.case_id) as PcCase | undefined;
		if (pc_case && !pc_case.quiet) {
			const sub = findSubstitute<PcCase>(INVENTORY.cases, result.case_id, pc_case.price * 1.5, ["quiet"]);
			if (sub) result.case_id = sub.id;
		}

		const cooler = findPartById(result.cooler_id) as Cooler | undefined;
		const resolvedCpu = findPartById(result.cpu_id) as Cpu | undefined;
		if (cooler && !cooler.quiet) {
			const sub = findSubstitute<Cooler>(
				INVENTORY.coolers.filter((c) => c.tdp_support >= (resolvedCpu?.tdp ?? 0)),
				result.cooler_id,
				cooler.price * 1.5,
				["quiet"],
			);
			if (sub) result.cooler_id = sub.id;
		}
	}

	// Recalculate total
	result.total_price = totalPrice(result);
	return result;
}

// --- Repair ---

/**
 * Attempt to fix evaluation issues by substituting parts.
 * Handles: over_budget (downgrade most expensive part), preference_violated,
 * rgb_conflict, quiet_conflict. Compatibility issues require manual review.
 */
export function repairQuote(bom: BomRef, issues: EvaluationIssue[], needs: CustomerNeeds): BomRef {
	let result: BomRef = { ...bom, warnings: [...bom.warnings] };

	for (const issue of issues) {
		if (issue.severity !== "error" && issue.type !== "preference_violated") continue;

		if (issue.type === "over_budget") {
			// Find and downgrade the most expensive non-CPU/GPU part first, then GPU, then CPU
			const parts = partsInBom(result).sort((a, b) => b.price - a.price);
			let fixed = false;
			for (const expensive of parts) {
				const target = needs.budget - (totalPrice(result) - expensive.price);
				if (target <= 0) continue;
				let sub: Part | undefined;
				if (expensive.category === "gpu") sub = findSubstitute<Gpu>(INVENTORY.gpus, expensive.id, target);
				else if (expensive.category === "cpu") sub = findSubstitute<Cpu>(INVENTORY.cpus, expensive.id, target);
				else if (expensive.category === "ram") sub = findSubstitute<Ram>(INVENTORY.ram, expensive.id, target);
				else if (expensive.category === "cooler")
					sub = findSubstitute<Cooler>(INVENTORY.coolers, expensive.id, target);
				else if (expensive.category === "case") sub = findSubstitute<PcCase>(INVENTORY.cases, expensive.id, target);

				if (sub) {
					if (expensive.category === "gpu") result = { ...result, gpu_id: sub.id };
					else if (expensive.category === "cpu") result = { ...result, cpu_id: sub.id };
					else if (expensive.category === "ram") result = { ...result, ram_id: sub.id };
					else if (expensive.category === "cooler") result = { ...result, cooler_id: sub.id };
					else if (expensive.category === "case") result = { ...result, case_id: sub.id };
					result.total_price = totalPrice(result);
					fixed = true;
					break;
				}
			}
			if (!fixed) result.warnings.push("Could not bring total within budget; all cheaper alternatives exhausted.");
		}

		// Preference, RGB, quiet: delegate to personalizeQuote
		if (["preference_violated", "rgb_conflict", "quiet_conflict"].includes(issue.type)) {
			result = personalizeQuote(result, needs);
		}
	}

	result.total_price = totalPrice(result);
	return result;
}

// --- Quote formatting ---

/** Render a BOM as a human-readable Markdown section. */
export function formatBomAsMarkdown(bom: BomRef): string {
	const parts = [
		{ label: "CPU", id: bom.cpu_id },
		{ label: "GPU", id: bom.gpu_id },
		{ label: "Motherboard", id: bom.motherboard_id },
		{ label: "RAM", id: bom.ram_id },
		{ label: "Storage", id: bom.storage_id },
		{ label: "PSU", id: bom.psu_id },
		{ label: "Case", id: bom.case_id },
		{ label: "Cooler", id: bom.cooler_id },
	];

	const lines = parts.map(({ label, id }) => {
		const part = findPartById(id);
		return part ? `| ${label} | ${part.name} | $${part.price} |` : `| ${label} | (unknown: ${id}) | — |`;
	});

	const header = `| Component | Part | Price |\n|-----------|------|-------|\n`;
	const warnings = bom.warnings.length > 0 ? `\n**Warnings:**\n${bom.warnings.map((w) => `- ${w}`).join("\n")}` : "";
	return `${header}${lines.join("\n")}\n| **Total** | | **$${bom.total_price}** |${warnings}`;
}
