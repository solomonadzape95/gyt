# Implementation Plan

## Task Dependency Graph

```
Task 1 (Types & Presets)
  └── Task 2 (LightningFS + isomorphic-git Wrapper)
        ├── Task 3 (VLM API Routes)
        │     └── Task 4 (Commit Flow)
        │           └── Task 5 (Ghost-Aligned Diff HUD)
        │                 └── Task 7 (Interactive Patch Checklist)
        └── Task 6 (History, Branches & Log View)
              └── Task 8 (Zip Export)
Task 1 ──────────────────────── Task 9 (Tailwind Design System)
                                   └── (applies to Tasks 4–8 UI work)
Task 2 + Task 3 + Task 9 ─────── Task 10 (Pre-Seeded Demo Repo)
```

---

- [x] Task 1: Core Types, Presets & Project Scaffold

  Build the TypeScript type foundation and preset configuration that every subsequent module depends on. Initialize the Next.js project with the correct dependencies.

  - [x] 1.1 Initialize Next.js 14 App Router project with TypeScript, Tailwind CSS, ESLint. Install dependencies: `isomorphic-git`, `@isomorphic-git/lightning-fs`, `@google/generative-ai`, `jszip`, `fast-check`.
  - [x] 1.2 Create `src/types/scene.ts` defining `SpacePreset`, `ObjectStatus`, `SceneObject`, `SceneJson`.
  - [x] 1.3 Create `src/types/repo.ts` defining `RepoMeta`, `CommitSummary`, `PresetConfig`.
  - [x] 1.4 Create `src/lib/presets.ts` exporting the `PRESETS` constant with all four entries (`desk`, `airbnb`, `workshop`, `retail`), each with `label`, `defaultBranch`, and `vlmInstruction`.
  - [x] 1.5 Create `src/lib/scene.ts` with `serializeScene(scene: SceneJson): string` and `parseScene(raw: string): SceneJson`. Enforce: alphabetically sorted top-level keys, `objects` sorted by `id`, per-object keys alphabetically sorted, `bbox` values rounded to 4 decimal places.
  - [x] 1.6 Write property-based tests in `src/__tests__/scene.test.ts` using `fast-check` covering P3.1 (Scene Determinism) and P3.2 (BBox Bounds). Tests must pass before Task 2 begins.
  - [x] 1.7 Write unit tests in `src/__tests__/presets.test.ts` covering P1.1 (Preset Exhaustiveness) and P1.2 (Branch-Preset Bijection).

---

- [x] Task 2: LightningFS Singleton & isomorphic-git Wrapper

  Build the browser-local Git layer that all other modules use. No UI; pure library code.

  - [x] 2.1 Create `src/lib/fs.ts` with `getFS(): LightningFS` singleton (guarded for browser-only execution) and `getRepoPath(repoId: string): string`.
  - [x] 2.2 Create `src/lib/git.ts` and implement `initRepo(repoId, preset, displayName)`: initialize git repo at `/repos/<repoId>`, write `meta.json` (sorted keys), `git add`, `git commit` with message `snapshot(<preset>): <ISO>` and author `{ name: "gyt", email: "gyt@local" }`.
  - [x] 2.3 Implement `commitSnapshot(repoId, scene, frameWebp)` in `git.ts`: write `scene.json` (via `serializeScene`), write `frame.webp`, `git add` both, `git commit`, return SHA.
  - [x] 2.4 Implement `readHead(repoId)` in `git.ts`: resolve HEAD, read `scene.json` and `frame.webp` from the working tree; return `null` if no commits.
  - [x] 2.5 Implement `listCommits(repoId)` in `git.ts`: walk commits with `git.log`, return `CommitSummary[]` in reverse chronological order.
  - [x] 2.6 Implement `listBranches(repoId)`, `checkoutBranch(repoId, branch)`, and `readFileAtCommit(repoId, sha, filename)` in `git.ts`.
  - [x] 2.7 Write integration tests in `src/__tests__/git.test.ts` using an in-memory LightningFS instance covering P3.3 (Commit Message Format), P5.1 (Log Order), and P5.4 (SHA Consistency).

---

- [x] Task 3: VLM API Routes (`/api/commit` and `/api/diff`)

  Implement the two Next.js API routes that proxy to Gemini 2.5 Flash. These are the only server-side files in the project.

  - [x] 3.1 Create `src/app/api/commit/route.ts`. Parse and validate the request body (`image`, `spacePreset`, `vlmInstruction`). Call `@google/generative-ai` with `gemini-2.5-flash`, passing `vlmInstruction` as system instruction and the base64 WebP image as an inline part. Parse and validate the JSON response against `SceneJson`. Return 400 on schema failure.
  - [x] 3.2 Create `src/app/api/diff/route.ts`. Parse and validate request body (`imageA`, `sceneA`, `imageB`, `spacePreset`, `vlmInstruction`). Build the multi-part Gemini prompt: Image A part, sceneA object IDs as text, Image B part, instruction to preserve IDs and set status fields. Return validated `SceneJson`. Handle the no-HEAD edge case (null `imageA`/`sceneA`): send only Image B.
  - [x] 3.3 Add `GEMINI_API_KEY` to `.env.local` (document in `.env.example`). Read it via `process.env.GEMINI_API_KEY` in both routes; return 500 if missing.
  - [x] 3.4 Write request/response schema validators as pure functions in `src/lib/validateScene.ts`, reusable by both routes. Test validators in `src/__tests__/validateScene.test.ts`.

---

- [x] Task 4: Commit Flow UI (`git commit`)

  Build the full capture-to-commit user journey, connecting the camera/upload UI to the API route and git layer.

  - [x] 4.1 Create `src/lib/imageUtils.ts` with `compressToWebP(source)`, `arrayBufferToBase64(buffer)`, and `base64ToArrayBuffer(b64)`. Use `OffscreenCanvas` with `.convertToBlob({ type: "image/webp", quality: 0.85 })`; fall back to `<canvas>` if unavailable.
  - [x] 4.2 Create `src/components/DropZone.tsx`: dashed-border file upload styled to design system spec. Accepts `image/webp`, `image/jpeg`, `image/png`; converts non-WebP inputs to WebP via `compressToWebP` before passing to parent.
  - [x] 4.3 Create `src/components/ViewfinderPane.tsx` for `mode="commit"`: attempt `getUserMedia`, fall back to `<DropZone>`. Expose capture button that calls `compressToWebP(videoElement)` and fires `onFrameCapture`.
  - [x] 4.4 Create `src/components/CommitBar.tsx`: absolutely positioned at bottom, shows branch name, 7-char SHA, and primary capture/commit action button with the design system styling.
  - [x] 4.5 Create `src/app/space/[repoId]/page.tsx` commit mode: wire `ViewfinderPane` capture → POST `/api/commit` → `commitSnapshot` → update CommitBar SHA display. Show inline error on API or git failure without creating a partial commit (P3.4).
  - [x] 4.6 Create `src/app/page.tsx` dashboard: list repos from LightningFS, show "New Space" button that opens a modal with preset selector and display name input, calls `initRepo` on submit.
  - [x] 4.7 Write a component test for the commit flow covering P3.4 (No Partial Commit): simulate an API failure and assert no git commit was created.

---

- [x] Task 5: Ghost-Aligned Diff HUD (`git diff` — Visual Layer)

  Build the visual diff layer: ghost overlay, bounding-box canvas, and the connection to `/api/diff`.

  - [x] 5.1 Extend `ViewfinderPane.tsx` for `mode="diff"`: fetch HEAD `frame.webp` from LightningFS, render as `<img>` at `opacity: 0.3` over the video feed. Add `<GhostToggle>` button to toggle visibility.
  - [x] 5.2 Create `src/components/GhostToggle.tsx`: a small monospace button labeled "GHOST ON / OFF", toggles the overlay. Write a component test asserting the overlay's opacity is exactly 0.3 when visible (P4.1).
  - [x] 5.3 Create `src/components/HudOverlay.tsx`: absolutely-positioned `<canvas>` over the viewfinder. Accepts `objects: SceneObject[]`. On each render, draws bounding boxes with the semantic color/dash rules (P4.2). Draws label text above each box. Fires `onObjectClick(id)` on pointer events.
  - [x] 5.4 Wire diff trigger in `src/app/space/[repoId]/page.tsx`: on "Diff" button press, read HEAD scene + frame, POST to `/api/diff` with current frame, receive `SceneJson`, pass objects to `HudOverlay`.
  - [x] 5.5 Write a unit test for `HudOverlay` covering P4.2 (Color Mapping): for each of the four statuses, assert the canvas `strokeStyle` matches the design system constant.

---

- [x] Task 6: History & Branch View (`git log` / `git branch`)

  Build the commit history timeline and branch switching UI.

  - [x] 6.1 Create `src/app/space/[repoId]/log/page.tsx`: on mount, call `listCommits(repoId)` and render reverse-chronological list. Each entry shows 7-char SHA (monospace, `--color-sha`), commit message, ISO timestamp, and frame thumbnail (`<img>` from LightningFS blob URL).
  - [x] 6.2 Add commit detail view: clicking a commit calls `readFileAtCommit(repoId, sha, "scene.json")` and displays the parsed JSON in a `<DiffPanel>` formatted as pretty-printed monospace JSON (read-only mode).
  - [x] 6.3 Add branch selector panel: call `listBranches(repoId)`, display as a monospace list with the current branch highlighted. Clicking a branch calls `checkoutBranch(repoId, branch)` and refreshes the history list and CommitBar.
  - [x] 6.4 Write a test covering P5.2 (Branch Isolation): after `checkoutBranch`, assert HEAD SHA matches the expected branch tip from LightningFS refs.

---

- [x] Task 7: Interactive Patch Checklist (`git checkout -- space`)

  Complete the diff HUD with the unified diff panel and interactive resolve flow.

  - [x] 7.1 Create `src/components/DiffPanel.tsx`: scrollable `<pre>` block with `font-family: monospace`, `line-height: 1.35`. Renders each non-present object as `[symbol] [id] [label] @ [zone]  bbox:[x,y,w,h]` in the semantic color. Clicking a line calls `onResolve(id)` and dims the line to `opacity: 0.4`.
  - [x] 7.2 Add resolved state management in `src/app/space/[repoId]/page.tsx`: maintain `resolvedIds: Set<string>` in `useState`. Pass to both `HudOverlay` (dims resolved boxes) and `DiffPanel`.
  - [x] 7.3 Implement "working tree clean" display: when `resolvedIds.size === changedObjects.length`, show `"$ working tree clean"` in `--color-added` green at the bottom of `DiffPanel`.
  - [x] 7.4 Sync `HudOverlay` clicks with `DiffPanel` resolves: clicking a bounding box marks the same ID as resolved in the shared state.
  - [x] 7.5 Write property-based tests covering P4.3 (ID Stability) and P4.4 (Resolved Convergence) using `fast-check`.

---

- [x] Task 8: Zip Export (`jszip`)

  Build the repo export feature so users can download a real `.git` directory.

  - [x] 8.1 Create `src/lib/zipExport.ts` with `exportRepoAsZip(repoId, displayName, shortSha)`. Walk the LightningFS `.git` directory tree recursively using `fs.promises.readdir` and `fs.promises.readFile`. Add each file to a `JSZip` instance with its relative path preserved.
  - [x] 8.2 Generate the zip blob with `zip.generateAsync({ type: "blob" })` and trigger a download via a temporary `<a>` element.
  - [x] 8.3 Add an "Export .zip" button to the history/log page, wired to `exportRepoAsZip`.
  - [x] 8.4 Write a test covering P5.3 (Export Integrity): seed a minimal in-memory repo, call the export, unzip the blob, and verify the `.git/HEAD` file and at least one pack object are present.

---

- [x] Task 9: Tailwind Design System & Global Styles

  Apply the full Neo-Brutalist / Terminal HUD design system across all components.

  - [x] 9.1 Configure `tailwind.config.ts`: extend colors (`canvas`, `surface`, `border`, `text`, `muted`, `sha`, `added`, `missing`, `moved`), extend `fontFamily.mono` with the full stack.
  - [x] 9.2 Create `src/app/globals.css`: define CSS custom properties (`--color-canvas` through `--color-moved`), set `body { background: var(--color-canvas); color: var(--color-text); font-family: var(--font-mono); }`.
  - [x] 9.3 Apply design system to all components from Tasks 4–7: `#0D0D0D` backgrounds, `1px`/`2px` crisp borders, no `rounded-*` on structural chrome, monospace font for all data display elements.
  - [x] 9.4 Implement mobile-first layout in `src/app/space/[repoId]/page.tsx`: viewfinder 55–60% viewport height, diff panel 40–45%, scrollable. Add `md:` two-column split.
  - [x] 9.5 Style `CommitBar` with `position: absolute`, `bottom: 0`, `background: rgba(0,0,0,0.75)`, `backdropFilter: blur(4px)`.
  - [x] 9.6 Style `DropZone` with dashed border in `--color-border`, uppercase monospace label `"DROP FRAME OR CLICK TO UPLOAD"`.

---

- [x] Task 10: Pre-Seeded Demo Repo & End-to-End Verification

  Build the demo repo seeder and perform final integration verification. This task is last because it exercises every other module end-to-end.

  - [x] 10.1 Produce two pairs of demo assets: `public/demo/frame-baseline.webp` + `public/demo/scene-baseline.json` (5–8 objects, all `status: "present"`) and `public/demo/frame-changed.webp` + `public/demo/scene-changed.json` (same IDs, at least one `status: "moved"`, one `status: "missing"`). Assets may be real photographs or synthetically generated; they must pass `serializeScene` determinism validation.
  - [x] 10.2 Create `src/lib/demoRepo.ts` with `seedDemoRepo()`: delete `/repos/airbnb-unit-4b` if present, call `initRepo`, fetch assets via `fetch("/demo/...")`, call `commitSnapshot` twice, navigate to `/space/airbnb-unit-4b`.
  - [x] 10.3 Add the "LOAD DEMO — airbnb-unit-4b" button to the dashboard (`src/app/page.tsx`), always visible (primary position when no repos; secondary when repos exist). Wire to `seedDemoRepo()`.
  - [x] 10.4 Write integration tests covering P2.1 (Demo Commit Count), P2.2 (Demo Diff Non-Empty), and P2.3 (Demo Idempotency).
  - [x] 10.5 Manual end-to-end verification checklist:
    - [x] Load demo → history shows 2 commits with thumbnails
    - [x] Diff view shows at least one `moved` and one `missing` bounding box
    - [x] Export `.zip` → unzip locally → `git log` shows 2 commits
    - [x] Camera capture on mobile → commit → diff HUD shows ghost overlay at 30%
    - [x] All 4 presets create repos with correct branch names
    - [x] "working tree clean" appears after resolving all diff items
