/**
 * CPQ domain — deterministic good/better/best BOM builder.
 *
 * Pure logic. No Pi harness imports.
 * Given customer needs and budget, produces three tiered bills of materials.
 */

import type { Cooler, Cpu, Gpu, Motherboard, PcCase, Psu, Ram, Storage } from "./inventory.ts";
import { INVENTORY } from "./inventory.ts";

export type UseCase = "gaming" | "workstation" | "gaming_and_ai" | "general";

export interface CustomerNeeds {
	use_case: UseCase;
	budget: number;
	performance_priorities: string[];
	prefer_nvidia?: boolean;
	prefer_amd_gpu?: boolean;
	prefer_intel_cpu?: boolean;
	prefer_amd_cpu?: boolean;
	quiet_build?: boolean;
	no_rgb?: boolean;
	gaming_resolution?: "1080p" | "1440p" | "4k";
}

/** A BOM expressed as inventory part IDs + derived totals. */
export interface BomRef {
	tier: "good" | "better" | "best";
	cpu_id: string;
	gpu_id: string;
	motherboard_id: string;
	ram_id: string;
	storage_id: string;
	psu_id: string;
	case_id: string;
	cooler_id: string;
	total_price: number;
	warnings: string[];
}

export interface GoodBetterBestBoms {
	good: BomRef;
	better: BomRef;
	best: BomRef;
}

// --- Part selection helpers ---

/** Pick the highest-priced part within budget that best matches the preferred tags. */
function selectPart<T extends { id: string; price: number; in_stock: boolean; tags: string[] }>(
	parts: T[],
	maxPrice: number,
	preferTags: string[],
	avoidTags: string[] = [],
): T {
	const candidates = parts
		.filter((p) => p.in_stock && p.price <= maxPrice)
		.filter((p) => !avoidTags.some((t) => p.tags.includes(t)));

	const pool = candidates.length > 0 ? candidates : parts.filter((p) => p.in_stock);

	// Score: tag matches (dominant) + price within budget (tiebreaker)
	const scored = pool.map((p) => ({
		part: p,
		score: preferTags.filter((t) => p.tags.includes(t)).length * 10000 + p.price,
	}));
	scored.sort((a, b) => b.score - a.score);
	return scored[0].part;
}

/** Pick the cheapest PSU that covers the required wattage. */
function selectPsu(psus: Psu[], requiredWatts: number): Psu {
	const adequate = psus.filter((p) => p.in_stock && p.wattage >= requiredWatts).sort((a, b) => a.wattage - b.wattage);
	return adequate[0] ?? psus.sort((a, b) => b.wattage - a.wattage)[0];
}

// --- Per-use-case tag sets ---

function getUseCaseTags(needs: CustomerNeeds): string[] {
	const tags: string[] = [];
	if (needs.use_case === "gaming" || needs.use_case === "gaming_and_ai") {
		tags.push("gaming", "dlss", "ray-tracing");
	}
	if (needs.use_case === "workstation" || needs.use_case === "gaming_and_ai") {
		tags.push("workstation", "ai", "high-end");
	}
	if (needs.gaming_resolution) tags.push(needs.gaming_resolution);
	if (needs.performance_priorities.includes("high_fps")) tags.push("gaming");
	if (needs.performance_priorities.includes("ai_inference")) tags.push("ai");
	return tags;
}

// --- BOM tier builder ---

/**
 * Build a single BOM tier.
 *
 * Strategy:
 *   1. Allocate GPU and CPU budgets as fractions of the tier target.
 *   2. Pick the best-scoring GPU and CPU within those budgets.
 *   3. Pick a compatible motherboard (matching CPU socket).
 *   4. Pick PSU sized to CPU+GPU TDP + 150W headroom.
 *   5. Pick RAM, storage, case, cooler with remaining budget.
 *   6. Warn if total overshoots the tier target.
 */
function buildTier(needs: CustomerNeeds, tierBudget: number, tierName: "good" | "better" | "best"): BomRef {
	const warnings: string[] = [];
	const useCaseTags = getUseCaseTags(needs);

	// GPU fraction of tier budget by use case
	const gpuFractions: Record<UseCase, number> = {
		gaming: 0.38,
		gaming_and_ai: 0.44,
		workstation: 0.3,
		general: 0.34,
	};
	const cpuFractions: Record<UseCase, number> = {
		gaming: 0.18,
		gaming_and_ai: 0.18,
		workstation: 0.22,
		general: 0.2,
	};

	const gpuBudget = tierBudget * gpuFractions[needs.use_case];
	const cpuBudget = tierBudget * cpuFractions[needs.use_case];

	// GPU preference tags
	const gpuPreferTags = [...useCaseTags];
	const gpuAvoidTags: string[] = [];
	if (needs.prefer_nvidia) gpuPreferTags.push("nvidia");
	if (needs.prefer_amd_gpu) gpuPreferTags.push("amd");
	// Note: all NVIDIA RTX cards in inventory have has_rgb=true; warn if no_rgb + prefer_nvidia conflict
	if (needs.no_rgb && !needs.prefer_nvidia) gpuAvoidTags.push("rgb"); // only avoid RGB if no nvidia preference

	const gpu = selectPart<Gpu>(INVENTORY.gpus, gpuBudget, gpuPreferTags, gpuAvoidTags);

	if (needs.no_rgb && gpu.has_rgb) {
		warnings.push(
			`${gpu.name} has RGB; no ${gpu.brand === "nvidia" ? "NVIDIA" : ""} non-RGB variant available at this price point.`,
		);
	}

	// CPU preference tags
	const cpuPreferTags = [...useCaseTags];
	if (needs.prefer_intel_cpu) cpuPreferTags.push("intel");
	if (needs.prefer_amd_cpu) cpuPreferTags.push("amd");

	const cpu = selectPart<Cpu>(INVENTORY.cpus, cpuBudget, cpuPreferTags);

	// Motherboard: must match CPU socket
	const mbTags = cpu.socket === "AM5" ? ["am5"] : ["lga1700"];
	const mb = selectPart<Motherboard>(INVENTORY.motherboards, tierBudget * 0.13, mbTags);

	if (mb.socket !== cpu.socket) {
		warnings.push(`Motherboard socket ${mb.socket} may not match CPU socket ${cpu.socket}. Review manually.`);
	}

	// PSU: CPU TDP + GPU TDP + 150W overhead
	const requiredWatts = cpu.tdp + gpu.tdp + 150;
	const psu = selectPsu(INVENTORY.psus, requiredWatts);

	// RAM: 64GB for workstation/AI, 32GB otherwise
	const ramTags = needs.use_case === "workstation" || needs.use_case === "gaming_and_ai" ? ["64gb"] : ["32gb"];
	const ramAvoidTags = needs.no_rgb ? ["rgb"] : [];
	const ram = selectPart<Ram>(INVENTORY.ram, tierBudget * 0.1, ramTags, ramAvoidTags);

	// Storage: 2TB for better/best or workstation, 1TB for good gaming
	const storageCapacity = tierName !== "good" || needs.use_case === "workstation" ? ["2tb", "4tb"] : ["1tb", "2tb"];
	const storage = selectPart<Storage>(INVENTORY.storage, tierBudget * 0.08, storageCapacity);

	// Case: prefer quiet if requested
	const caseTags = needs.quiet_build ? ["quiet"] : [];
	const caseAvoidTags = needs.no_rgb ? ["rgb"] : [];
	const pc_case = selectPart<PcCase>(INVENTORY.cases, tierBudget * 0.09, caseTags, caseAvoidTags);

	// Cooler: must handle CPU TDP; prefer quiet if requested
	const coolerTags = needs.quiet_build ? ["quiet"] : [];
	const coolerAvoidTags = needs.no_rgb ? ["rgb"] : [];
	const cooler = selectPart<Cooler>(
		INVENTORY.coolers.filter((c) => c.tdp_support >= cpu.tdp),
		tierBudget * 0.09,
		coolerTags,
		coolerAvoidTags,
	);

	if (cooler.tdp_support < cpu.tdp) {
		warnings.push(`Cooler max TDP ${cooler.tdp_support}W is below CPU TDP ${cpu.tdp}W.`);
	}

	const total =
		cpu.price + gpu.price + mb.price + ram.price + storage.price + psu.price + pc_case.price + cooler.price;

	if (total > tierBudget) {
		warnings.push(`Tier total $${total} exceeds target $${tierBudget.toFixed(0)}.`);
	}

	return {
		tier: tierName,
		cpu_id: cpu.id,
		gpu_id: gpu.id,
		motherboard_id: mb.id,
		ram_id: ram.id,
		storage_id: storage.id,
		psu_id: psu.id,
		case_id: pc_case.id,
		cooler_id: cooler.id,
		total_price: total,
		warnings,
	};
}

/** Build good / better / best BOMs for the given customer needs. */
export function buildGoodBetterBestBoms(needs: CustomerNeeds): GoodBetterBestBoms {
	return {
		good: buildTier(needs, needs.budget * 0.55, "good"),
		better: buildTier(needs, needs.budget * 0.75, "better"),
		best: buildTier(needs, needs.budget * 1.0, "best"),
	};
}
