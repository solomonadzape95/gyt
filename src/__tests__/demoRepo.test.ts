/**
 * Demo repo integration tests.
 *
 * Validates: Requirements P2.1 (Demo Commit Count), P2.2 (Demo Diff Non-Empty),
 * P2.3 (Demo Idempotency), and the export/log manual checklist item.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { readFile, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import JSZip from "jszip";
import { installMemoryFS } from "./helpers/memoryFS";
import { parseScene, serializeScene } from "@/lib/scene";
import { validateSceneJson } from "@/lib/validateScene";
import { changedObjects } from "@/lib/diff";
import {
  DEMO_REPO_ID,
  seedDemoRepoFromData,
  type DemoAssets,
} from "@/lib/demoRepo";
import {
  getCurrentBranch,
  listBranches,
  listCommits,
  readFileAtCommit,
  readHead,
} from "@/lib/git";
import { buildRepoZip } from "@/lib/zipExport";
import { PRESETS } from "@/lib/presets";

const execFileAsync = promisify(execFile);
const PUBLIC = join(process.cwd(), "public", "demo");

/**
 * Prefer $GIT_BINARY, then Apple's CommandLineTools git (the /usr/bin shim can
 * fail when the Xcode licence has not been accepted), then plain `git`.
 */
async function resolveGitBinary(): Promise<string> {
  const candidates = [
    process.env.GIT_BINARY,
    "/Library/Developer/CommandLineTools/usr/bin/git",
    "git",
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    try {
      await execFileAsync(candidate, ["--version"]);
      return candidate;
    } catch {
      // Try the next candidate.
    }
  }

  throw new Error("No working git binary found");
}

beforeEach(() => {
  installMemoryFS();
});

async function readBuffer(path: string): Promise<ArrayBuffer> {
  return new Uint8Array(await readFile(path)).buffer;
}

async function loadAssetsFromDisk(): Promise<DemoAssets> {
  const [baselineSceneRaw, changedSceneRaw, baselineFrame, changedFrame] =
    await Promise.all([
      readFile(join(PUBLIC, "scene-baseline.json"), "utf8"),
      readFile(join(PUBLIC, "scene-changed.json"), "utf8"),
      readBuffer(join(PUBLIC, "frame-baseline.webp")),
      readBuffer(join(PUBLIC, "frame-changed.webp")),
    ]);

  const baseline = validateSceneJson(JSON.parse(baselineSceneRaw));
  const changed = validateSceneJson(JSON.parse(changedSceneRaw));
  if (!baseline.ok) throw new Error(baseline.error);
  if (!changed.ok) throw new Error(changed.error);

  return {
    baseline: { scene: baseline.value, frame: baselineFrame },
    changed: { scene: changed.value, frame: changedFrame },
  };
}

describe("demo assets", () => {
  it("scene JSON files are already in canonical serializeScene form", async () => {
    /**
     * Validates: Requirements P2.2 (asset determinism prerequisite)
     */
    for (const file of ["scene-baseline.json", "scene-changed.json"]) {
      const raw = await readFile(join(PUBLIC, file), "utf8");
      expect(serializeScene(parseScene(raw))).toBe(raw);
    }
  });

  it("baseline is all present and changed contains moved + missing", async () => {
    const assets = await loadAssetsFromDisk();
    expect(assets.baseline.scene.objects).toHaveLength(6);
    expect(
      assets.baseline.scene.objects.every((o) => o.status === "present")
    ).toBe(true);

    expect(assets.changed.scene.objects.length).toBeGreaterThanOrEqual(5);
    expect(
      assets.changed.scene.objects.some((o) => o.status === "moved")
    ).toBe(true);
    expect(
      assets.changed.scene.objects.some((o) => o.status === "missing")
    ).toBe(true);
    expect(changedObjects(assets.changed.scene.objects).length).toBeGreaterThan(
      0
    );

    // Existing IDs are preserved between the two demo snapshots.
    const baselineIds = new Set(
      assets.baseline.scene.objects.map((o) => o.id)
    );
    for (const object of assets.changed.scene.objects) {
      if (object.status !== "added") {
        expect(baselineIds.has(object.id)).toBe(true);
      }
    }
  });

  it("frames are real WebP files", async () => {
    for (const file of ["frame-baseline.webp", "frame-changed.webp"]) {
      const bytes = await readFile(join(PUBLIC, file));
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");
      expect(bytes.length).toBeGreaterThan(100);
    }
  });
});

describe("P2.1 Demo Commit Count", () => {
  it("seeds exactly two commits with frame thumbnails", async () => {
    /**
     * Validates: Requirements P2.1
     */
    const assets = await loadAssetsFromDisk();
    await seedDemoRepoFromData(assets);

    const commits = await listCommits(DEMO_REPO_ID);
    expect(commits).toHaveLength(2);
    expect(commits.every((commit) => commit.hasFrame)).toBe(true);
    expect(commits[0].message).toBe(
      `snapshot(airbnb): ${assets.changed.scene.capturedAt}`
    );
    expect(commits[1].message).toBe(
      `snapshot(airbnb): ${assets.baseline.scene.capturedAt}`
    );
    expect(await getCurrentBranch(DEMO_REPO_ID)).toBe("guest-ready");
    expect(await listBranches(DEMO_REPO_ID)).toEqual(["guest-ready"]);
  });

  it("includes meta.json and the baseline scene in the root commit", async () => {
    const assets = await loadAssetsFromDisk();
    await seedDemoRepoFromData(assets);
    const commits = await listCommits(DEMO_REPO_ID);
    const root = commits[1].sha;

    const meta = JSON.parse(
      await readFileAtCommit(DEMO_REPO_ID, root, "meta.json")
    );
    expect(meta.spacePreset).toBe("airbnb");
    expect(meta.displayName).toBe("Airbnb Unit 4B");
    expect(meta.vlmInstruction).toBe(PRESETS.airbnb.vlmInstruction);
    expect(await readFileAtCommit(DEMO_REPO_ID, root, "scene.json")).toBe(
      serializeScene(assets.baseline.scene)
    );
  });
});

describe("P2.2 Demo Diff Non-Empty", () => {
  it("HEAD scene contains at least one non-present object", async () => {
    /**
     * Validates: Requirements P2.2
     */
    const assets = await loadAssetsFromDisk();
    await seedDemoRepoFromData(assets);

    const head = await readHead(DEMO_REPO_ID);
    expect(head).not.toBeNull();
    expect(head!.scene.objects.some((o) => o.status !== "present")).toBe(true);
    expect(head!.scene.objects.some((o) => o.status === "moved")).toBe(true);
    expect(head!.scene.objects.some((o) => o.status === "missing")).toBe(true);
  });
});

describe("P2.3 Demo Idempotency", () => {
  it("seeding twice leaves exactly two commits", async () => {
    /**
     * Validates: Requirements P2.3
     */
    const assets = await loadAssetsFromDisk();
    await seedDemoRepoFromData(assets);
    const firstHead = (await listCommits(DEMO_REPO_ID))[0].sha;

    await seedDemoRepoFromData(assets);
    const second = await listCommits(DEMO_REPO_ID);
    expect(second).toHaveLength(2);
    // Reset recreates the history rather than appending; content is identical.
    expect(second[0].message).toBe(
      `snapshot(airbnb): ${assets.changed.scene.capturedAt}`
    );
    expect(second[1].message).toBe(
      `snapshot(airbnb): ${assets.baseline.scene.capturedAt}`
    );
    expect(firstHead).toHaveLength(40);
  });
});

describe("exported demo repo works with real git", () => {
  it("git log reports the same two commits and git fsck is clean", async () => {
    const assets = await loadAssetsFromDisk();
    await seedDemoRepoFromData(assets);

    const git = await resolveGitBinary();
    const blob = await buildRepoZip(DEMO_REPO_ID);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());

    const dir = await mkdtemp(join(tmpdir(), "gyt-demo-"));
    try {
      for (const [path, entry] of Object.entries(zip.files)) {
        if (entry.dir) continue;
        const destination = join(dir, path);
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, Buffer.from(await entry.async("uint8array")));
      }

      const log = await execFileAsync(
        git,
        ["--no-pager", "log", "--format=%s"],
        { cwd: dir }
      );
      const messages = log.stdout.trim().split("\n");
      expect(messages).toHaveLength(2);
      expect(messages[0]).toBe(
        `snapshot(airbnb): ${assets.changed.scene.capturedAt}`
      );
      expect(messages[1]).toBe(
        `snapshot(airbnb): ${assets.baseline.scene.capturedAt}`
      );

      const fsck = await execFileAsync(git, ["fsck", "--no-progress"], {
        cwd: dir,
      });
      expect(fsck.stdout).not.toMatch(/error|fatal/i);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
