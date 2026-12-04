/**
 * P4.3 — diff results never rename or drop an existing object id.
 */
import { describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import { ensureIdStability } from "@/lib/validateScene";
import { requestDiffScene } from "@/lib/diffFlow";
import { objectsArb, sceneArb } from "./helpers/arbitraries";
import type { SceneJson, SceneObject } from "@/types/scene";

function obj(id: string, status: SceneObject["status"] = "present"): SceneObject {
  return {
    id,
    label: id,
    zone: "center",
    status,
    bbox: [0.1, 0.1, 0.2, 0.2],
  };
}

function scene(objects: SceneObject[]): SceneJson {
  return {
    spacePreset: "desk",
    capturedAt: "2026-01-01T00:00:00.000Z",
    objects,
  };
}

describe("P4.3 ID Stability", () => {
  it("stabilization output always contains every HEAD id", () => {
    /**
     * Validates: Requirements P4.3
     */
    fc.assert(
      fc.property(sceneArb, objectsArb, (head, resultObjects) => {
        const result = scene(resultObjects);
        const stable = ensureIdStability(head, result);
        const outputIds = new Set(stable.objects.map((o) => o.id));

        for (const headObject of head.objects) {
          expect(outputIds.has(headObject.id)).toBe(true);
        }
      }),
      { numRuns: 100 }
    );
  });

  it("requestDiffScene re-adds an id the model omitted as missing", async () => {
    /**
     * Validates: Requirements P4.3
     */
    const head = scene([obj("obj_001"), obj("obj_002")]);
    const modelResult = scene([
      obj("obj_001", "moved"),
      obj("obj_003", "added"),
    ]);

    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify(modelResult), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;

    const result = await requestDiffScene({
      preset: "desk",
      frame: new Uint8Array([1, 2, 3]).buffer,
      head: { scene: head, frame: new Uint8Array([4, 5, 6]).buffer },
      fetchImpl,
    });

    const ids = result.objects.map((o) => o.id).sort();
    expect(ids).toEqual(["obj_001", "obj_002", "obj_003"]);
    expect(result.objects.find((o) => o.id === "obj_002")?.status).toBe(
      "missing"
    );
  });

  it("sends imageA, sceneA, and imageB in the diff request", async () => {
    const head = scene([obj("obj_001")]);
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify(head), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;

    await requestDiffScene({
      preset: "desk",
      frame: new Uint8Array([9]).buffer,
      head: { scene: head, frame: new Uint8Array([7]).buffer },
      fetchImpl,
    });

    const call = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0];
    expect(call[0]).toBe("/api/diff");
    const body = JSON.parse(call[1].body as string);
    expect(body.imageA).toBe("Bw==");
    expect(body.imageB).toBe("CQ==");
    expect(body.sceneA).toEqual(head);
    expect(body.spacePreset).toBe("desk");
  });

  it("sends only imageB when there is no HEAD snapshot", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify(scene([obj("obj_001")])), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;

    await requestDiffScene({
      preset: "desk",
      frame: new Uint8Array([9]).buffer,
      head: null,
      fetchImpl,
    });

    const call = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0];
    const body = JSON.parse(call[1].body as string);
    expect(body.imageA).toBeNull();
    expect(body.sceneA).toBeNull();
    expect(body.imageB).toBe("CQ==");
  });

  it("throws on an invalid diff response", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ nope: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;

    await expect(
      requestDiffScene({
        preset: "desk",
        frame: new Uint8Array([1]).buffer,
        head: null,
        fetchImpl,
      })
    ).rejects.toThrow(/INVALID SCENE/);
  });
});
