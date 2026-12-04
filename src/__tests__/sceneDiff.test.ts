import { describe, expect, it } from "vitest";
import { diffLines, sceneUnifiedDiff } from "@/lib/sceneDiff";
import { serializeScene } from "@/lib/scene";
import type { SceneJson } from "@/types/scene";

const SCENE: SceneJson = {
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
};

describe("sceneUnifiedDiff", () => {
  it("returns only context for identical scenes", () => {
    const lines = sceneUnifiedDiff(SCENE, SCENE);
    expect(lines.every((line) => line.kind === "context")).toBe(true);
    expect(lines).toHaveLength(serializeScene(SCENE).split("\n").length);
  });

  it("marks changed lines as remove/add", () => {
    const next: SceneJson = {
      ...SCENE,
      capturedAt: "2026-01-02T00:00:00.000Z",
      objects: [{ ...SCENE.objects[0], status: "moved", bbox: [0.2, 0.2, 0.3, 0.4] }],
    };
    const lines = sceneUnifiedDiff(SCENE, next);
    expect(lines.some((line) => line.kind === "remove")).toBe(true);
    expect(lines.some((line) => line.kind === "add")).toBe(true);
    expect(
      lines.some((line) => line.kind === "add" && line.text.includes("0.2"))
    ).toBe(true);
  });
});

describe("diffLines", () => {
  it("keeps common prefixes and suffixes as context", () => {
    const lines = diffLines(["a", "b", "c"], ["a", "x", "c"]);
    expect(lines).toEqual([
      { kind: "context", text: "a" },
      { kind: "remove", text: "b" },
      { kind: "add", text: "x" },
      { kind: "context", text: "c" },
    ]);
  });
});
