import type { SpacePreset } from "./scene";

export type RepoMeta = {
  repoId: string;
  displayName: string;
  spacePreset: SpacePreset;
  createdAt: string; // ISO 8601
  vlmInstruction: string;
};

/** The on-disk meta.json shape (repoId is derived from the directory name). */
export type RepoMetaFile = Omit<RepoMeta, "repoId">;

export type CommitSummary = {
  sha: string;        // full 40-char SHA
  message: string;
  timestamp: number;  // Unix epoch seconds
  hasFrame: boolean;
};

export type RepoSummary = RepoMeta & {
  branch: string;
  headSha: string | null;
  lastCommitTimestamp: number | null;
};

export type PresetConfig = {
  label: string;
  defaultBranch: string;
  vlmInstruction: string;
};
