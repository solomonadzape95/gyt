# Spatial Git Contract — Frankenstein Engine Rules

## Storage Architecture

- **100% browser-local**. No server-side database, no auth layer, no cloud sync.
- Storage backend: `isomorphic-git` + `@isomorphic-git/lightning-fs`.
- Each physical space is a real Git repository mounted at `/repos/<repoId>` inside LightningFS.
- Every repo contains exactly three tracked files:
  - `scene.json` — structured object detections with normalized bounding boxes
  - `frame.webp` — the captured image for this commit
  - `meta.json` — repo-level metadata (spacePreset, display name, created date)

## scene.json Schema

```ts
type SceneJson = {
  spacePreset: "desk" | "airbnb" | "workshop" | "retail";
  capturedAt: string; // ISO 8601
  objects: Array<{
    id: string;        // stable across diffs, e.g. "obj_001"
    label: string;     // human-readable, e.g. "laptop"
    zone: string;      // spatial region, e.g. "top-left"
    status: "present" | "moved" | "added" | "missing";
    bbox: [number, number, number, number]; // normalized [x, y, w, h], all values 0–1
  }>;
};
```

## Determinism Requirements

`scene.json` MUST be serialized deterministically so `isomorphic-git` produces clean, readable unified diffs:

1. **Top-level keys** must be alphabetically sorted: `capturedAt`, `objects`, `spacePreset`.
2. **`objects` array** must be sorted ascending by `id`.
3. **Object keys** within each array element must be alphabetically sorted: `bbox`, `id`, `label`, `status`, `zone`.
4. Use `JSON.stringify(scene, null, 2)` with a custom replacer or a sort pass — never rely on insertion order.
5. `bbox` values must be rounded to 4 decimal places to suppress float noise between captures.

Violation of these rules produces noisy diffs and breaks the multimodal diff pipeline.

## Commit Convention

- Commit message format: `snapshot(<spacePreset>): <ISO timestamp>`
- Author: `{ name: "gyt", email: "gyt@local" }`
- One commit per capture; no amending, no rebasing.
- Branch: `main` only (no branching UI in v1).

## Multimodal Diff Rule — /api/diff

`/api/diff` MUST send all three inputs to Gemini 2.5 Flash in a single request:

1. **Image A** — `frame.webp` from HEAD commit (base64 or blob).
2. **HEAD scene.json** — parsed JSON for the HEAD commit.
3. **Image B** — the newly captured frame (base64 or blob).

Sending HEAD's `scene.json` alongside Image A is mandatory so Gemini can re-use existing `id` values when describing object movements rather than generating new IDs. The response must be a valid `SceneJson` with `status` fields set to `"present" | "moved" | "added" | "missing"`.

If HEAD does not exist (first commit), send only Image B; all objects get `status: "present"`.

## Hard Constraints

- **No database** (IndexedDB is acceptable only as LightningFS's internal storage layer).
- **No authentication**.
- **No WebXR** — the HUD is a 2D overlay on a `<canvas>` or absolutely positioned DOM elements, not an immersive AR session.
- **No server-side file storage** — `frame.webp` lives only inside LightningFS, never uploaded to a bucket.
