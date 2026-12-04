# Design Document

## Overview

gyt is a Next.js 14 App Router application. All Git operations run entirely in the browser using `isomorphic-git` and `@isomorphic-git/lightning-fs`. Two Next.js API routes (`/api/commit`, `/api/diff`) proxy requests to Gemini 2.5 Flash — the only server-side logic. The HUD follows the Neo-Brutalist / Terminal aesthetic defined in `hud-design-system.md`. The storage and diff contract follows `spatial-git-contract.md`.

---

## Architecture

### High-Level Component Map

```
Browser
├── LightningFS (IndexedDB-backed virtual filesystem)
│   └── /repos/<repoId>/
│       ├── .git/           (isomorphic-git object store)
│       ├── scene.json
│       ├── frame.webp
│       └── meta.json
│
├── Next.js App Router (client components)
│   ├── /                   → Dashboard (repo list, demo button)
│   ├── /space/[repoId]     → Commit + Diff HUD
│   └── /space/[repoId]/log → History + Branch + Export
│
└── Next.js API Routes (server, Node.js)
    ├── POST /api/commit     → Gemini 2.5 Flash scene detection
    └── POST /api/diff       → Gemini 2.5 Flash multimodal diff
```

### Data Flow — Commit

```
User captures frame
  → Client: compress to WebP, base64-encode
  → POST /api/commit { image, spacePreset, vlmInstruction }
  → Gemini 2.5 Flash → SceneJson (all status: "present")
  → Client: serializeScene() → deterministic JSON string
  → LightningFS: write scene.json + frame.webp
  → isomorphic-git: git add + git commit
  → Dashboard: re-read HEAD SHA, update UI
```

### Data Flow — Diff

```
User triggers diff
  → Client: read HEAD frame.webp + scene.json from LightningFS
  → Capture/upload current frame → compress to WebP
  → POST /api/diff { imageA, sceneA, imageB }
  → Gemini 2.5 Flash → SceneJson (status reflects changes)
  → Client: render HudOverlay (canvas bboxes) + DiffPanel (unified diff)
  → User resolves items → "working tree clean"
```

---

## Module Design

### `src/lib/fs.ts` — LightningFS Singleton

```ts
import LightningFS from "@isomorphic-git/lightning-fs";

let _fs: LightningFS | null = null;

export function getFS(): LightningFS {
  if (!_fs) _fs = new LightningFS("gyt");
  return _fs;
}

export function getRepoPath(repoId: string): string {
  return `/repos/${repoId}`;
}
```

**Contract**: `getFS()` is called only in browser context. All callers guard with `typeof window !== "undefined"`.

---

### `src/lib/git.ts` — isomorphic-git Wrapper

Key exported functions:

```ts
// Initialize a new repo with preset metadata
async function initRepo(repoId: string, preset: SpacePreset, displayName: string): Promise<void>

// Stage files and create a snapshot commit
async function commitSnapshot(repoId: string, scene: SceneJson, frameWebp: ArrayBuffer): Promise<string>
  // Returns the new commit SHA

// Read HEAD's scene.json and frame.webp
async function readHead(repoId: string): Promise<{ scene: SceneJson; frame: ArrayBuffer } | null>

// List all commits on the current branch (reverse chronological)
async function listCommits(repoId: string): Promise<CommitSummary[]>

// List all branches
async function listBranches(repoId: string): Promise<string[]>

// Switch branches
async function checkoutBranch(repoId: string, branch: string): Promise<void>

// Read a file at a specific commit SHA
async function readFileAtCommit(repoId: string, sha: string, filename: string): Promise<string>
```

All functions pass `fs: getFS()` and `dir: getRepoPath(repoId)` to every `git.*` call.

---

### `src/lib/scene.ts` — Deterministic Serialization

```ts
import type { SceneJson } from "@/types/scene";

// Serialize with sorted keys + sorted objects array
export function serializeScene(scene: SceneJson): string {
  const sorted: SceneJson = {
    capturedAt: scene.capturedAt,
    objects: [...scene.objects]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(obj => ({
        bbox: obj.bbox.map(v => Math.round(v * 10000) / 10000) as [number,number,number,number],
        id: obj.id,
        label: obj.label,
        status: obj.status,
        zone: obj.zone,
      })),
    spacePreset: scene.spacePreset,
  };
  return JSON.stringify(sorted, null, 2);
}

export function parseScene(raw: string): SceneJson {
  return JSON.parse(raw) as SceneJson;
}
```

**Invariant**: `serializeScene(parseScene(serializeScene(x))) === serializeScene(x)` for all valid `SceneJson`.

---

### `src/lib/presets.ts` — Preset Configuration

```ts
export const PRESETS = {
  desk: {
    label: "Desk",
    defaultBranch: "main",
    vlmInstruction: "Identify all objects on a personal desk workspace. Focus on electronics, stationery, and personal items. Use zones: top-left, top-right, center, bottom-left, bottom-right.",
  },
  airbnb: {
    label: "Airbnb",
    defaultBranch: "guest-ready",
    vlmInstruction: "Identify all furnishings and amenities in a short-term rental unit. Focus on furniture placement, linens, toiletries, and guest supplies. Use zones: bedroom, bathroom, kitchen, living-room, entryway.",
  },
  workshop: {
    label: "Workshop",
    defaultBranch: "shift-start",
    vlmInstruction: "Identify all tools, equipment, and materials in a workshop or makerspace. Focus on hand tools, power tools, raw materials, and safety equipment. Use zones: workbench, storage, floor, wall-mount.",
  },
  retail: {
    label: "Retail",
    defaultBranch: "planogram-v1",
    vlmInstruction: "Identify all products and fixtures in a retail space according to planogram standards. Focus on shelf placement, facing counts, signage, and stock levels. Use zones: shelf-1 through shelf-5, endcap, floor-display.",
  },
} as const satisfies Record<SpacePreset, PresetConfig>;
```

---

### `src/lib/imageUtils.ts` — Image Processing

```ts
// Compress any image to WebP at 0.85 quality using OffscreenCanvas
export async function compressToWebP(source: Blob | ImageBitmap | HTMLVideoElement): Promise<ArrayBuffer>

// Convert ArrayBuffer to base64 string for API transport
export function arrayBufferToBase64(buffer: ArrayBuffer): string

// Convert base64 to ArrayBuffer
export function base64ToArrayBuffer(b64: string): ArrayBuffer
```

Uses `OffscreenCanvas` with `.convertToBlob({ type: "image/webp", quality: 0.85 })`. Falls back to regular `<canvas>` if `OffscreenCanvas` is unavailable.

---

### `src/lib/demoRepo.ts` — Demo Repo Seeder

```ts
export async function seedDemoRepo(): Promise<void>
```

Procedure:
1. Delete `/repos/airbnb-unit-4b` from LightningFS if it exists.
2. Call `initRepo("airbnb-unit-4b", "airbnb", "Airbnb Unit 4B")`.
3. Import bundled `demo/frame-baseline.webp` (Next.js static asset) and `demo/scene-baseline.json`.
4. Call `commitSnapshot` to create commit 1.
5. Import `demo/frame-changed.webp` and `demo/scene-changed.json` (at least one `moved`, one `missing`).
6. Call `commitSnapshot` to create commit 2.
7. Navigate to `/space/airbnb-unit-4b`.

Demo assets are bundled as Next.js static files under `public/demo/` and fetched via `fetch("/demo/...")` at runtime.

---

### `src/lib/zipExport.ts` — Repo Export

```ts
import JSZip from "jszip";

export async function exportRepoAsZip(repoId: string, displayName: string, shortSha: string): Promise<void>
```

Procedure:
1. Walk the LightningFS directory tree at `/repos/<repoId>/.git` recursively.
2. Add each file to a `JSZip` instance preserving relative paths.
3. Generate a `Blob` with `zip.generateAsync({ type: "blob" })`.
4. Trigger download via a temporary `<a>` element with `href: URL.createObjectURL(blob)` and `download: "<displayName>-<shortSha>.zip"`.

---

## Data Models

### `SpacePreset`

```ts
export type SpacePreset = "desk" | "airbnb" | "workshop" | "retail";
```

The four domain presets. Each maps to a unique default branch name and a VLM instruction string via `PRESETS` in `src/lib/presets.ts`.

### `ObjectStatus`

```ts
export type ObjectStatus = "present" | "moved" | "added" | "missing";
```

Reflects the diff result for each detected object. `present` = unchanged; `moved` = repositioned; `added` = new object not in HEAD; `missing` = in HEAD but absent now.

### `SceneObject`

```ts
export type SceneObject = {
  id: string;       // stable across diffs, e.g. "obj_001"
  label: string;    // human-readable, e.g. "laptop"
  zone: string;     // spatial region, e.g. "top-left"
  status: ObjectStatus;
  bbox: [number, number, number, number]; // normalized [x, y, w, h], all values 0–1
};
```

**Validation rules**:
- `id` must be non-empty and stable across commits for the same physical object.
- All four `bbox` values must satisfy `0 ≤ value ≤ 1`, rounded to 4 decimal places.
- `status` must be one of the four `ObjectStatus` literals.

### `SceneJson`

```ts
export type SceneJson = {
  spacePreset: SpacePreset;
  capturedAt: string;    // ISO 8601
  objects: SceneObject[];
};
```

The root document written as `scene.json` on every commit. Must be serialized deterministically via `serializeScene()` — top-level keys alphabetically sorted, `objects` sorted by `id`, object keys alphabetically sorted.

### `RepoMeta`

```ts
export type RepoMeta = {
  repoId: string;
  displayName: string;
  spacePreset: SpacePreset;
  createdAt: string;    // ISO 8601
};
```

Written as `meta.json` on repo initialization and included in the initial commit. `repoId` matches the directory name under `/repos/`.

### `CommitSummary`

```ts
export type CommitSummary = {
  sha: string;        // full 40-character SHA
  message: string;    // commit message, format: snapshot(<preset>): <ISO timestamp>
  timestamp: number;  // Unix epoch seconds (author.timestamp)
  hasFrame: boolean;  // true if frame.webp is present in that commit's tree
};
```

Returned by `listCommits()`. The UI truncates `sha` to 7 characters for display.

### `PresetConfig`

```ts
type PresetConfig = {
  label: string;          // display label, e.g. "Desk"
  defaultBranch: string;  // e.g. "main", "guest-ready"
  vlmInstruction: string; // system prompt sent to Gemini for this preset
};
```

The value type for each entry in the `PRESETS` map in `src/lib/presets.ts`.

---

## Components and Interfaces

### UI Components

#### `<HudOverlay>` — `src/components/HudOverlay.tsx`

```ts
interface HudOverlayProps {
  objects: SceneObject[];
  viewfinderDimensions: { width: number; height: number };
  onObjectClick?: (id: string) => void;
}
```

Absolutely positioned canvas rendering bounding boxes with the semantic diff color system. Click handler maps pointer coordinates to bbox and fires `onObjectClick(id)`.

#### `<ViewfinderPane>` — `src/components/ViewfinderPane.tsx`

```ts
interface ViewfinderPaneProps {
  repoId: string;
  mode: "commit" | "diff";
  onFrameCapture: (frame: ArrayBuffer) => void;
}
```

Hosts the live camera feed (or `<DropZone>` fallback). In `diff` mode renders HEAD `frame.webp` at 30% opacity as the ghost overlay. Contains `<GhostToggle>` and the capture button.

#### `<DiffPanel>` — `src/components/DiffPanel.tsx`

```ts
interface DiffPanelProps {
  objects: SceneObject[];
  resolvedIds: Set<string>;
  onResolve: (id: string) => void;
}
```

Scrollable `<pre>` block rendering each changed object as a unified diff line (`+`/`-`/`~` prefixed). Clicking a line calls `onResolve(id)`. Renders `"$ working tree clean"` when all changed objects are resolved.

#### `<CommitBar>` — `src/components/CommitBar.tsx`

Absolutely positioned toolbar at the bottom of the viewfinder. Displays branch name, 7-char HEAD SHA, and the primary capture/commit action button. No explicit props interface beyond internal repo state consumed via context or parent.

#### `<GhostToggle>` — `src/components/GhostToggle.tsx`

```ts
interface GhostToggleProps {
  visible: boolean;
  onToggle: () => void;
}
```

Button in the top-right corner of `<ViewfinderPane>` that shows/hides the 30%-opacity ghost overlay.

#### `<DropZone>` — `src/components/DropZone.tsx`

```ts
interface DropZoneProps {
  onFile: (file: File) => void;
  accept?: string; // defaults to "image/webp,image/jpeg,image/png"
}
```

Desktop fallback rendered when `getUserMedia` is unavailable. Styled as a dashed drop-zone with label `"DROP FRAME OR CLICK TO UPLOAD"`.

---

### Lib Module Interfaces

#### `src/lib/fs.ts`

```ts
export function getFS(): LightningFS;
export function getRepoPath(repoId: string): string;
```

#### `src/lib/git.ts`

```ts
export async function initRepo(repoId: string, preset: SpacePreset, displayName: string): Promise<void>;
export async function commitSnapshot(repoId: string, scene: SceneJson, frameWebp: ArrayBuffer): Promise<string>;
export async function readHead(repoId: string): Promise<{ scene: SceneJson; frame: ArrayBuffer } | null>;
export async function listCommits(repoId: string): Promise<CommitSummary[]>;
export async function listBranches(repoId: string): Promise<string[]>;
export async function checkoutBranch(repoId: string, branch: string): Promise<void>;
export async function readFileAtCommit(repoId: string, sha: string, filename: string): Promise<string>;
```

#### `src/lib/scene.ts`

```ts
export function serializeScene(scene: SceneJson): string;
export function parseScene(raw: string): SceneJson;
```

#### `src/lib/presets.ts`

```ts
export const PRESETS: Record<SpacePreset, PresetConfig>;
```

#### `src/lib/imageUtils.ts`

```ts
export async function compressToWebP(source: Blob | ImageBitmap | HTMLVideoElement): Promise<ArrayBuffer>;
export function arrayBufferToBase64(buffer: ArrayBuffer): string;
export function base64ToArrayBuffer(b64: string): ArrayBuffer;
```

#### `src/lib/demoRepo.ts`

```ts
export async function seedDemoRepo(): Promise<void>;
```

#### `src/lib/zipExport.ts`

```ts
export async function exportRepoAsZip(repoId: string, displayName: string, shortSha: string): Promise<void>;
```

---

## API Routes

### `POST /api/commit`

**Request body**:
```ts
{
  image: string;          // base64 WebP
  spacePreset: SpacePreset;
  vlmInstruction: string;
}
```

**Gemini prompt structure**:
- System: `vlmInstruction`
- User parts: `[{ inlineData: { mimeType: "image/webp", data: image } }, { text: "Return a valid SceneJson JSON object. All objects are status: 'present'. Respond with JSON only." }]`

**Response**: `SceneJson` (validated against the schema before returning; 400 on parse failure).

---

### `POST /api/diff`

**Request body**:
```ts
{
  imageA: string;         // base64 WebP — HEAD frame
  sceneA: SceneJson;      // HEAD scene.json
  imageB: string;         // base64 WebP — current frame
  spacePreset: SpacePreset;
  vlmInstruction: string;
}
```

**Gemini prompt structure**:
- System: `vlmInstruction`
- User parts:
  ```
  [
    { inlineData: { mimeType: "image/webp", data: imageA } },
    { text: "This is the BEFORE image. The existing object IDs are:\n<JSON of sceneA.objects>" },
    { inlineData: { mimeType: "image/webp", data: imageB } },
    { text: "This is the AFTER image. Return a SceneJson where existing IDs are preserved. Set status to 'present', 'moved', 'added', or 'missing'. Respond with JSON only." }
  ]
  ```

**Response**: `SceneJson` (validated; 400 on failure).

**Edge case**: If `imageA` is null (no HEAD), the route skips Image A and sceneA, sends only Image B, and returns all objects as `status: "present"`.

---

## UI Components

### `<ViewfinderPane>` — `src/components/ViewfinderPane.tsx`

Props:
```ts
{
  repoId: string;
  mode: "commit" | "diff";
  onFrameCapture: (frame: ArrayBuffer) => void;
}
```

Behavior:
- Attempts `getUserMedia({ video: { facingMode: "environment" } })`.
- On failure: renders `<DropZone>`.
- In `diff` mode: fetches HEAD `frame.webp`, renders at 30% opacity above the video element as a positioned `<img>`.
- `<GhostToggle>` button in top-right corner toggles ghost visibility.
- Capture button triggers `compressToWebP(videoElement)` and calls `onFrameCapture`.

---

### `<HudOverlay>` — `src/components/HudOverlay.tsx`

Props:
```ts
{
  objects: SceneObject[];
  viewfinderDimensions: { width: number; height: number };
}
```

Behavior:
- Absolutely positioned `<canvas>` matching viewfinder dimensions.
- On each render, clears canvas and draws bounding boxes:
  - `added`: `strokeStyle = "#22C55E"`, `lineWidth = 2`, solid
  - `missing`: `strokeStyle = "#EF4444"`, `lineWidth = 2`, `setLineDash([6, 4])`
  - `moved`: `strokeStyle = "#F59E0B"`, `lineWidth = 2`, solid
  - `present`: `strokeStyle = "#E5E5E5"`, `lineWidth = 1`, solid
- Draws label text above each box in the matching color, monospace font.
- Click handler maps pointer coordinates to bbox, fires `onObjectClick(id)`.

---

### `<DiffPanel>` — `src/components/DiffPanel.tsx`

Props:
```ts
{
  objects: SceneObject[];
  resolvedIds: Set<string>;
  onResolve: (id: string) => void;
}
```

Behavior:
- Renders a scrollable `<pre>` block with `font-family: monospace`, `line-height: 1.35`.
- Each non-present object rendered as: `[symbol] [id] [label] @ [zone] bbox:[x,y,w,h]`
- Clicking a line calls `onResolve(id)` and visually dims the line (`opacity: 0.4`).
- When `resolvedIds.size === changedCount`, renders `"$ working tree clean"` in green.

---

### `<CommitBar>` — `src/components/CommitBar.tsx`

Absolutely positioned at bottom of viewfinder. Contains:
- Branch name (monospace, `--color-muted`)
- HEAD SHA truncated to 7 chars (monospace, `--color-sha`)
- Capture / Commit button (primary action)

---

### Dashboard — `src/app/page.tsx`

- Lists all repos from LightningFS on mount via `useEffect`.
- Shows "LOAD DEMO — airbnb-unit-4b" button when no repos exist (or always, secondary position when repos exist).
- Each repo card shows: display name, preset badge, branch name, 7-char SHA, last commit timestamp.
- "New Space" button opens a modal for preset selection and display name entry.

---

## Type Definitions — `src/types/`

### `src/types/scene.ts`
```ts
export type SpacePreset = "desk" | "airbnb" | "workshop" | "retail";
export type ObjectStatus = "present" | "moved" | "added" | "missing";

export type SceneObject = {
  id: string;
  label: string;
  zone: string;
  status: ObjectStatus;
  bbox: [number, number, number, number];
};

export type SceneJson = {
  spacePreset: SpacePreset;
  capturedAt: string;
  objects: SceneObject[];
};
```

### `src/types/repo.ts`
```ts
export type RepoMeta = {
  repoId: string;
  displayName: string;
  spacePreset: SpacePreset;
  createdAt: string;
};

export type CommitSummary = {
  sha: string;
  message: string;
  timestamp: number;
  hasFrame: boolean;
};
```

---

## Tailwind Configuration

`tailwind.config.ts` extends the default theme with:
```ts
extend: {
  colors: {
    canvas:  "#0D0D0D",
    surface: "#1A1A1A",
    border:  "#2E2E2E",
    text:    "#E5E5E5",
    muted:   "#6B7280",
    sha:     "#888888",
    added:   "#22C55E",
    missing: "#EF4444",
    moved:   "#F59E0B",
  },
  fontFamily: {
    mono: ['"JetBrains Mono"', '"Fira Code"', '"Courier New"', "monospace"],
  },
}
```

---

## File Structure

```
gyt/
├── public/
│   └── demo/
│       ├── frame-baseline.webp
│       ├── scene-baseline.json
│       ├── frame-changed.webp
│       └── scene-changed.json
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                    (Dashboard)
│   │   ├── space/
│   │   │   └── [repoId]/
│   │   │       ├── page.tsx            (Commit + Diff HUD)
│   │   │       └── log/
│   │   │           └── page.tsx        (History + Branches + Export)
│   │   └── api/
│   │       ├── commit/
│   │       │   └── route.ts
│   │       └── diff/
│   │           └── route.ts
│   ├── components/
│   │   ├── HudOverlay.tsx
│   │   ├── ViewfinderPane.tsx
│   │   ├── DiffPanel.tsx
│   │   ├── CommitBar.tsx
│   │   ├── GhostToggle.tsx
│   │   └── DropZone.tsx
│   ├── lib/
│   │   ├── fs.ts
│   │   ├── git.ts
│   │   ├── scene.ts
│   │   ├── presets.ts
│   │   ├── imageUtils.ts
│   │   ├── demoRepo.ts
│   │   └── zipExport.ts
│   └── types/
│       ├── scene.ts
│       └── repo.ts
├── tailwind.config.ts
└── next.config.ts
```

---

## Property-Based Testing Strategy

Each correctness property maps to a test file under `src/__tests__/`:

| Property | Test file | Generator |
|---|---|---|
| P1.1 Preset Exhaustiveness | `presets.test.ts` | Enumerate all presets |
| P1.2 Branch-Preset Bijection | `presets.test.ts` | Check bijectivity |
| P1.3 Meta Determinism | `scene.test.ts` | Arbitrary `RepoMeta` |
| P2.1 Demo Commit Count | `demoRepo.test.ts` | Integration test |
| P2.3 Demo Idempotency | `demoRepo.test.ts` | Run seeder twice |
| P3.1 Scene Determinism | `scene.test.ts` | fast-check `SceneJson` |
| P3.2 BBox Bounds | `scene.test.ts` | fast-check floats |
| P3.3 Commit Message Format | `git.test.ts` | fast-check preset × timestamp |
| P4.1 Ghost Opacity | `ViewfinderPane.test.tsx` | React Testing Library |
| P4.2 Color Mapping | `HudOverlay.test.tsx` | Enumerate statuses |
| P4.3 ID Stability | `diff.test.ts` | fast-check SceneJson pair |
| P4.4 Resolved Convergence | `DiffPanel.test.tsx` | fast-check resolved set |
| P5.1 Log Order | `git.test.ts` | fast-check commit sequence |
| P5.4 SHA Consistency | `git.test.ts` | Integration test |

PBT framework: `fast-check`. Component tests: `@testing-library/react` + `vitest`.
