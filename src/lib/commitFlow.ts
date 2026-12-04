import { arrayBufferToBase64 } from "./imageUtils";
import { validateSceneJson } from "./validateScene";
import { commitSnapshot } from "./git";
import { PRESETS } from "./presets";
import type { SceneJson, SpacePreset } from "@/types/scene";

type FetchLike = typeof fetch;

export type CommitFrameOptions = {
  repoId: string;
  preset: SpacePreset;
  frame: ArrayBuffer;
  /** Preset copy stored in the repo's meta.json. Falls back to PRESETS. */
  vlmInstruction?: string;
  fetchImpl?: FetchLike;
  commitImpl?: typeof commitSnapshot;
};

export type CommitFrameResult = {
  sha: string;
  scene: SceneJson;
};

/**
 * POST the captured frame to /api/commit, validate the returned SceneJson,
 * and only then write + commit it. A failed API call never touches the repo
 * (P3.4 — No Partial Commit).
 */
export async function commitFrame({
  repoId,
  preset,
  frame,
  vlmInstruction,
  fetchImpl = fetch,
  commitImpl = commitSnapshot,
}: CommitFrameOptions): Promise<CommitFrameResult> {
  const response = await fetchImpl("/api/commit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      image: arrayBufferToBase64(frame),
      spacePreset: preset,
      vlmInstruction: vlmInstruction ?? PRESETS[preset].vlmInstruction,
    }),
  });

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(errorMessage(payload, response.status));
  }

  const validation = validateSceneJson(payload);
  if (!validation.ok) {
    throw new Error(`INVALID SCENE FROM /api/commit: ${validation.error}`);
  }

  const scene: SceneJson = {
    ...validation.value,
    spacePreset: preset,
  };

  const sha = await commitImpl(repoId, scene, frame);
  return { sha, scene };
}

function errorMessage(payload: unknown, status: number): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof (payload as { error: unknown }).error === "string"
  ) {
    return (payload as { error: string }).error;
  }
  return `COMMIT REQUEST FAILED (${status})`;
}
