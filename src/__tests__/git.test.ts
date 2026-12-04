/**
 * Integration tests for the LightningFS-backed git layer.
 *
 * Validates: Requirements P3.3 (Commit Message Format), P5.1 (Log Order),
 * P5.2 (Branch Isolation), and P5.4 (SHA Consistency).
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import git from "isomorphic-git";
import LightningFS from "@isomorphic-git/lightning-fs";
import {
  __setFSForTests,
  getFS,
  getRepoPath,
  removeRepo,
} from "@/lib/fs";
import {
  initRepo,
  commitSnapshot,
  readHead,
  listCommits,
  listBranches,
  checkoutBranch,
  readFileAtCommit,
  getHeadSha,
  getCurrentBranch,
  listRepos,
} from "@/lib/git";
import { PRESETS } from "@/lib/presets";
import { serializeScene } from "@/lib/scene";
import type { SceneJson, SceneObject, SpacePreset } from "@/types/scene";

// ---------------------------------------------------------------------------
// In-memory LightningFS harness
// ---------------------------------------------------------------------------

const MemoryBackend = (
  LightningFS as unknown as { MemoryBackend: new () => object }
).MemoryBackend;

let fsCounter = 0;

function installMemoryFS(): void {
  fsCounter += 1;
  __setFSForTests(
    new LightningFS(`gyt-test-${process.pid}-${fsCounter}`, {
      // The bundled .d.ts does not expose the MemoryBackend constructor.
      // @ts-expect-error -- MemoryBackend satisfies FS.IDB at runtime.
      db: new MemoryBackend(),
    })
  );
}

beforeEach(() => {
  installMemoryFS();
});

let repoCounter = 0;
function nextRepoId(prefix = "repo"): string {
  repoCounter += 1;
  return `${prefix}-${repoCounter}`;
}

const AUTHOR = { name: "gyt", email: "gyt@local" };

const PRESET_KEYS: SpacePreset[] = ["desk", "airbnb", "workshop", "retail"];

function obj(
  id: string,
  status: SceneObject["status"] = "present"
): SceneObject {
  return {
    id,
    label: `object ${id}`,
    zone: "center",
    status,
    bbox: [0.1, 0.2, 0.3, 0.4],
  };
}

function makeScene(
  preset: SpacePreset,
  capturedAt: string,
  objects: SceneObject[] = [obj("obj_001")]
): SceneJson {
  return { spacePreset: preset, capturedAt, objects };
}

function webpBytes(marker: number): ArrayBuffer {
  // Not a real WebP; the storage layer treats it as opaque bytes.
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, marker, 0x00, 0x00, 0x00]).buffer;
}

// ---------------------------------------------------------------------------
// P3.3 — Commit Message Format
// ---------------------------------------------------------------------------

describe("P3.3 Commit Message Format", () => {
  it("every commit message matches snapshot(<preset>): <ISO>", async () => {
    /**
     * Validates: Requirements P3.3
     */
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...PRESET_KEYS),
        fc.integer({ min: 1577836800000, max: 1893456000000 }),
        async (preset, epochMs) => {
          const repoId = nextRepoId("msg");
          const capturedAt = new Date(epochMs).toISOString();

          await initRepo(repoId, preset, `Space ${preset}`);
          await commitSnapshot(repoId, makeScene(preset, capturedAt), webpBytes(1));

          const commits = await listCommits(repoId);
          const pattern =
            /^snapshot\((desk|airbnb|workshop|retail)\): \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

          expect(commits.length).toBeGreaterThan(0);
          for (const commit of commits) {
            expect(commit.message).toMatch(pattern);
          }

          const head = await git.log({
            fs: getFS(),
            dir: getRepoPath(repoId),
            depth: 1,
          });
          expect(head[0].commit.author.name).toBe(AUTHOR.name);
          expect(head[0].commit.author.email).toBe(AUTHOR.email);
        }
      ),
      { numRuns: 20 }
    );
  });

  it("uses the repo preset in the snapshot commit message", async () => {
    const repoId = nextRepoId("preset-msg");
    await initRepo(repoId, "retail", "Store");
    await commitSnapshot(
      repoId,
      makeScene("retail", "2026-01-02T03:04:05.000Z"),
      webpBytes(2)
    );

    const commits = await listCommits(repoId);
    expect(commits[0].message).toBe(
      "snapshot(retail): 2026-01-02T03:04:05.000Z"
    );
  });
});

// ---------------------------------------------------------------------------
// P5.1 — Log Order
// ---------------------------------------------------------------------------

describe("P5.1 Log Order", () => {
  it("returns commits in non-increasing author timestamp order", async () => {
    /**
     * Validates: Requirements P5.1
     */
    const repoId = nextRepoId("order");
    await initRepo(repoId, "desk", "Order Test");

    for (let i = 0; i < 5; i += 1) {
      await commitSnapshot(
        repoId,
        makeScene("desk", new Date(1600000000000 + i * 60_000).toISOString()),
        webpBytes(i)
      );
    }

    const commits = await listCommits(repoId);
    expect(commits).toHaveLength(6); // 1 meta + 5 snapshots
    for (let i = 0; i < commits.length - 1; i += 1) {
      expect(commits[i].timestamp).toBeGreaterThanOrEqual(
        commits[i + 1].timestamp
      );
    }
  });

  it("returns newest-first regardless of the order snapshots were written", async () => {
    const repoId = nextRepoId("order-stable");
    await initRepo(repoId, "workshop", "Order Stable");
    await commitSnapshot(repoId, makeScene("workshop", "2026-01-01T00:00:00.000Z"), webpBytes(1));
    await commitSnapshot(repoId, makeScene("workshop", "2026-01-02T00:00:00.000Z"), webpBytes(2));

    const commits = await listCommits(repoId);
    expect(commits[0].message).toContain("2026-01-02");
    expect(commits[1].message).toContain("2026-01-01");
  });
});

// ---------------------------------------------------------------------------
// P5.4 — SHA Consistency
// ---------------------------------------------------------------------------

describe("P5.4 SHA Consistency", () => {
  it("every 7-character display SHA is a prefix of a readable 40-char object", async () => {
    /**
     * Validates: Requirements P5.4
     */
    const repoId = nextRepoId("sha");
    await initRepo(repoId, "airbnb", "SHA Test");
    await commitSnapshot(
      repoId,
      makeScene("airbnb", "2026-02-03T04:05:06.000Z"),
      webpBytes(9)
    );

    const commits = await listCommits(repoId);
    for (const commit of commits) {
      expect(commit.sha).toMatch(/^[0-9a-f]{40}$/);
      const short = commit.sha.slice(0, 7);
      expect(commit.sha.startsWith(short)).toBe(true);

      // The full SHA must resolve to a real object in the store.
      const read = await git.readCommit({
        fs: getFS(),
        dir: getRepoPath(repoId),
        oid: commit.sha,
      });
      expect(read.oid).toBe(commit.sha);
    }
  });

  it("HEAD resolves to the newest commit SHA", async () => {
    const repoId = nextRepoId("sha-head");
    await initRepo(repoId, "desk", "Head SHA");
    await commitSnapshot(repoId, makeScene("desk", "2026-01-01T00:00:00.000Z"), webpBytes(1));
    const second = await commitSnapshot(
      repoId,
      makeScene("desk", "2026-01-02T00:00:00.000Z"),
      webpBytes(2)
    );

    expect(await getHeadSha(repoId)).toBe(second);
    const commits = await listCommits(repoId);
    expect(commits[0].sha).toBe(second);
  });
});

// ---------------------------------------------------------------------------
// P5.2 — Branch Isolation
// ---------------------------------------------------------------------------

describe("preset repo initialization", () => {
  it("creates each of the four presets with its correct branch name", async () => {
    for (const preset of PRESET_KEYS) {
      const repoId = nextRepoId(`preset-${preset}`);
      await initRepo(repoId, preset, `Space ${preset}`);
      expect(await listBranches(repoId)).toEqual([
        PRESETS[preset].defaultBranch,
      ]);
      expect(await getCurrentBranch(repoId)).toBe(
        PRESETS[preset].defaultBranch
      );
    }
  });
});

describe("P5.2 Branch Isolation", () => {
  it("after checkout, HEAD matches the branch tip recorded in refs", async () => {
    /**
     * Validates: Requirements P5.2
     */
    const repoId = nextRepoId("branch");
    const fs = getFS();
    const dir = getRepoPath(repoId);

    await initRepo(repoId, "airbnb", "Branch Test");
    const baseline = await commitSnapshot(
      repoId,
      makeScene("airbnb", "2026-03-01T00:00:00.000Z", [obj("obj_001")]),
      webpBytes(1)
    );

    await git.branch({ fs, dir, ref: "alternate" });

    const changed = await commitSnapshot(
      repoId,
      makeScene("airbnb", "2026-03-02T00:00:00.000Z", [
        obj("obj_001", "moved"),
      ]),
      webpBytes(2)
    );

    expect(await getHeadSha(repoId)).toBe(changed);

    await checkoutBranch(repoId, "alternate");
    const alternateTip = await git.resolveRef({
      fs,
      dir,
      ref: "refs/heads/alternate",
    });
    expect(await getHeadSha(repoId)).toBe(alternateTip);
    expect(alternateTip).toBe(baseline);

    const head = await readHead(repoId);
    expect(head?.scene.capturedAt).toBe("2026-03-01T00:00:00.000Z");

    await checkoutBranch(repoId, "guest-ready");
    expect(await getHeadSha(repoId)).toBe(changed);
  });

  it("lists all branches including the preset default", async () => {
    const repoId = nextRepoId("branches");
    const fs = getFS();
    const dir = getRepoPath(repoId);

    await initRepo(repoId, "workshop", "Branches");
    await git.branch({ fs, dir, ref: "extra" });

    expect(await listBranches(repoId)).toEqual(["extra", "shift-start"]);
  });
});

// ---------------------------------------------------------------------------
// readHead / readFileAtCommit / listRepos
// ---------------------------------------------------------------------------

describe("git wrapper read paths", () => {
  it("readHead returns null before the first snapshot", async () => {
    const repoId = nextRepoId("empty");
    await initRepo(repoId, "desk", "Empty");
    await expect(readHead(repoId)).resolves.toBeNull();
  });

  it("readHead returns the committed scene and exact frame bytes", async () => {
    const repoId = nextRepoId("head");
    await initRepo(repoId, "retail", "Head");
    const scene = makeScene("retail", "2026-04-01T00:00:00.000Z");
    const frame = webpBytes(42);
    await commitSnapshot(repoId, scene, frame);

    const head = await readHead(repoId);
    expect(head).not.toBeNull();
    expect(head!.scene).toEqual(scene);
    expect(new Uint8Array(head!.frame)).toEqual(new Uint8Array(frame));
  });

  it("readFileAtCommit returns the deterministic scene.json for that commit", async () => {
    const repoId = nextRepoId("file-at-commit");
    await initRepo(repoId, "desk", "File At Commit");
    const scene = makeScene("desk", "2026-05-01T00:00:00.000Z", [
      obj("obj_002"),
      obj("obj_001"),
    ]);
    const sha = await commitSnapshot(repoId, scene, webpBytes(3));

    await expect(readFileAtCommit(repoId, sha, "scene.json")).resolves.toBe(
      serializeScene(scene)
    );
  });

  it("listRepos returns meta, branch, HEAD, and skips non-repo directories", async () => {
    const repoId = nextRepoId("listed");
    const fs = getFS();
    await initRepo(repoId, "airbnb", "Listed Space");
    await commitSnapshot(
      repoId,
      makeScene("airbnb", "2026-06-01T00:00:00.000Z"),
      webpBytes(4)
    );
    await fs.promises.mkdir("/repos/not-a-repo");

    const repos = await listRepos();
    const listed = repos.find((r) => r.repoId === repoId);
    expect(listed).toBeDefined();
    expect(listed!.displayName).toBe("Listed Space");
    expect(listed!.spacePreset).toBe("airbnb");
    expect(listed!.branch).toBe(PRESETS.airbnb.defaultBranch);
    expect(listed!.headSha).toHaveLength(40);
    expect(listed!.lastCommitTimestamp).toBeTypeOf("number");
  });

  it("removeRepo deletes the full repo tree", async () => {
    const repoId = nextRepoId("delete");
    await initRepo(repoId, "desk", "Delete Me");
    await removeRepo(repoId);

    expect(await getHeadSha(repoId)).toBeNull();
    expect(await listRepos()).toHaveLength(0);
  });
});
