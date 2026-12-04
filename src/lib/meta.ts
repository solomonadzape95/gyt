import type { RepoMetaFile } from "@/types/repo";

/**
 * Serialize meta.json deterministically:
 * - top-level keys alphabetical: createdAt, displayName, spacePreset, vlmInstruction
 * - 2-space indentation
 */
export function serializeMeta(meta: RepoMetaFile): string {
  const sorted: RepoMetaFile = {
    createdAt: meta.createdAt,
    displayName: meta.displayName,
    spacePreset: meta.spacePreset,
    vlmInstruction: meta.vlmInstruction,
  };
  return JSON.stringify(sorted, null, 2);
}

export function parseMeta(raw: string): RepoMetaFile {
  return JSON.parse(raw) as RepoMetaFile;
}
