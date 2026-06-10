/**
 * CPQ domain — fake PC parts catalog.
 *
 * Pure data. No Pi harness imports.
 * These are fictional parts for demonstration purposes only.
 */

export type PartCategory = "cpu" | "gpu" | "motherboard" | "ram" | "storage" | "psu" | "case" | "cooler";
export type CpuBrand = "intel" | "amd";
export type GpuBrand = "nvidia" | "amd";
export type CpuSocket = "AM5" | "LGA1700";
export type FormFactor = "ATX" | "mATX" | "ITX";

export interface BasePart {
	id: string;
	name: string;
	category: PartCategory;
	price: number;
	in_stock: boolean;
	tags: string[];
}

export interface Cpu extends BasePart {
	category: "cpu";
	brand: CpuBrand;
	socket: CpuSocket;
	cores: number;
	tdp: number;
}

export interface Gpu extends BasePart {
	category: "gpu";
	brand: GpuBrand;
	vram_gb: number;
	tdp: number;
	has_rgb: boolean;
}

export interface Motherboard extends BasePart {
	category: "motherboard";
	socket: CpuSocket;
	form_factor: FormFactor;
}

export interface Ram extends BasePart {
	category: "ram";
	capacity_gb: number;
	speed_mhz: number;
	has_rgb: boolean;
}

export interface Storage extends BasePart {
	category: "storage";
	capacity_gb: number;
	storage_type: "nvme" | "ssd" | "hdd";
}

export interface Psu extends BasePart {
	category: "psu";
	wattage: number;
	modular: boolean;
}

export interface PcCase extends BasePart {
	category: "case";
	form_factor: FormFactor;
	has_rgb: boolean;
	quiet: boolean;
}

export interface Cooler extends BasePart {
	category: "cooler";
	tdp_support: number;
	has_rgb: boolean;
	quiet: boolean;
	cooler_type: "air" | "aio_240" | "aio_360";
}

export type Part = Cpu | Gpu | Motherboard | Ram | Storage | Psu | PcCase | Cooler;

export interface Inventory {
	cpus: Cpu[];
	gpus: Gpu[];
	motherboards: Motherboard[];
	ram: Ram[];
	storage: Storage[];
	psus: Psu[];
	cases: PcCase[];
	coolers: Cooler[];
}

export const INVENTORY: Inventory = {
	cpus: [
		{
			id: "cpu-r5-7600",
			name: "Ryzen 5 7600",
			brand: "amd",
			category: "cpu",
			socket: "AM5",
			cores: 6,
			tdp: 65,
			price: 229,
			in_stock: true,
			tags: ["gaming", "budget", "amd"],
		},
		{
			id: "cpu-r7-7700x",
			name: "Ryzen 7 7700X",
			brand: "amd",
			category: "cpu",
			socket: "AM5",
			cores: 8,
			tdp: 105,
			price: 299,
			in_stock: true,
			tags: ["gaming", "mid", "amd", "workstation"],
		},
		{
			id: "cpu-r9-7900x",
			name: "Ryzen 9 7900X",
			brand: "amd",
			category: "cpu",
			socket: "AM5",
			cores: 12,
			tdp: 170,
			price: 399,
			in_stock: true,
			tags: ["workstation", "ai", "high-end", "amd"],
		},
		{
			id: "cpu-i5-14600k",
			name: "Core i5-14600K",
			brand: "intel",
			category: "cpu",
			socket: "LGA1700",
			cores: 14,
			tdp: 125,
			price: 249,
			in_stock: true,
			tags: ["gaming", "budget", "intel"],
		},
		{
			id: "cpu-i7-14700k",
			name: "Core i7-14700K",
			brand: "intel",
			category: "cpu",
			socket: "LGA1700",
			cores: 20,
			tdp: 125,
			price: 349,
			in_stock: true,
			tags: ["gaming", "mid", "intel", "workstation"],
		},
		{
			id: "cpu-i9-14900k",
			name: "Core i9-14900K",
			brand: "intel",
			category: "cpu",
			socket: "LGA1700",
			cores: 24,
			tdp: 253,
			price: 549,
			in_stock: true,
			tags: ["workstation", "ai", "high-end", "intel"],
		},
	],

	gpus: [
		{
			id: "gpu-rx-7600",
			name: "Radeon RX 7600",
			brand: "amd",
			category: "gpu",
			vram_gb: 8,
			tdp: 165,
			price: 269,
			has_rgb: false,
			in_stock: true,
			tags: ["1080p", "budget", "amd"],
		},
		{
			id: "gpu-rx-7700xt",
			name: "Radeon RX 7700 XT",
			brand: "amd",
			category: "gpu",
			vram_gb: 12,
			tdp: 245,
			price: 349,
			has_rgb: false,
			in_stock: true,
			tags: ["1080p", "1440p", "mid", "amd"],
		},
		{
			id: "gpu-rtx-4060",
			name: "GeForce RTX 4060",
			brand: "nvidia",
			category: "gpu",
			vram_gb: 8,
			tdp: 115,
			price: 299,
			has_rgb: true,
			in_stock: true,
			tags: ["1080p", "budget", "nvidia", "dlss", "ray-tracing"],
		},
		{
			id: "gpu-rtx-4070",
			name: "GeForce RTX 4070",
			brand: "nvidia",
			category: "gpu",
			vram_gb: 12,
			tdp: 200,
			price: 549,
			has_rgb: true,
			in_stock: true,
			tags: ["1440p", "mid", "nvidia", "dlss", "ray-tracing"],
		},
		{
			id: "gpu-rtx-4070-ti",
			name: "GeForce RTX 4070 Ti",
			brand: "nvidia",
			category: "gpu",
			vram_gb: 12,
			tdp: 285,
			price: 749,
			has_rgb: true,
			in_stock: true,
			tags: ["1440p", "4k", "high-end", "nvidia", "dlss", "ray-tracing", "ai"],
		},
		{
			id: "gpu-rtx-4080",
			name: "GeForce RTX 4080",
			brand: "nvidia",
			category: "gpu",
			vram_gb: 16,
			tdp: 320,
			price: 999,
			has_rgb: true,
			in_stock: true,
			tags: ["4k", "high-end", "nvidia", "dlss", "ray-tracing", "ai"],
		},
		{
			id: "gpu-rtx-4090",
			name: "GeForce RTX 4090",
			brand: "nvidia",
			category: "gpu",
			vram_gb: 24,
			tdp: 450,
			price: 1599,
			has_rgb: true,
			in_stock: true,
			tags: ["4k", "flagship", "nvidia", "dlss", "ray-tracing", "ai", "workstation"],
		},
		{
			id: "gpu-rx-7900-xtx",
			name: "Radeon RX 7900 XTX",
			brand: "amd",
			category: "gpu",
			vram_gb: 24,
			tdp: 355,
			price: 899,
			has_rgb: false,
			in_stock: true,
			tags: ["4k", "high-end", "amd", "workstation"],
		},
	],

	motherboards: [
		{
			id: "mb-b650-atx",
			name: "B650 ATX Motherboard",
			category: "motherboard",
			socket: "AM5",
			form_factor: "ATX",
			price: 179,
			in_stock: true,
			tags: ["am5", "budget", "atx"],
		},
		{
			id: "mb-x670e-atx",
			name: "X670E ATX Motherboard",
			category: "motherboard",
			socket: "AM5",
			form_factor: "ATX",
			price: 299,
			in_stock: true,
			tags: ["am5", "high-end", "atx"],
		},
		{
			id: "mb-b760-atx",
			name: "B760 ATX Motherboard",
			category: "motherboard",
			socket: "LGA1700",
			form_factor: "ATX",
			price: 149,
			in_stock: true,
			tags: ["lga1700", "budget", "atx"],
		},
		{
			id: "mb-z790-atx",
			name: "Z790 ATX Motherboard",
			category: "motherboard",
			socket: "LGA1700",
			form_factor: "ATX",
			price: 249,
			in_stock: true,
			tags: ["lga1700", "high-end", "atx"],
		},
	],

	ram: [
		{
			id: "ram-32gb-ddr5",
			name: "32GB DDR5-6000",
			category: "ram",
			capacity_gb: 32,
			speed_mhz: 6000,
			price: 89,
			has_rgb: false,
			in_stock: true,
			tags: ["ddr5", "32gb"],
		},
		{
			id: "ram-32gb-ddr5-rgb",
			name: "32GB DDR5-6000 RGB",
			category: "ram",
			capacity_gb: 32,
			speed_mhz: 6000,
			price: 99,
			has_rgb: true,
			in_stock: true,
			tags: ["ddr5", "32gb", "rgb"],
		},
		{
			id: "ram-64gb-ddr5",
			name: "64GB DDR5-6000",
			category: "ram",
			capacity_gb: 64,
			speed_mhz: 6000,
			price: 159,
			has_rgb: false,
			in_stock: true,
			tags: ["ddr5", "64gb", "workstation", "ai"],
		},
	],

	storage: [
		{
			id: "nvme-1tb",
			name: "1TB NVMe Gen4 SSD",
			category: "storage",
			capacity_gb: 1000,
			storage_type: "nvme",
			price: 79,
			in_stock: true,
			tags: ["nvme", "1tb"],
		},
		{
			id: "nvme-2tb",
			name: "2TB NVMe Gen4 SSD",
			category: "storage",
			capacity_gb: 2000,
			storage_type: "nvme",
			price: 129,
			in_stock: true,
			tags: ["nvme", "2tb"],
		},
		{
			id: "nvme-4tb",
			name: "4TB NVMe Gen4 SSD",
			category: "storage",
			capacity_gb: 4000,
			storage_type: "nvme",
			price: 229,
			in_stock: true,
			tags: ["nvme", "4tb", "workstation"],
		},
	],

	psus: [
		{
			id: "psu-650w",
			name: "650W 80+ Gold Modular",
			category: "psu",
			wattage: 650,
			modular: true,
			price: 89,
			in_stock: true,
			tags: ["650w", "gold"],
		},
		{
			id: "psu-750w",
			name: "750W 80+ Gold Modular",
			category: "psu",
			wattage: 750,
			modular: true,
			price: 99,
			in_stock: true,
			tags: ["750w", "gold"],
		},
		{
			id: "psu-850w",
			name: "850W 80+ Platinum Modular",
			category: "psu",
			wattage: 850,
			modular: true,
			price: 129,
			in_stock: true,
			tags: ["850w", "platinum"],
		},
		{
			id: "psu-1000w",
			name: "1000W 80+ Platinum Modular",
			category: "psu",
			wattage: 1000,
			modular: true,
			price: 169,
			in_stock: true,
			tags: ["1000w", "platinum"],
		},
	],

	cases: [
		{
			id: "case-fractal-meshify",
			name: "Fractal Meshify C",
			category: "case",
			form_factor: "ATX",
			has_rgb: false,
			quiet: true,
			price: 99,
			in_stock: true,
			tags: ["atx", "quiet"],
		},
		{
			id: "case-nzxt-h510",
			name: "NZXT H510 Flow",
			category: "case",
			form_factor: "ATX",
			has_rgb: true,
			quiet: false,
			price: 79,
			in_stock: true,
			tags: ["atx", "rgb"],
		},
		{
			id: "case-bequiet-802",
			name: "be quiet! Silent Base 802",
			category: "case",
			form_factor: "ATX",
			has_rgb: false,
			quiet: true,
			price: 139,
			in_stock: true,
			tags: ["atx", "quiet", "premium"],
		},
	],

	coolers: [
		{
			id: "cooler-noctua-d15",
			name: "Noctua NH-D15",
			category: "cooler",
			tdp_support: 250,
			has_rgb: false,
			quiet: true,
			cooler_type: "air",
			price: 99,
			in_stock: true,
			tags: ["air", "quiet", "premium"],
		},
		{
			id: "cooler-darkrock-pro4",
			name: "be quiet! Dark Rock Pro 4",
			category: "cooler",
			tdp_support: 250,
			has_rgb: false,
			quiet: true,
			cooler_type: "air",
			price: 89,
			in_stock: true,
			tags: ["air", "quiet"],
		},
		{
			id: "cooler-aio-240",
			name: "240mm AIO Liquid Cooler",
			category: "cooler",
			tdp_support: 220,
			has_rgb: true,
			quiet: false,
			cooler_type: "aio_240",
			price: 89,
			in_stock: true,
			tags: ["aio", "240mm", "rgb"],
		},
		{
			id: "cooler-aio-360",
			name: "360mm AIO Liquid Cooler",
			category: "cooler",
			tdp_support: 350,
			has_rgb: true,
			quiet: false,
			cooler_type: "aio_360",
			price: 139,
			in_stock: true,
			tags: ["aio", "360mm", "rgb", "high-tdp"],
		},
	],
};

export function getAllParts(): Part[] {
	return [
		...INVENTORY.cpus,
		...INVENTORY.gpus,
		...INVENTORY.motherboards,
		...INVENTORY.ram,
		...INVENTORY.storage,
		...INVENTORY.psus,
		...INVENTORY.cases,
		...INVENTORY.coolers,
	];
}

export function findPartById(id: string): Part | undefined {
	return getAllParts().find((p) => p.id === id);
}
