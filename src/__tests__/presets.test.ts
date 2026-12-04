/**
 * Unit tests for preset configuration.
 *
 * Validates: Requirements P1.1 (Preset Exhaustiveness) and P1.2 (Branch-Preset Bijection)
 */
import { describe, it, expect } from "vitest";
import { PRESETS } from "@/lib/presets";

describe("P1.1 Preset Exhaustiveness", () => {
  it('Object.keys(PRESETS) contains exactly ["desk", "airbnb", "workshop", "retail"]', () => {
    const keys = Object.keys(PRESETS).sort();
    expect(keys).toEqual(["airbnb", "desk", "retail", "workshop"]);
    expect(keys).toHaveLength(4);
  });
});

describe("P1.2 Branch-Preset Bijection", () => {
  it("all four defaultBranch values are distinct", () => {
    const branches = Object.values(PRESETS).map((p) => p.defaultBranch);
    const unique = new Set(branches);
    expect(unique.size).toBe(branches.length);
  });

  it("each preset maps to its exact defaultBranch", () => {
    expect(PRESETS.desk.defaultBranch).toBe("main");
    expect(PRESETS.airbnb.defaultBranch).toBe("guest-ready");
    expect(PRESETS.workshop.defaultBranch).toBe("shift-start");
    expect(PRESETS.retail.defaultBranch).toBe("planogram-v1");
  });
});
