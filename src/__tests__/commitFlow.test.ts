/**
 * P3.4 — a failed /api/commit call never creates a git commit, and a failed
 * git commit restores the working tree to its pre-capture state.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import git from "isomorphic-git";
import { installMemoryFS, nextRepoId } from "./helpers/memoryFS";
import {
  commitSnapshot,
  initRepo,
  listCommits,
  readHead,
} from "@/lib/git";
import { getFS, getRepoPath } from "@/lib/fs";
import { commitFrame } from "@/lib/commitFlow";
import { serializeScene } from "@/lib/scene";
import type { SceneJson } from "@/types/scene";

beforeEach(() => {
  installMemoryFS();
});

const FRAME = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3]).buffer;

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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function fetchReturning(response: Response): typeof fetch {
  return vi.fn(async () => response) as unknown as typeof fetch;
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await getFS().promises.stat(path);
    return true;
  } catch {
    return false;
  }
}

describe("P3.4 No Partial Commit", () => {
  it("leaves the repo untouched when /api/commit returns an error", async () => {
    /**
     * Validates: Requirements P3.4
     */
    const repoId = nextRepoId("no-partial");
    await initRepo(repoId, "desk", "No Partial");
    const before = await listCommits(repoId);

    const fetchImpl = fetchReturning(
      jsonResponse({ error: "model unavailable" }, 500)
    );

    await expect(
      commitFrame({ repoId, preset: "desk", frame: FRAME, fetchImpl })
    ).rejects.toThrow("model unavailable");

    const after = await listCommits(repoId);
    expect(after).toHaveLength(before.length);
    expect(after[0].sha).toBe(before[0].sha);
    expect(await readHead(repoId)).toBeNull();
    expect(
      await pathExists(`${getRepoPath(repoId)}/scene.json`)
    ).toBe(false);
    expect(
      await pathExists(`${getRepoPath(repoId)}/frame.webp`)
    ).toBe(false);
  });

  it("does not commit an invalid SceneJson response", async () => {
    const repoId = nextRepoId("invalid-scene");
    await initRepo(repoId, "desk", "Invalid Scene");
    const before = await listCommits(repoId);

    const fetchImpl = fetchReturning(
      jsonResponse({
        ...SCENE,
        objects: [{ ...SCENE.objects[0], bbox: [2, 0, 1, 1] }],
      })
    );

    await expect(
      commitFrame({ repoId, preset: "desk", frame: FRAME, fetchImpl })
    ).rejects.toThrow(/INVALID SCENE/);

    expect(await listCommits(repoId)).toHaveLength(before.length);
    expect(await readHead(repoId)).toBeNull();
  });

  it("commits exactly once when the API succeeds", async () => {
    const repoId = nextRepoId("success");
    await initRepo(repoId, "desk", "Success");
    const before = await listCommits(repoId);

    const fetchImpl = fetchReturning(
      jsonResponse({ ...SCENE, spacePreset: "retail" })
    );
    const result = await commitFrame({
      repoId,
      preset: "desk",
      frame: FRAME,
      fetchImpl,
    });

    expect(result.sha).toMatch(/^[0-9a-f]{40}$/);
    const after = await listCommits(repoId);
    expect(after).toHaveLength(before.length + 1);
    expect(after[0].sha).toBe(result.sha);

    const head = await readHead(repoId);
    expect(head).not.toBeNull();
    // The request preset wins over whatever the model echoed.
    expect(head!.scene.spacePreset).toBe("desk");
    expect(head!.scene.objects).toEqual(SCENE.objects);
  });

  it("rolls back when writing scene.json fails", async () => {
    const repoId = nextRepoId("write-failure");
    await initRepo(repoId, "desk", "Write Failure");
    const fs = getFS();
    const spy = vi
      .spyOn(fs.promises, "writeFile")
      .mockRejectedValueOnce(new Error("disk full"));

    try {
      await expect(commitSnapshot(repoId, SCENE, FRAME)).rejects.toThrow(
        "disk full"
      );
    } finally {
      spy.mockRestore();
    }

    expect(
      await pathExists(`${getRepoPath(repoId)}/scene.json`)
    ).toBe(false);
    expect(await readHead(repoId)).toBeNull();
    expect(await listCommits(repoId)).toHaveLength(1);
    await expectCleanStatus(repoId);
  });

  it("rolls back when git.add fails", async () => {
    const repoId = nextRepoId("add-failure");
    await initRepo(repoId, "desk", "Add Failure");
    const spy = vi
      .spyOn(git, "add")
      .mockRejectedValueOnce(new Error("add failed"));

    try {
      await expect(commitSnapshot(repoId, SCENE, FRAME)).rejects.toThrow(
        "add failed"
      );
    } finally {
      spy.mockRestore();
    }

    expect(
      await pathExists(`${getRepoPath(repoId)}/scene.json`)
    ).toBe(false);
    expect(
      await pathExists(`${getRepoPath(repoId)}/frame.webp`)
    ).toBe(false);
    expect(await readHead(repoId)).toBeNull();
    expect(await listCommits(repoId)).toHaveLength(1);
    await expectCleanStatus(repoId);
  });

  it("restores the working tree when git.commit throws", async () => {
    /**
     * Validates: Requirements P3.4
     */
    const repoId = nextRepoId("rollback");
    await initRepo(repoId, "desk", "Rollback");

    const spy = vi
      .spyOn(git, "commit")
      .mockRejectedValueOnce(new Error("disk full"));

    try {
      await expect(
        commitSnapshot(repoId, SCENE, FRAME)
      ).rejects.toThrow("disk full");
    } finally {
      spy.mockRestore();
    }

    expect(
      await pathExists(`${getRepoPath(repoId)}/scene.json`)
    ).toBe(false);
    expect(
      await pathExists(`${getRepoPath(repoId)}/frame.webp`)
    ).toBe(false);
    expect(await readHead(repoId)).toBeNull();
    expect(await listCommits(repoId)).toHaveLength(1);
    await expectCleanStatus(repoId);
  });

  it("restores previous snapshot files when a later commit fails", async () => {
    const repoId = nextRepoId("rollback-existing");
    await initRepo(repoId, "desk", "Rollback Existing");
    const firstSha = await commitSnapshot(repoId, SCENE, FRAME);
    const originalScene = serializeScene(SCENE);

    const spy = vi
      .spyOn(git, "commit")
      .mockRejectedValueOnce(new Error("commit failed"));

    try {
      await expect(
        commitSnapshot(
          repoId,
          { ...SCENE, capturedAt: "2027-01-01T00:00:00.000Z" },
          new Uint8Array([9, 9, 9]).buffer
        )
      ).rejects.toThrow("commit failed");
    } finally {
      spy.mockRestore();
    }

    const sceneFile = (await getFS().promises.readFile(
      `${getRepoPath(repoId)}/scene.json`,
      "utf8"
    )) as string;
    expect(sceneFile).toBe(originalScene);
    const head = await readHead(repoId);
    expect(head!.scene.capturedAt).toBe(SCENE.capturedAt);
    const commits = await listCommits(repoId);
    expect(commits[0].sha).toBe(firstSha);
    expect(commits).toHaveLength(2);
    await expectCleanStatus(repoId);
  });
});

/**
 * After rollback, HEAD, the working tree, and the index must all agree.
 */
async function expectCleanStatus(repoId: string): Promise<void> {
  const matrix = await git.statusMatrix({
    fs: getFS(),
    dir: getRepoPath(repoId),
  });
  for (const [, head, workdir, stage] of matrix) {
    expect(workdir).toBe(head);
    expect(stage).toBe(head);
  }
}
