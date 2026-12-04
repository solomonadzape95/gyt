import LightningFS from "@isomorphic-git/lightning-fs";

let _fs: LightningFS | null = null;
let _testFS: LightningFS | null = null;

/**
 * Returns the LightningFS singleton.
 * Must only be called in a browser context (typeof window !== "undefined").
 * The FS instance is backed by IndexedDB under the name "gyt".
 */
export function getFS(): LightningFS {
  if (_testFS) return _testFS;
  if (typeof window === "undefined") {
    throw new Error("getFS() must only be called in a browser context");
  }
  if (!_fs) {
    _fs = new LightningFS("gyt");
  }
  return _fs;
}

/**
 * Injects an in-memory LightningFS for integration tests. Passing null
 * restores normal browser behaviour. Not used by application code.
 */
export function __setFSForTests(fs: LightningFS | null): void {
  _testFS = fs;
}

/**
 * Returns the repo root path inside LightningFS for a given repoId.
 * e.g. getRepoPath("my-desk") === "/repos/my-desk"
 *
 * repoIds come from URLs, so reject path traversal or separators.
 */
export function getRepoPath(repoId: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(repoId)) {
    throw new Error(`Invalid repoId: ${repoId}`);
  }
  return `/repos/${repoId}`;
}

const REPOS_ROOT = "/repos";

/**
 * List the directory names directly under /repos. Returns [] if the root
 * has not been created yet.
 */
export async function listRepoIds(): Promise<string[]> {
  const fs = getFS();
  try {
    return await fs.promises.readdir(REPOS_ROOT);
  } catch {
    return [];
  }
}

/**
 * Recursively delete /repos/<repoId>. Missing paths are ignored.
 */
export async function removeRepo(repoId: string): Promise<void> {
  await removePath(getRepoPath(repoId));
}

async function removePath(path: string): Promise<void> {
  const fs = getFS();
  let stat;
  try {
    stat = await fs.promises.stat(path);
  } catch {
    return;
  }

  if (stat.isDirectory()) {
    const entries = await fs.promises.readdir(path);
    for (const entry of entries) {
      await removePath(`${path}/${entry}`);
    }
    await fs.promises.rmdir(path);
  } else {
    await fs.promises.unlink(path);
  }
}

export { REPOS_ROOT };
