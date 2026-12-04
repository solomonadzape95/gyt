/**
 * P1.3 — meta.json serialization is deterministic.
 */
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { parseMeta, serializeMeta } from "@/lib/meta";
import type { RepoMetaFile } from "@/types/repo";

const presetArb = fc.constantFrom(
  "desk" as const,
  "airbnb" as const,
  "workshop" as const,
  "retail" as const
);

const metaArb: fc.Arbitrary<RepoMetaFile> = fc.record({
  createdAt: fc
    .integer({ min: 1577836800000, max: 1893456000000 })
    .map((ms) => new Date(ms).toISOString()),
  displayName: fc.stringMatching(/^[A-Za-z0-9 _-]{0,40}$/),
  spacePreset: presetArb,
  vlmInstruction: fc.stringMatching(/^[A-Za-z0-9 .,:;-]{1,120}$/),
});

describe("P1.3 Meta Determinism", () => {
  it("round-trips deterministically", () => {
    /**
     * Validates: Requirements P1.3
     */
    fc.assert(
      fc.property(metaArb, (meta) => {
        const once = serializeMeta(meta);
        const twice = serializeMeta(parseMeta(once));
        expect(twice).toBe(once);
      }),
      { numRuns: 100 }
    );
  });

  it("sorts top-level keys alphabetically with 2-space indentation", () => {
    const raw = serializeMeta({
      createdAt: "2026-01-01T00:00:00.000Z",
      displayName: "Studio",
      spacePreset: "desk",
      vlmInstruction: "detect objects",
    });

    const keys = Object.keys(JSON.parse(raw));
    expect(keys).toEqual([
      "createdAt",
      "displayName",
      "spacePreset",
      "vlmInstruction",
    ]);
    expect(raw).toBe(JSON.stringify(JSON.parse(raw), null, 2));
  });
});
