import type { SpacePreset } from "@/types/scene";
import type { PresetConfig } from "@/types/repo";

export const PRESETS = {
  desk: {
    label: "Desk",
    defaultBranch: "main",
    vlmInstruction: "Identify all objects on a personal desk workspace. Focus on electronics, stationery, and personal items. Use zones: top-left, top-right, center, bottom-left, bottom-right.",
  },
  airbnb: {
    label: "Airbnb",
    defaultBranch: "guest-ready",
    vlmInstruction: "Identify all furnishings and amenities in a short-term rental unit. Focus on furniture placement, linens, toiletries, and guest supplies. Use zones: bedroom, bathroom, kitchen, living-room, entryway.",
  },
  workshop: {
    label: "Workshop",
    defaultBranch: "shift-start",
    vlmInstruction: "Identify all tools, equipment, and materials in a workshop or makerspace. Focus on hand tools, power tools, raw materials, and safety equipment. Use zones: workbench, storage, floor, wall-mount.",
  },
  retail: {
    label: "Retail",
    defaultBranch: "planogram-v1",
    vlmInstruction: "Identify all products and fixtures in a retail space according to planogram standards. Focus on shelf placement, facing counts, signage, and stock levels. Use zones: shelf-1 through shelf-5, endcap, floor-display.",
  },
} as const satisfies Record<SpacePreset, PresetConfig>;

export const PRESET_KEYS = Object.keys(PRESETS) as SpacePreset[];
