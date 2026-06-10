/**
 * CPQ domain — hardware compatibility checks.
 *
 * Pure logic. No Pi harness imports.
 * Checks socket match, PSU headroom, and cooler TDP adequacy.
 */

import type { BomRef } from "./bom-builder.ts";
import type { Cooler, Cpu, Gpu, Motherboard, Psu } from "./inventory.ts";
import { findPartById } from "./inventory.ts";

export interface CompatibilityIssue {
	type: "socket_mismatch" | "insufficient_psu" | "insufficient_cooler" | "missing_part";
	severity: "error" | "warning";
	message: string;
}

/** PSU headroom above combined CPU + GPU TDP. */
const PSU_OVERHEAD_WATTS = 150;

/**
 * Check hardware compatibility for a BOM.
 * Returns an empty array if everything is compatible.
 */
export function checkCompatibility(bom: BomRef): CompatibilityIssue[] {
	const issues: CompatibilityIssue[] = [];

	const cpu = findPartById(bom.cpu_id) as Cpu | undefined;
	const gpu = findPartById(bom.gpu_id) as Gpu | undefined;
	const mb = findPartById(bom.motherboard_id) as Motherboard | undefined;
	const psu = findPartById(bom.psu_id) as Psu | undefined;
	const cooler = findPartById(bom.cooler_id) as Cooler | undefined;

	// Verify all parts exist in inventory
	for (const [label, part] of [
		["CPU", cpu],
		["GPU", gpu],
		["Motherboard", mb],
		["PSU", psu],
		["Cooler", cooler],
	] as const) {
		if (!part) {
			issues.push({ type: "missing_part", severity: "error", message: `${label} part ID not found in inventory.` });
		}
	}

	if (!cpu || !gpu || !mb || !psu || !cooler) return issues;

	// CPU socket must match motherboard socket
	if (cpu.socket !== mb.socket) {
		issues.push({
			type: "socket_mismatch",
			severity: "error",
			message: `CPU socket ${cpu.socket} does not match motherboard socket ${mb.socket}.`,
		});
	}

	// PSU wattage must cover CPU + GPU TDP with headroom
	const requiredWatts = cpu.tdp + gpu.tdp + PSU_OVERHEAD_WATTS;
	if (psu.wattage < requiredWatts) {
		issues.push({
			type: "insufficient_psu",
			severity: "error",
			message: `PSU ${psu.wattage}W is insufficient. CPU ${cpu.tdp}W + GPU ${gpu.tdp}W + ${PSU_OVERHEAD_WATTS}W overhead = ${requiredWatts}W required.`,
		});
	}

	// Cooler must support CPU TDP
	if (cooler.tdp_support < cpu.tdp) {
		issues.push({
			type: "insufficient_cooler",
			severity: "warning",
			message: `Cooler rated for ${cooler.tdp_support}W but CPU TDP is ${cpu.tdp}W. May throttle under sustained load.`,
		});
	}

	return issues;
}
