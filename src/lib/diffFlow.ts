import { arrayBufferToBase64 } from "./imageUtils";
import {
  ensureIdStability,
  validateSceneJson,
} from "./validateScene";
import { PRESETS } from "./presets";
import type { SceneJson, SpacePreset } from "@/types/scene";

type FetchLike = typeof fetch;

export type HeadSnapshot = {
  scene: SceneJson;
  frame: ArrayBuffer;
};

export type DiffFrameOptions = {
  preset: SpacePreset;
  frame: ArrayBuffer;
  head: HeadSnapshot | null;
  /** Preset copy stored in the repo's meta.json. Falls back to PRESETS. */
  vlmInstruction?: string;
  fetchImpl?: FetchLike;
};

/**
 * POST HEAD's frame + scene and the current frame to /api/diff, then enforce
 * ID stability (P4.3) on the returned SceneJson.
 */
export async function requestDiffScene({
  preset,
  frame,
  head,
  vlmInstruction,
  fetchImpl = fetch,
}: DiffFrameOptions): Promise<SceneJson> {
  const response = await fetchImpl("/api/diff", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageA: head ? arrayBufferToBase64(head.frame) : null,
      sceneA: head ? head.scene : null,
      imageB: arrayBufferToBase64(frame),
      spacePreset: preset,
      vlmInstruction: vlmInstruction ?? PRESETS[preset].vlmInstruction,
    }),
  });

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof (payload as { error: unknown }).error === "string"
        ? (payload as { error: string }).error
        : `DIFF REQUEST FAILED (${response.status})`;
    throw new Error(message);
  }

  const validation = validateSceneJson(payload);
  if (!validation.ok) {
    throw new Error(`INVALID SCENE FROM /api/diff: ${validation.error}`);
  }

  const stabilized = ensureIdStability(head?.scene ?? null, {
    ...validation.value,
    spacePreset: preset,
  });

  return stabilized;
}
