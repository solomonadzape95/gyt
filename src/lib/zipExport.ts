import JSZip from "jszip";
import { getFS, getRepoPath } from "./fs";

/**
 * Recursively collect files under a LightningFS directory.
 * Paths are relative to `root`.
 */
async function collectFiles(
  root: string,
  current: string,
  out: Array<{ path: string; data: Uint8Array }>
): Promise<void> {
  const fs = getFS();
  const entries = await fs.promises.readdir(current);

  for (const entry of entries) {
    const absolute = `${current}/${entry}`;
    const stat = await fs.promises.stat(absolute);

    if (stat.isDirectory()) {
      await collectFiles(root, absolute, out);
    } else {
      const data = await fs.promises.readFile(absolute);
      out.push({
        path: absolute.slice(root.length + 1),
        data: new Uint8Array(data as Uint8Array),
      });
    }
  }
}

/**
 * Build a zip containing the repo's real `.git` directory. The archive can be
 * extracted and inspected with local git tooling.
 */
export async function buildRepoZip(repoId: string): Promise<Blob> {
  const dir = getRepoPath(repoId);
  const gitDir = `${dir}/.git`;
  const files: Array<{ path: string; data: Uint8Array }> = [];

  await collectFiles(gitDir, gitDir, files);

  if (files.length === 0) {
    throw new Error(`No .git directory found for repo ${repoId}`);
  }

  const zip = new JSZip();
  for (const file of files) {
    zip.file(`.git/${file.path}`, file.data);
  }

  return zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

/** Safe download filename: `<displayName>-<shortSha>.zip`. */
export function zipFileName(displayName: string, shortSha: string): string {
  const safeName =
    displayName
      .trim()
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "space";
  const safeSha = shortSha.replace(/[^0-9a-f]/gi, "").slice(0, 7) || "0000000";
  return `${safeName}-${safeSha}.zip`;
}

/**
 * Build the `.git` archive and trigger a browser download.
 */
export async function exportRepoAsZip(
  repoId: string,
  displayName: string,
  shortSha: string
): Promise<void> {
  const blob = await buildRepoZip(repoId);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = zipFileName(displayName, shortSha);
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Give the browser a tick to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
