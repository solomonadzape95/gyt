import type {
  ObjectStatus,
  SceneJson,
  SceneObject,
  SpacePreset,
} from "@/types/scene";
import { PRESETS, PRESET_KEYS } from "@/lib/presets";

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export type CommitRequest = {
  image: string;
  spacePreset: SpacePreset;
  vlmInstruction: string;
};

export type DiffRequest = {
  imageA: string | null;
  sceneA: SceneJson | null;
  imageB: string;
  spacePreset: SpacePreset;
  vlmInstruction: string;
};

const OBJECT_STATUSES: readonly ObjectStatus[] = [
  "present",
  "moved",
  "added",
  "missing",
];

/** ~6 MB of decoded image data. A compressed WebP frame is far smaller. */
export const MAX_IMAGE_BASE64_LENGTH = 8_000_000;
export const MAX_VLM_INSTRUCTION_LENGTH = 4_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSpacePreset(value: unknown): value is SpacePreset {
  return (
    typeof value === "string" &&
    (PRESET_KEYS as readonly string[]).includes(value)
  );
}

export function isObjectStatus(value: unknown): value is ObjectStatus {
  return (
    typeof value === "string" &&
    (OBJECT_STATUSES as readonly string[]).includes(value)
  );
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isBbox(value: unknown): value is [number, number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every(
      (v) =>
        typeof v === "number" &&
        Number.isFinite(v) &&
        v >= 0 &&
        v <= 1
    )
  );
}

function validateObject(
  value: unknown,
  index: number
): ValidationResult<SceneObject> {
  if (!isRecord(value)) {
    return { ok: false, error: `objects[${index}] must be an object` };
  }
  if (!nonEmptyString(value.id)) {
    return { ok: false, error: `objects[${index}].id must be a non-empty string` };
  }
  if (!nonEmptyString(value.label)) {
    return {
      ok: false,
      error: `objects[${index}].label must be a non-empty string`,
    };
  }
  if (!nonEmptyString(value.zone)) {
    return {
      ok: false,
      error: `objects[${index}].zone must be a non-empty string`,
    };
  }
  if (!isObjectStatus(value.status)) {
    return {
      ok: false,
      error: `objects[${index}].status must be one of present, moved, added, missing`,
    };
  }
  if (!isBbox(value.bbox)) {
    return {
      ok: false,
      error: `objects[${index}].bbox must be four numbers in [0, 1]`,
    };
  }

  return {
    ok: true,
    value: {
      id: value.id,
      label: value.label,
      zone: value.zone,
      status: value.status,
      bbox: value.bbox,
    },
  };
}

/**
 * Validate an unknown value as a SceneJson document.
 * Bounding boxes must already be normalized to [0, 1].
 */
export function validateSceneJson(value: unknown): ValidationResult<SceneJson> {
  if (!isRecord(value)) {
    return { ok: false, error: "scene must be a JSON object" };
  }
  if (!isSpacePreset(value.spacePreset)) {
    return {
      ok: false,
      error: "spacePreset must be one of desk, airbnb, workshop, retail",
    };
  }
  if (
    !nonEmptyString(value.capturedAt) ||
    Number.isNaN(Date.parse(value.capturedAt))
  ) {
    return { ok: false, error: "capturedAt must be an ISO 8601 timestamp" };
  }
  if (!Array.isArray(value.objects)) {
    return { ok: false, error: "objects must be an array" };
  }

  const objects: SceneObject[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < value.objects.length; i += 1) {
    const result = validateObject(value.objects[i], i);
    if (!result.ok) return result;
    if (ids.has(result.value.id)) {
      return { ok: false, error: `duplicate object id: ${result.value.id}` };
    }
    ids.add(result.value.id);
    objects.push(result.value);
  }

  return {
    ok: true,
    value: {
      spacePreset: value.spacePreset,
      capturedAt: value.capturedAt,
      objects,
    },
  };
}

/**
 * Parse raw model output (which may be wrapped in a markdown code fence)
 * and validate it as a SceneJson.
 */
export function parseSceneJsonResponse(raw: string): ValidationResult<SceneJson> {
  let text = raw.trim();
  if (text.startsWith("```")) {
    text = text
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/, "")
      .trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "model response was not valid JSON" };
  }

  return validateSceneJson(parsed);
}

/**
 * Enforce P4.3: every ID present in HEAD must also appear in a diff result.
 * HEAD objects the model omitted are re-added with status "missing" so no
 * existing ID is ever silently dropped or renamed.
 */
export function ensureIdStability(
  headScene: SceneJson | null,
  result: SceneJson
): SceneJson {
  if (!headScene) return result;

  const resultIds = new Set(result.objects.map((o) => o.id));
  const missing = headScene.objects
    .filter((o) => !resultIds.has(o.id))
    .map((o) => ({ ...o, status: "missing" as const }));

  if (missing.length === 0) return result;
  return { ...result, objects: [...result.objects, ...missing] };
}

function validateImage(
  value: unknown,
  field: string
): ValidationResult<string> {
  if (!nonEmptyString(value)) {
    return { ok: false, error: `${field} must be a non-empty base64 string` };
  }

  const image = stripDataUrl(value);
  if (image.length > MAX_IMAGE_BASE64_LENGTH) {
    return { ok: false, error: `${field} exceeds the maximum image size` };
  }
  // WebP files start with the ASCII bytes "RIFF", whose base64 prefix is
  // "UklGR". This rejects arbitrary payloads before they reach Gemini.
  if (!/^UklGR[A-Za-z0-9+/]*={0,2}$/.test(image)) {
    return { ok: false, error: `${field} must be a base64 WebP image` };
  }

  return { ok: true, value: image };
}

function validateInstruction(value: unknown): ValidationResult<string> {
  if (!nonEmptyString(value)) {
    return { ok: false, error: "vlmInstruction must be a non-empty string" };
  }
  if (value.length > MAX_VLM_INSTRUCTION_LENGTH) {
    return {
      ok: false,
      error: "vlmInstruction exceeds the maximum length",
    };
  }
  return { ok: true, value };
}

/**
 * Validate a POST /api/commit request body.
 */
export function validateCommitRequest(
  body: unknown
): ValidationResult<CommitRequest> {
  if (!isRecord(body)) {
    return { ok: false, error: "request body must be a JSON object" };
  }
  const image = validateImage(body.image, "image");
  if (!image.ok) return image;
  if (!isSpacePreset(body.spacePreset)) {
    return {
      ok: false,
      error: "spacePreset must be one of desk, airbnb, workshop, retail",
    };
  }
  const instruction = validateInstruction(body.vlmInstruction);
  if (!instruction.ok) return instruction;
  if (instruction.value !== PRESETS[body.spacePreset].vlmInstruction) {
    return {
      ok: false,
      error: "vlmInstruction does not match spacePreset",
    };
  }

  return {
    ok: true,
    value: {
      image: image.value,
      spacePreset: body.spacePreset,
      vlmInstruction: instruction.value,
    },
  };
}

/**
 * Validate a POST /api/diff request body. A missing HEAD is represented by
 * `imageA` and `sceneA` both being null/undefined.
 */
export function validateDiffRequest(
  body: unknown
): ValidationResult<DiffRequest> {
  if (!isRecord(body)) {
    return { ok: false, error: "request body must be a JSON object" };
  }
  const imageB = validateImage(body.imageB, "imageB");
  if (!imageB.ok) return imageB;
  if (!isSpacePreset(body.spacePreset)) {
    return {
      ok: false,
      error: "spacePreset must be one of desk, airbnb, workshop, retail",
    };
  }
  const instruction = validateInstruction(body.vlmInstruction);
  if (!instruction.ok) return instruction;
  if (instruction.value !== PRESETS[body.spacePreset].vlmInstruction) {
    return {
      ok: false,
      error: "vlmInstruction does not match spacePreset",
    };
  }

  const hasImageA = body.imageA !== null && body.imageA !== undefined;
  const hasSceneA = body.sceneA !== null && body.sceneA !== undefined;

  if (hasImageA !== hasSceneA) {
    return {
      ok: false,
      error: "imageA and sceneA must both be provided or both be null",
    };
  }

  let imageA: string | null = null;
  if (hasImageA) {
    const result = validateImage(body.imageA, "imageA");
    if (!result.ok) return result;
    imageA = result.value;
  }

  let sceneA: SceneJson | null = null;
  if (hasSceneA) {
    const sceneResult = validateSceneJson(body.sceneA);
    if (!sceneResult.ok) {
      return { ok: false, error: `sceneA: ${sceneResult.error}` };
    }
    sceneA = sceneResult.value;
  }

  return {
    ok: true,
    value: {
      imageA,
      sceneA,
      imageB: imageB.value,
      spacePreset: body.spacePreset,
      vlmInstruction: instruction.value,
    },
  };
}

/**
 * Accept both raw base64 and `data:image/...;base64,...` URL payloads.
 */
function stripDataUrl(image: string): string {
  const comma = image.indexOf(",");
  if (image.startsWith("data:") && comma !== -1) {
    return image.slice(comma + 1);
  }
  return image;
}
