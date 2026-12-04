import { serializeScene } from "./scene";
import type { SceneJson } from "@/types/scene";

export type SceneDiffKind = "add" | "remove" | "context";

export type SceneDiffLine = {
  kind: SceneDiffKind;
  text: string;
};

/** Minimal LCS line diff. Scenes are small, so the quadratic table is fine. */
export function diffLines(a: string[], b: string[]): SceneDiffLine[] {
  const m = a.length;
  const n = b.length;
  const lcs = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      lcs[i][j] =
        a[i] === b[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const result: SceneDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      result.push({ kind: "context", text: a[i] });
      i += 1;
      j += 1;
    } else if (i < m && (j === n || lcs[i + 1][j] >= lcs[i][j + 1])) {
      result.push({ kind: "remove", text: a[i] });
      i += 1;
    } else {
      result.push({ kind: "add", text: b[j] });
      j += 1;
    }
  }

  return result;
}

/** Unified line diff of the canonical scene.json documents. */
export function sceneUnifiedDiff(
  base: SceneJson,
  next: SceneJson
): SceneDiffLine[] {
  return diffLines(
    serializeScene(base).split("\n"),
    serializeScene(next).split("\n")
  );
}
