# Requirements Document

## Introduction

gyt ("Git for Physical Spaces") is a browser-local spatial version control application built on Next.js App Router, TypeScript, and Tailwind CSS. It applies Git semantics — commit, diff, branch, log, blame — to physical environments captured through a device camera or uploaded images. All storage is browser-local via `isomorphic-git` + `@isomorphic-git/lightning-fs`. Gemini 2.5 Flash performs multimodal scene analysis. There is no database, no authentication, and no WebXR.

## Requirements

### 1. Space Repos & Presets

#### User Stories

- As a user, I want to create a new space repo by selecting one of four domain presets (desk, airbnb, workshop, retail) so the VLM receives domain-tuned instructions and my branch is named appropriately.
- As a user, I want each preset to supply a default branch name so my repo is semantically organized from the start.
- As a user, I want to name my space repo so I can distinguish multiple repos on the dashboard.

#### Acceptance Criteria

1. WHEN a user creates a new repo, the system SHALL present exactly four preset options: `desk`, `airbnb`, `workshop`, `retail`.
2. WHEN a user selects a preset, the system SHALL initialize an `isomorphic-git` repo at `/repos/<repoId>` with the preset's default branch: `main` for `desk`, `guest-ready` for `airbnb`, `shift-start` for `workshop`, `planogram-v1` for `retail`.
3. WHEN a user selects a preset, the system SHALL store a preset-specific VLM instruction string in `meta.json` that is sent as system context in every subsequent `/api/commit` and `/api/diff` call for that repo.
4. WHEN a repo is initialized, the system SHALL write `meta.json` with `{ spacePreset, displayName, createdAt }` and commit it as the initial commit.
5. WHEN the dashboard loads, the system SHALL list all repos stored in LightningFS with their display name, preset badge, branch name, and HEAD SHA (truncated to 7 characters).

#### Correctness Properties

- **P1.1 (Preset Exhaustiveness)**: For every repo `r` stored in LightningFS, `r.spacePreset` ∈ `{"desk", "airbnb", "workshop", "retail"}`.
- **P1.2 (Branch-Preset Bijection)**: The function `defaultBranch(preset)` is a pure bijection: each preset maps to exactly one branch name and no two presets share the same branch name.
- **P1.3 (Meta Determinism)**: `meta.json` serialized from the same input always produces the same byte sequence (sorted keys, 2-space indent).

---

### 2. Pre-Seeded Demo Repo

#### User Stories

- As a judge or desktop user without a camera, I want to load a one-click demo repo so I can explore the diff HUD and git log immediately without capturing any photos.
- As a demo viewer, I want the demo repo to contain at least two commits with real frames so `git diff` shows meaningful bounding-box changes.

#### Acceptance Criteria

1. WHEN the dashboard renders with no repos present, the system SHALL display a prominent "Load Demo — `airbnb-unit-4b`" button.
2. WHEN a user clicks the demo button, the system SHALL initialize a real `isomorphic-git` repo at `/repos/airbnb-unit-4b` with the `airbnb` preset and `guest-ready` branch.
3. WHEN the demo repo is initialized, the system SHALL programmatically create exactly two commits: a baseline commit with a bundled sample `frame.webp` and `scene.json`, and a second commit with a modified `scene.json` where at least one object has `status: "moved"` and one has `status: "missing"`.
4. WHEN the demo repo is loaded, the system SHALL navigate directly to the diff view for that repo so the user immediately sees the bounding-box HUD.
5. WHEN the demo repo already exists in LightningFS, re-clicking the demo button SHALL delete and re-initialize it (idempotent reset).

#### Correctness Properties

- **P2.1 (Demo Commit Count)**: After demo initialization, `git log` on `/repos/airbnb-unit-4b` returns exactly 2 commits.
- **P2.2 (Demo Diff Non-Empty)**: The diff between the two demo commits contains at least one object with `status !== "present"`.
- **P2.3 (Demo Idempotency)**: Calling the demo initializer twice in sequence always results in a repo with exactly 2 commits (no accumulation).

---

### 3. Commit Flow (git commit)

#### User Stories

- As a user, I want to capture a photo of my physical space (or upload an image on desktop) and commit it so the system records the current state with VLM-detected objects.
- As a user, I want the commit to store a compressed WebP frame so storage is efficient.
- As a user, I want each commit to have a human-readable message and an author tag so `git blame` is meaningful.

#### Acceptance Criteria

1. WHEN a user is in the commit view, the system SHALL show a live camera feed OR a `<DropZone>` fallback if `getUserMedia` is unavailable or denied.
2. WHEN a user triggers a capture, the system SHALL POST to `/api/commit` with the image (base64 WebP), the repo's `spacePreset`, and the preset's VLM instruction string.
3. WHEN `/api/commit` receives a request, it SHALL call Gemini 2.5 Flash with the image and return a valid `SceneJson` where all objects have `status: "present"` (first commit semantics) unless HEAD already exists.
4. WHEN the client receives a valid `SceneJson` response, it SHALL serialize it deterministically (alphabetically sorted keys, `objects` sorted by `id`, `bbox` rounded to 4 decimal places) and write `scene.json` and `frame.webp` to LightningFS.
5. WHEN files are written, the system SHALL stage both files and create a commit with message `snapshot(<spacePreset>): <ISO timestamp>` and author `{ name: "gyt", email: "gyt@local" }`.
6. WHEN the commit succeeds, the system SHALL update the dashboard HEAD SHA display without a full page reload.
7. IF the `/api/commit` call fails, the system SHALL display an inline error message and SHALL NOT create a partial commit.

#### Correctness Properties

- **P3.1 (Scene Determinism)**: For any two serializations of the same `SceneJson` value, `serializeScene(s1) === serializeScene(s2)` (byte-identical output).
- **P3.2 (BBox Bounds)**: For every committed `scene.json`, all `bbox` values satisfy `0 ≤ value ≤ 1`.
- **P3.3 (Commit Message Format)**: Every commit message matches the regex `/^snapshot\((desk|airbnb|workshop|retail)\): \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/`.
- **P3.4 (No Partial Commit)**: If file writes or the git commit operation throws, the working tree is restored to its pre-capture state.

---

### 4. Ghost-Aligned Diff HUD (git diff)

#### User Stories

- As a user, I want to see HEAD's frame overlaid at 30% opacity on the camera viewfinder so I can align my current camera angle with the previous capture before diffing.
- As a user, I want to see colored bounding boxes drawn on a canvas over the live feed showing which objects are added, missing, moved, or present.
- As a user, I want to see a unified terminal diff panel below (or beside) the viewfinder with `+`, `-`, `~` prefixed lines in semantic colors.
- As a user, I want to interactively check off resolved changes so I can track which differences I've addressed (like `git checkout -- <file>`).

#### Acceptance Criteria

1. WHEN a user opens the diff view for a repo with at least one commit, the system SHALL fetch HEAD's `frame.webp` from LightningFS and render it at 30% opacity over the live camera feed (or uploaded image).
2. WHEN a user triggers a diff, the system SHALL POST to `/api/diff` with Image A (HEAD `frame.webp` as base64), HEAD's `scene.json`, and Image B (current frame as base64).
3. WHEN `/api/diff` receives a request, it SHALL send all three inputs to Gemini 2.5 Flash in a single request and return a `SceneJson` with `status` fields reflecting the comparison result.
4. WHEN the diff result is received, the system SHALL draw bounding boxes on a `<HudOverlay>` canvas using the semantic diff color system: green 2px solid for `added`, red 2px dashed for `missing`, amber 2px solid for `moved`, white 1px solid for `present`.
5. WHEN the diff result is received, the system SHALL render a `<DiffPanel>` showing each changed object as a unified diff line prefixed with `+`, `-`, or `~` in the corresponding semantic color.
6. WHEN a user taps/clicks a bounding box or diff line, the system SHALL mark that item as "resolved" (visually dimmed) and track the resolved set in component state.
7. WHEN all changed objects are marked resolved, the system SHALL display a "working tree clean" terminal message.
8. WHEN the ghost overlay is visible, the system SHALL provide a `<GhostToggle>` button to show/hide it.
9. IF no HEAD commit exists, the system SHALL skip the ghost overlay and send only Image B to `/api/diff`.

#### Correctness Properties

- **P4.1 (Ghost Opacity)**: The ghost overlay element always has `opacity === 0.3` when visible (invariant enforced in component tests).
- **P4.2 (Color Mapping)**: For every object `o` in a diff result, the canvas stroke color equals `DIFF_COLORS[o.status]` (no fallback to an unmapped color).
- **P4.3 (ID Stability)**: Object `id` values in the diff response are a superset of `id` values in HEAD's `scene.json`; no existing ID is renamed.
- **P4.4 (Resolved Convergence)**: The "working tree clean" state is reached if and only if every object with `status !== "present"` is in the resolved set.

---

### 5. History, Branches & Proof (git log / git branch / .zip export)

#### User Stories

- As a user, I want to view the full commit history with SHA thumbnails and messages so I can review the timeline of my physical space.
- As a user, I want to switch between branches so I can compare different operational states of the same space.
- As a user, I want to export the entire `.git` repo as a `.zip` so I can share proof-of-state or run `git log` locally in a terminal.

#### Acceptance Criteria

1. WHEN a user opens the history view, the system SHALL list all commits on the current branch in reverse chronological order, each showing: 7-character SHA, commit message, ISO timestamp, and a thumbnail of `frame.webp` (if present).
2. WHEN a user selects a commit in history, the system SHALL display the full `scene.json` for that commit in a `<DiffPanel>` formatted as monospace JSON.
3. WHEN a user opens the branch selector, the system SHALL list all branches in the repo and highlight the current branch.
4. WHEN a user switches branches, the system SHALL check out that branch via `isomorphic-git` and update the viewfinder and history views to reflect the new HEAD.
5. WHEN a user clicks "Export .zip", the system SHALL use `jszip` to traverse the LightningFS `.git` directory for the repo, pack all objects and refs into a `.zip` file, and trigger a browser download named `<displayName>-<shortSHA>.zip`.
6. WHEN the downloaded `.zip` is extracted and `git log` is run against it in a local terminal, the output SHALL show the same commits visible in the gyt history view.

#### Correctness Properties

- **P5.1 (Log Order)**: Commits returned by the history view are strictly in reverse chronological order (each commit's `author.timestamp` ≥ the next commit's `author.timestamp`).
- **P5.2 (Branch Isolation)**: After switching to branch `B`, HEAD SHA equals the tip commit of `B` as recorded in LightningFS refs.
- **P5.3 (Export Integrity)**: The exported `.zip` contains a valid `.git` directory such that `git fsck` on the extracted repo reports no errors.
- **P5.4 (SHA Consistency)**: The 7-character SHA displayed in the UI for each commit is a prefix of the full 40-character SHA stored in the LightningFS object store.

---

### 6. HUD Design System Compliance

#### Acceptance Criteria

1. The system SHALL use the Neo-Brutalist / Terminal HUD aesthetic defined in `hud-design-system.md`: `#0D0D0D` canvas, `#1A1A1A` surface, `1px`/`2px` crisp borders, no rounded corners on structural chrome.
2. All data display elements (SHAs, branch names, commit messages, diff lines, `scene.json` viewer) SHALL use a monospace font stack: `"JetBrains Mono"`, `"Fira Code"`, `"Courier New"`, `monospace`.
3. The layout SHALL be mobile-first at 390px: viewfinder occupies 55–60% of viewport height, diff/log panel occupies 40–45%, scrollable.
4. On `md:` breakpoint (768px+), the layout SHALL shift to a two-column split: viewfinder left, diff/log panel right.
5. The `<CommitBar>` SHALL be absolutely positioned at the bottom of the viewfinder with `background: rgba(0,0,0,0.75)` and `backdrop-filter: blur(4px)`.
