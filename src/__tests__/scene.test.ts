/**
 * Property-based tests for scene serialization.
 *
 * Validates: Requirements P3.1 (Scene Determinism) and P3.2 (BBox Bounds)
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { serializeScene, parseScene } from "@/lib/scene";
import type { SceneJson, SceneObject } from "@/types/scene";

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const spacePresetArb = fc.constantFrom(
  "desk" as const,
  "airbnb" as const,
  "workshop" as const,
  "retail" as const,
);

const objectStatusArb = fc.constantFrom(
  "present" as const,
  "moved" as const,
  "added" as const,
  "missing" as const,
);

/** Four floats each in [0, 1], all independent. */
const bboxArb = fc.tuple(
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true }),
) as fc.Arbitrary<[number, number, number, number]>;

const sceneObjectArb = fc.record({
  id: fc.stringMatching(/^obj_[0-9]{3}$/).filter((s) => s.length > 0),
  label: fc.string({ minLength: 1, maxLength: 40 }),
  zone: fc.string({ minLength: 1, maxLength: 20 }),
  status: objectStatusArb,
  bbox: bboxArb,
});

const sceneJsonArb: fc.Arbitrary<SceneJson> = fc.record({
  spacePreset: spacePresetArb,
  capturedAt: fc.constant("2024-01-01T00:00:00.000Z"),
  objects: fc.array(sceneObjectArb, { minLength: 0, maxLength: 10 }),
});

// ---------------------------------------------------------------------------
// P3.1 — Scene Determinism
// ---------------------------------------------------------------------------

describe("P3.1 Scene Determinism", () => {
  it(
    "round-trip: serializeScene(parseScene(serializeScene(x))) === serializeScene(x)",
    () => {
      /**
       * Validates: Requirements P3.1
       */
      fc.assert(
        fc.property(sceneJsonArb, (scene) => {
          const once = serializeScene(scene);
          const twice = serializeScene(parseScene(once));
          expect(twice).toBe(once);
        }),
        { numRuns: 200 },
      );
    },
  );

  it(
    "two independent serializations of the same input are byte-identical",
    () => {
      /**
       * Validates: Requirements P3.1
       */
      fc.assert(
        fc.property(sceneJsonArb, (scene) => {
          const a = serializeScene(scene);
          const b = serializeScene(scene);
          expect(a).toBe(b);
        }),
        { numRuns: 200 },
      );
    },
  );

  it("orders ids by code unit, independent of input order", () => {
    /**
     * Validates: Requirements P3.1
     * Locale collation can treat "a-b" and "ab" as equal or reverse them;
     * byte-order sorting must not depend on the input array order.
     */
    const makeObject = (id: string): SceneObject => ({
      id,
      label: id,
      zone: "center",
      status: "present",
      bbox: [0, 0, 0.5, 0.5],
    });

    const base: SceneJson = {
      spacePreset: "desk",
      capturedAt: "2026-01-01T00:00:00.000Z",
      objects: [makeObject("ab"), makeObject("a-b")],
    };
    const reversed: SceneJson = {
      ...base,
      objects: [...base.objects].reverse(),
    };

    expect(
      parseScene(serializeScene(base)).objects.map((o) => o.id),
    ).toEqual(["a-b", "ab"]);
    expect(serializeScene(reversed)).toBe(serializeScene(base));
  });
});

// ---------------------------------------------------------------------------
// P3.2 — BBox Bounds
// ---------------------------------------------------------------------------

describe("P3.2 BBox Bounds", () => {
  it(
    "all bbox values in the parsed output satisfy 0 <= v <= 1 when inputs are in [0,1]",
    () => {
      /**
       * Validates: Requirements P3.2
       */
      fc.assert(
        fc.property(sceneJsonArb, (scene) => {
          const parsed = parseScene(serializeScene(scene));
          for (const obj of parsed.objects) {
            for (const v of obj.bbox) {
              expect(v).toBeGreaterThanOrEqual(0);
              expect(v).toBeLessThanOrEqual(1);
            }
          }
        }),
        { numRuns: 200 },
      );
    },
  );

  it(
    "bbox values are rounded to exactly 4 decimal places after serialization",
    () => {
      /**
       * Validates: Requirements P3.2
       */
      fc.assert(
        fc.property(sceneJsonArb, (scene) => {
          const parsed = parseScene(serializeScene(scene));
          for (const obj of parsed.objects) {
            for (const v of obj.bbox) {
              // A value rounded to 4 decimal places satisfies:
              // Math.round(v * 10000) / 10000 === v
              const rounded = Math.round(v * 10000) / 10000;
              expect(v).toBe(rounded);
            }
          }
        }),
        { numRuns: 200 },
      );
    },
  );
});
