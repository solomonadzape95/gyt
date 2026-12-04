import * as fc from "fast-check";
import type { SceneJson, SceneObject } from "@/types/scene";

export const presetArb = fc.constantFrom(
  "desk" as const,
  "airbnb" as const,
  "workshop" as const,
  "retail" as const
);

export const statusArb = fc.constantFrom(
  "present" as const,
  "moved" as const,
  "added" as const,
  "missing" as const
);

export const bboxArb = fc.tuple(
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true })
) as fc.Arbitrary<[number, number, number, number]>;

export const objectArb: fc.Arbitrary<SceneObject> = fc.record({
  id: fc
    .integer({ min: 1, max: 999 })
    .map((n) => `obj_${String(n).padStart(3, "0")}`),
  label: fc.stringMatching(/^[a-z][a-z0-9 _-]{0,24}$/),
  zone: fc.stringMatching(/^[a-z][a-z-]{0,16}$/),
  status: statusArb,
  bbox: bboxArb,
});

export const objectsArb: fc.Arbitrary<SceneObject[]> = fc.uniqueArray(
  objectArb,
  { minLength: 0, maxLength: 8, selector: (object) => object.id }
);

export const sceneArb: fc.Arbitrary<SceneJson> = fc.record({
  spacePreset: presetArb,
  capturedAt: fc
    .integer({ min: 1577836800000, max: 1893456000000 })
    .map((epoch) => new Date(epoch).toISOString()),
  objects: objectsArb,
});
