/**
 * Unit tests for the request/response validators shared by the VLM routes.
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  ensureIdStability,
  parseSceneJsonResponse,
  validateCommitRequest,
  validateDiffRequest,
  validateSceneJson,
} from "@/lib/validateScene";
import { PRESETS } from "@/lib/presets";
import type { SceneJson, SceneObject } from "@/types/scene";

const PRESET_ARB = fc.constantFrom(
  "desk" as const,
  "airbnb" as const,
  "workshop" as const,
  "retail" as const
);

const STATUS_ARB = fc.constantFrom(
  "present" as const,
  "moved" as const,
  "added" as const,
  "missing" as const
);

const bboxArb = fc.tuple(
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true }),
  fc.float({ min: 0, max: 1, noNaN: true })
) as fc.Arbitrary<[number, number, number, number]>;

const objectArb: fc.Arbitrary<SceneObject> = fc.record({
  id: fc.uniqueArray(fc.integer({ min: 1, max: 999 }), {
    minLength: 1,
    maxLength: 1,
  }).map(([n]) => `obj_${String(n).padStart(3, "0")}`),
  label: fc.stringMatching(/^[a-z][a-z0-9 _-]{0,30}$/),
  zone: fc.stringMatching(/^[a-z][a-z-]{0,20}$/),
  status: STATUS_ARB,
  bbox: bboxArb,
});

const sceneArb: fc.Arbitrary<SceneJson> = fc.record({
  spacePreset: PRESET_ARB,
  capturedAt: fc
    .integer({ min: 1577836800000, max: 1893456000000 })
    .map((ms) => new Date(ms).toISOString()),
  objects: fc.uniqueArray(objectArb, {
    minLength: 0,
    maxLength: 8,
    selector: (o) => o.id,
  }),
});

function scene(partial: Partial<SceneJson> = {}): SceneJson {
  return {
    spacePreset: "desk",
    capturedAt: "2026-01-01T00:00:00.000Z",
    objects: [
      {
        id: "obj_001",
        label: "laptop",
        zone: "center",
        status: "present",
        bbox: [0.1, 0.2, 0.3, 0.4],
      },
    ],
    ...partial,
  };
}

describe("validateSceneJson", () => {
  it("accepts every arbitrary valid SceneJson", () => {
    fc.assert(
      fc.property(sceneArb, (value) => {
        const result = validateSceneJson(value);
        expect(result.ok).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it("strips unknown keys and returns the canonical object shape", () => {
    const result = validateSceneJson({
      ...scene(),
      extra: "ignored",
      objects: [{ ...scene().objects[0], extra: 1 }],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).not.toHaveProperty("extra");
      expect(result.value.objects[0]).not.toHaveProperty("extra");
    }
  });

  it.each([
    ["non-object", null, "scene must be a JSON object"],
    ["array", [], "scene must be a JSON object"],
    ["bad preset", scene({ spacePreset: "garage" as never }), "spacePreset"],
    ["bad capturedAt", scene({ capturedAt: "not-a-date" }), "capturedAt"],
    ["objects not array", scene({ objects: {} as never }), "objects must be an array"],
  ])("rejects %s", (_name, value, errorPart) => {
    const result = validateSceneJson(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(errorPart);
  });

  it("rejects invalid object fields", () => {
    const base = scene().objects[0];
    const cases: Array<[unknown, string]> = [
      [{ ...base, id: "" }, "id"],
      [{ ...base, label: "" }, "label"],
      [{ ...base, zone: "" }, "zone"],
      [{ ...base, status: "gone" }, "status"],
      [{ ...base, bbox: [0, 0, 1] }, "bbox"],
      [{ ...base, bbox: [0, 0, 1, 1.2] }, "bbox"],
      [{ ...base, bbox: [0, 0, Number.NaN, 1] }, "bbox"],
      [{ ...base, bbox: [0, 0, Number.POSITIVE_INFINITY, 1] }, "bbox"],
    ];

    for (const [obj, errorPart] of cases) {
      const result = validateSceneJson(scene({ objects: [obj as SceneObject] }));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain(errorPart);
    }
  });

  it("rejects duplicate object ids", () => {
    const o = scene().objects[0];
    const result = validateSceneJson(scene({ objects: [o, { ...o }] }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("duplicate object id");
  });
});

describe("parseSceneJsonResponse", () => {
  it("parses raw JSON", () => {
    const result = parseSceneJsonResponse(JSON.stringify(scene()));
    expect(result.ok).toBe(true);
  });

  it("parses JSON wrapped in a markdown fence", () => {
    const raw = "```json\n" + JSON.stringify(scene(), null, 2) + "\n```";
    const result = parseSceneJsonResponse(raw);
    expect(result.ok).toBe(true);
  });

  it("rejects prose and invalid JSON", () => {
    expect(parseSceneJsonResponse("Here you go! {").ok).toBe(false);
    expect(parseSceneJsonResponse("{}").ok).toBe(false);
  });
});

describe("validateCommitRequest", () => {
  it("accepts a valid request", () => {
    const result = validateCommitRequest({
      image: "UklGRg==",
      spacePreset: "desk",
      vlmInstruction: PRESETS.desk.vlmInstruction,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        image: "UklGRg==",
        spacePreset: "desk",
        vlmInstruction: PRESETS.desk.vlmInstruction,
      },
    });
  });

  it("strips data URL prefixes", () => {
    const result = validateCommitRequest({
      image: "data:image/webp;base64,UklGRg==",
      spacePreset: "desk",
      vlmInstruction: PRESETS.desk.vlmInstruction,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.image).toBe("UklGRg==");
  });

  it.each([
    [null],
    [{}],
    [{ image: "", spacePreset: "desk", vlmInstruction: "x" }],
    [{ image: "x", spacePreset: "garage", vlmInstruction: "x" }],
    [{ image: "x", spacePreset: "desk", vlmInstruction: "" }],
  ])("rejects invalid body %#", (body) => {
    expect(validateCommitRequest(body).ok).toBe(false);
  });

  it("rejects an instruction that does not match the preset", () => {
    const result = validateCommitRequest({
      image: "UklGRg==",
      spacePreset: "desk",
      vlmInstruction: PRESETS.airbnb.vlmInstruction,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("does not match");
  });
});

describe("validateDiffRequest", () => {
  const base = {
    imageB: "UklGRg==",
    spacePreset: "airbnb",
    vlmInstruction: PRESETS.airbnb.vlmInstruction,
  };

  it("accepts a no-HEAD request with null imageA and sceneA", () => {
    const result = validateDiffRequest({ ...base, imageA: null, sceneA: null });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.imageA).toBeNull();
      expect(result.value.sceneA).toBeNull();
    }
  });

  it("accepts a full request and validates sceneA", () => {
    const result = validateDiffRequest({
      ...base,
      imageA: "UklGRg==",
      sceneA: scene({ spacePreset: "airbnb" }),
    });
    expect(result.ok).toBe(true);
  });

  it("rejects mismatched imageA/sceneA pairs", () => {
    expect(
      validateDiffRequest({ ...base, imageA: "x", sceneA: null }).ok
    ).toBe(false);
    expect(
      validateDiffRequest({ ...base, imageA: null, sceneA: scene() }).ok
    ).toBe(false);
  });

  it("rejects an invalid sceneA", () => {
    const result = validateDiffRequest({
      ...base,
      imageA: "UklGRg==",
      sceneA: scene({ objects: [{ ...scene().objects[0], bbox: [2, 0, 1, 1] }] }),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("sceneA");
  });

  it("rejects non-WebP and oversized images", () => {
    expect(
      validateDiffRequest({
        ...base,
        imageB: "AAAA",
        imageA: null,
        sceneA: null,
      }).ok
    ).toBe(false);

    const oversized = `UklGR${"A".repeat(8_000_000)}`;
    expect(
      validateCommitRequest({
        image: oversized,
        spacePreset: "desk",
        vlmInstruction: "x",
      }).ok
    ).toBe(false);
  });

  it("rejects oversized vlm instructions", () => {
    expect(
      validateCommitRequest({
        image: "UklGRg==",
        spacePreset: "desk",
        vlmInstruction: "x".repeat(4_001),
      }).ok
    ).toBe(false);
  });
});

describe("ensureIdStability (P4.3)", () => {
  it("re-adds every omitted HEAD id as missing", () => {
    const head = scene({
      objects: [
        { ...scene().objects[0], id: "obj_001" },
        { ...scene().objects[0], id: "obj_002" },
        { ...scene().objects[0], id: "obj_003" },
      ],
    });
    const result = scene({
      objects: [
        { ...scene().objects[0], id: "obj_001", status: "moved" },
        { ...scene().objects[0], id: "obj_004", status: "added" },
      ],
    });

    const stable = ensureIdStability(head, result);
    const ids = stable.objects.map((o) => o.id).sort();
    expect(ids).toEqual(["obj_001", "obj_002", "obj_003", "obj_004"]);
    expect(stable.objects.find((o) => o.id === "obj_002")?.status).toBe(
      "missing"
    );
    expect(stable.objects.find((o) => o.id === "obj_003")?.status).toBe(
      "missing"
    );
  });

  it("never adds duplicate ids when HEAD ids are already present", () => {
    const head = scene();
    const result = scene();
    const stable = ensureIdStability(head, result);
    expect(stable.objects).toHaveLength(1);
  });

  it("is a no-op for an empty HEAD", () => {
    const result = scene();
    expect(ensureIdStability(null, result)).toBe(result);
  });

  it("for any head/result pair, output ids are a superset of head ids", () => {
    /**
     * Validates: Requirements P4.3
     */
    fc.assert(
      fc.property(sceneArb, sceneArb, (head, result) => {
        const stable = ensureIdStability(head, result);
        const outputIds = new Set(stable.objects.map((o) => o.id));
        for (const headObject of head.objects) {
          expect(outputIds.has(headObject.id)).toBe(true);
        }
      }),
      { numRuns: 100 }
    );
  });
});
