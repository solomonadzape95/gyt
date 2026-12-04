import git from "isomorphic-git";
import {
  getFS,
  getRepoPath,
  listRepoIds,
  removeRepo,
} from "./fs";
import { serializeScene, parseScene } from "./scene";
import { parseMeta, serializeMeta } from "./meta";
import { PRESETS } from "./presets";
import type { SceneJson, SpacePreset } from "@/types/scene";
import type {
  CommitSummary,
  RepoMeta,
  RepoMetaFile,
  RepoSummary,
} from "@/types/repo";

const AUTHOR = { name: "gyt", email: "gyt@local" };

type InitRepoOptions = {
  /** When false, skip the initial meta-only commit. Used by the demo seeder. */
  initialCommit?: boolean;
};

// ─── 2.2 initRepo ─────────────────────────────────────────────────────────────

/**
 * Initialize a new git repo for the given repoId with the preset's default
 * branch, write meta.json, stage it, and create the initial commit.
 */
export async function initRepo(
  repoId: string,
  preset: SpacePreset,
  displayName: string,
  options: InitRepoOptions = {}
): Promise<void> {
  const { initialCommit = true } = options;
  const fs = getFS();
  const dir = getRepoPath(repoId);

  await git.init({ fs, dir, defaultBranch: PRESETS[preset].defaultBranch });

  const meta: RepoMetaFile = {
    createdAt: new Date().toISOString(),
    displayName,
    spacePreset: preset,
    vlmInstruction: PRESETS[preset].vlmInstruction,
  };
  await fs.promises.writeFile(`${dir}/meta.json`, serializeMeta(meta), "utf8");

  if (!initialCommit) return;

  await git.add({ fs, dir, filepath: "meta.json" });
  await git.commit({
    fs,
    dir,
    message: `snapshot(${preset}): ${meta.createdAt}`,
    author: AUTHOR,
  });
}

// ─── 2.3 commitSnapshot ───────────────────────────────────────────────────────

/**
 * Write scene.json and frame.webp, stage both, commit, and return the new SHA.
 * If any step fails, the working tree files are restored so no partial
 * snapshot is left behind.
 */
export async function commitSnapshot(
  repoId: string,
  scene: SceneJson,
  frameWebp: ArrayBuffer
): Promise<string> {
  const fs = getFS();
  const dir = getRepoPath(repoId);
  const files = ["scene.json", "frame.webp"] as const;
  const previous = await captureFiles(repoId, files);
  const previousIndex = await captureGitIndex(repoId);

  try {
    await fs.promises.writeFile(
      `${dir}/scene.json`,
      serializeScene(scene),
      "utf8"
    );
    await fs.promises.writeFile(
      `${dir}/frame.webp`,
      new Uint8Array(frameWebp)
    );

    await git.add({ fs, dir, filepath: "scene.json" });
    await git.add({ fs, dir, filepath: "frame.webp" });

    // The demo seeder initializes without an initial commit; include meta.json
    // in the first snapshot so the repo still contains exactly two commits.
    if (await pathExists(`${dir}/meta.json`)) {
      await git.add({ fs, dir, filepath: "meta.json" });
    }

    return await git.commit({
      fs,
      dir,
      message: `snapshot(${scene.spacePreset}): ${scene.capturedAt}`,
      author: AUTHOR,
    });
  } catch (error) {
    await restoreFiles(repoId, previous);
    await restoreGitIndex(repoId, previousIndex);
    throw error;
  }
}

type CapturedFile = {
  filepath: string;
  exists: boolean;
  data: Uint8Array;
};

async function captureFiles(
  repoId: string,
  filepaths: readonly string[]
): Promise<CapturedFile[]> {
  const fs = getFS();
  const dir = getRepoPath(repoId);
  const captured: CapturedFile[] = [];

  for (const filepath of filepaths) {
    try {
      const data = await fs.promises.readFile(`${dir}/${filepath}`);
      captured.push({
        filepath,
        exists: true,
        data: new Uint8Array(data as Uint8Array),
      });
    } catch {
      captured.push({ filepath, exists: false, data: new Uint8Array() });
    }
  }

  return captured;
}

async function restoreFiles(
  repoId: string,
  files: CapturedFile[]
): Promise<void> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  for (const file of files) {
    if (file.exists) {
      await fs.promises.writeFile(`${dir}/${file.filepath}`, file.data);
    } else {
      try {
        await fs.promises.unlink(`${dir}/${file.filepath}`);
      } catch {
        // Nothing to restore.
      }
    }
  }
}

type CapturedIndex = { exists: boolean; data: Uint8Array };

async function captureGitIndex(repoId: string): Promise<CapturedIndex> {
  const fs = getFS();
  const indexPath = `${getRepoPath(repoId)}/.git/index`;
  try {
    const data = await fs.promises.readFile(indexPath);
    return { exists: true, data: new Uint8Array(data as Uint8Array) };
  } catch {
    return { exists: false, data: new Uint8Array() };
  }
}

async function restoreGitIndex(
  repoId: string,
  index: CapturedIndex
): Promise<void> {
  const fs = getFS();
  const indexPath = `${getRepoPath(repoId)}/.git/index`;

  if (index.exists) {
    await fs.promises.writeFile(indexPath, index.data);
    return;
  }

  try {
    await fs.promises.unlink(indexPath);
  } catch {
    // Nothing to restore.
  }
}

async function pathExists(path: string): Promise<boolean> {
  const fs = getFS();
  try {
    await fs.promises.stat(path);
    return true;
  } catch {
    return false;
  }
}

// ─── 2.4 readHead ─────────────────────────────────────────────────────────────

/**
 * Read scene.json and frame.webp from the working tree at HEAD.
 * Returns null when the repo has no commits or no snapshot files.
 */
export async function readHead(
  repoId: string
): Promise<{ scene: SceneJson; frame: ArrayBuffer } | null> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  try {
    await git.resolveRef({ fs, dir, ref: "HEAD" });
  } catch {
    return null;
  }

  try {
    const sceneRaw = await fs.promises.readFile(`${dir}/scene.json`, "utf8");
    const scene = parseScene(sceneRaw as string);

    const frameBytes = await fs.promises.readFile(`${dir}/frame.webp`);
    // Copy so the returned ArrayBuffer is exactly the file's bytes even if
    // LightningFS hands back a view into a larger pooled buffer.
    const frame = new Uint8Array(frameBytes as Uint8Array).buffer;

    return { scene, frame };
  } catch {
    return null;
  }
}

// ─── 2.5 listCommits ──────────────────────────────────────────────────────────

/**
 * Return all commits on the current branch, newest-first, as CommitSummary[].
 */
export async function listCommits(repoId: string): Promise<CommitSummary[]> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  let commits;
  try {
    commits = await git.log({ fs, dir, ref: "HEAD" });
  } catch {
    return [];
  }

  const summaries: CommitSummary[] = [];
  for (const entry of commits) {
    let hasFrame = false;
    try {
      await git.readBlob({
        fs,
        dir,
        oid: entry.oid,
        filepath: "frame.webp",
      });
      hasFrame = true;
    } catch {
      hasFrame = false;
    }

    summaries.push({
      sha: entry.oid,
      message: entry.commit.message.trim(),
      timestamp: entry.commit.author.timestamp,
      hasFrame,
    });
  }

  // git.log is newest-first, but enforce P5.1 explicitly.
  return summaries.sort((a, b) => b.timestamp - a.timestamp);
}

// ─── 2.6 listBranches / checkoutBranch / readFileAtCommit ─────────────────────

/**
 * List all local branches, sorted alphabetically.
 */
export async function listBranches(repoId: string): Promise<string[]> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  try {
    const branches = await git.listBranches({ fs, dir });
    return [...branches].sort();
  } catch {
    return [];
  }
}

/**
 * Switch to the given branch (must already exist).
 */
export async function checkoutBranch(
  repoId: string,
  branch: string
): Promise<void> {
  const fs = getFS();
  const dir = getRepoPath(repoId);
  await git.checkout({ fs, dir, ref: branch });
}

/**
 * Read the UTF-8 text content of `filename` as it existed at commit `sha`.
 */
export async function readFileAtCommit(
  repoId: string,
  sha: string,
  filename: string
): Promise<string> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  const blob = await git.readBlob({ fs, dir, oid: sha, filepath: filename });
  return new TextDecoder().decode(blob.blob);
}

/**
 * Read the binary content of `filename` at commit `sha`.
 */
export async function readBufferAtCommit(
  repoId: string,
  sha: string,
  filename: string
): Promise<ArrayBuffer> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  const blob = await git.readBlob({ fs, dir, oid: sha, filepath: filename });
  return new Uint8Array(blob.blob).buffer;
}

// ─── Repo state helpers ───────────────────────────────────────────────────────

/**
 * Return the current 40-character HEAD SHA, or null for an empty repo.
 */
export async function getHeadSha(repoId: string): Promise<string | null> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  try {
    return await git.resolveRef({ fs, dir, ref: "HEAD" });
  } catch {
    return null;
  }
}

/**
 * Return the name of the currently checked-out branch, defaulting to "main".
 * Used by the dashboard, CommitBar, and history page.
 */
export async function getCurrentBranch(repoId: string): Promise<string> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  try {
    return (await git.currentBranch({ fs, dir, fullname: false })) ?? "main";
  } catch {
    return "main";
  }
}

/**
 * Read and parse meta.json from the working tree.
 */
export async function readMeta(repoId: string): Promise<RepoMeta | null> {
  const fs = getFS();
  const dir = getRepoPath(repoId);

  try {
    const raw = await fs.promises.readFile(`${dir}/meta.json`, "utf8");
    const parsed = parseMeta(raw as string);

    if (!parsed.spacePreset || !(parsed.spacePreset in PRESETS)) {
      return null;
    }

    // Older repos predate vlmInstruction in meta.json; fall back to preset.
    return {
      repoId,
      createdAt:
        typeof parsed.createdAt === "string"
          ? parsed.createdAt
          : new Date(0).toISOString(),
      displayName:
        typeof parsed.displayName === "string" ? parsed.displayName : repoId,
      spacePreset: parsed.spacePreset,
      vlmInstruction:
        typeof parsed.vlmInstruction === "string"
          ? parsed.vlmInstruction
          : PRESETS[parsed.spacePreset].vlmInstruction,
    };
  } catch {
    return null;
  }
}

/**
 * List all repos under /repos with their current branch and HEAD SHA.
 * Invalid or half-initialized directories are skipped.
 */
export async function listRepos(): Promise<RepoSummary[]> {
  const repoIds = await listRepoIds();
  const summaries: RepoSummary[] = [];

  for (const repoId of repoIds) {
    const meta = await readMeta(repoId);
    if (!meta) continue;

    const [branch, headSha, commits] = await Promise.all([
      getCurrentBranch(repoId),
      getHeadSha(repoId),
      listCommits(repoId),
    ]);

    summaries.push({
      ...meta,
      branch,
      headSha,
      lastCommitTimestamp: commits[0]?.timestamp ?? null,
    });
  }

  return summaries.sort((a, b) => {
    const at = a.lastCommitTimestamp ?? 0;
    const bt = b.lastCommitTimestamp ?? 0;
    return bt - at || a.displayName.localeCompare(b.displayName);
  });
}

export { removeRepo };
