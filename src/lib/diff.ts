import type { ObjectStatus, SceneObject } from "@/types/scene";

/** Semantic colors from hud-design-system.md. */
export const DIFF_COLORS: Record<ObjectStatus, string> = {
  added: "#22C55E",
  missing: "#EF4444",
  moved: "#F59E0B",
  present: "#E5E5E5",
};

/** Unified-diff prefix symbols. `present` has no line. */
export const DIFF_SYMBOLS: Record<ObjectStatus, "+" | "-" | "~" | " "> = {
  added: "+",
  missing: "-",
  moved: "~",
  present: " ",
};

/** Border weight per status (2px for changed, 1px for present). */
export const DIFF_LINE_WIDTHS: Record<ObjectStatus, number> = {
  added: 2,
  missing: 2,
  moved: 2,
  present: 1,
};

/** Dash pattern for missing objects; empty for every other status. */
export const DIFF_DASHES: Record<ObjectStatus, number[]> = {
  added: [],
  missing: [6, 4],
  moved: [],
  present: [],
};

export function isChanged(object: SceneObject): boolean {
  return object.status !== "present";
}

export function changedObjects(objects: SceneObject[]): SceneObject[] {
  return objects.filter(isChanged);
}

/**
 * P4.4 — resolved convergence.
 * True iff every non-present object id is in the resolved set.
 */
export function isWorkingTreeClean(
  objects: SceneObject[],
  resolvedIds: Set<string>
): boolean {
  return changedObjects(objects).every((object) =>
    resolvedIds.has(object.id)
  );
}

/** Human-readable bbox, rounded for stable display. */
export function formatBbox(bbox: SceneObject["bbox"]): string {
  return `[${bbox.map((v) => Number(v.toFixed(4))).join(",")}]`;
}
