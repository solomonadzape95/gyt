import type { SceneJson, SceneObject } from "@/types/scene";

/**
 * Serialize a SceneJson to a deterministic JSON string.
 *
 * Rules (from spatial-git-contract.md):
 * 1. Top-level keys in alphabetical order: capturedAt, objects, spacePreset
 * 2. objects array sorted ascending by id using code-unit comparison
 * 3. Per-object keys in alphabetical order: bbox, id, label, status, zone
 * 4. bbox values rounded to 4 decimal places (Math.round(v * 10000) / 10000)
 *
 * Invariant: serializeScene(parseScene(serializeScene(x))) === serializeScene(x)
 */
export function serializeScene(scene: SceneJson): string {
  const sortedObjects: SceneObject[] = [...scene.objects]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((obj) => ({
      bbox: obj.bbox.map((v) => Math.round(v * 10000) / 10000) as [number, number, number, number],
      id: obj.id,
      label: obj.label,
      status: obj.status,
      zone: obj.zone,
    }));

  const sorted = {
    capturedAt: scene.capturedAt,
    objects: sortedObjects,
    spacePreset: scene.spacePreset,
  };

  return JSON.stringify(sorted, null, 2);
}

export function parseScene(raw: string): SceneJson {
  return JSON.parse(raw) as SceneJson;
}
