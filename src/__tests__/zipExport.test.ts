/**
 * P5.3 — exported repo zip contains a valid .git directory.
 */
import { beforeEach, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { installMemoryFS, nextRepoId } from "./helpers/memoryFS";
import { commitSnapshot, initRepo } from "@/lib/git";
import { buildRepoZip, zipFileName } from "@/lib/zipExport";
import type { SceneJson } from "@/types/scene";

beforeEach(() => {
  installMemoryFS();
});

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

const OBJECT_PATH = /^\.git\/objects\/[0-9a-f]{2}\/[0-9a-f]{38}$/;

describe("P5.3 Export Integrity", () => {
  it("contains .git/HEAD, refs, and at least one git object", async () => {
    /**
     * Validates: Requirements P5.3
     */
    const repoId = nextRepoId("zip");
    const sha = await initAndSnapshot(repoId);

    const blob = await buildRepoZip(repoId);
    expect(blob.size).toBeGreaterThan(0);

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());

    const head = zip.file(".git/HEAD");
    expect(head).not.toBeNull();
    const headText = await head!.async("text");
    expect(headText.trim()).toBe("ref: refs/heads/main");

    expect(zip.file(`.git/refs/heads/main`)).not.toBeNull();
    expect(zip.file(`.git/objects/${sha.slice(0, 2)}/${sha.slice(2)}`)).not.toBeNull();

    const objectPaths = Object.keys(zip.files).filter((path) =>
      OBJECT_PATH.test(path)
    );
    expect(objectPaths.length).toBeGreaterThan(0);

    expect(zip.file(".git/config")).not.toBeNull();
  });

  it("preserves the object store without bundling the working tree", async () => {
    const repoId = nextRepoId("zip-tree");
    await initAndSnapshot(repoId);
    const zip = await JSZip.loadAsync(await (await buildRepoZip(repoId)).arrayBuffer());

    expect(zip.file(".git/HEAD")).not.toBeNull();
    expect(zip.file("scene.json")).toBeNull();
    expect(zip.file("frame.webp")).toBeNull();
  });

  it("sanitizes the download filename", () => {
    expect(zipFileName("Airbnb Unit 4B", "abcdef1234567890")).toBe(
      "Airbnb-Unit-4B-abcdef1.zip"
    );
    expect(zipFileName("  ", "zzzzzzz")).toBe("space-0000000.zip");
  });
});

async function initAndSnapshot(repoId: string): Promise<string> {
  await initRepo(repoId, "desk", "Zip Test");
  return commitSnapshot(
    repoId,
    SCENE,
    new Uint8Array([0x52, 0x49, 0x46, 0x46, 1]).buffer
  );
}
