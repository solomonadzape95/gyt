# HUD Design System — Neo-Brutalist Terminal Aesthetic

## Visual Language

The gyt interface is a high-contrast, tactile **Neo-Brutalist / Terminal HUD**. It should feel like a cold, precise instrument — not a consumer app.

- **Canvas**: Dark charcoal/obsidian background. Recommended base: `#0D0D0D` or `#111111`.
- **Borders**: Crisp `1px` or `2px` solid lines. No rounded corners on structural chrome. No shadows, no blur effects on UI surfaces.
- **Typography**:
  - Monospace everywhere data is displayed: SHAs, branch names, commit messages, unified diffs, bounding box coordinates.
  - Recommended fonts (in priority order): `"JetBrains Mono"`, `"Fira Code"`, `"Courier New"`, `monospace`.
  - SHAs truncated to 7 characters, displayed in a muted accent color (e.g. `#888` or `#6B7280`).
- **Spacing**: Dense. Tight line-height (1.3–1.4) for diff output. Standard 4px grid.

## Tailwind CSS Token Mapping

Use CSS custom properties and Tailwind's `extend` config to enforce these values consistently:

```
--color-canvas:      #0D0D0D
--color-surface:     #1A1A1A
--color-border:      #2E2E2E
--color-text:        #E5E5E5
--color-muted:       #6B7280
--color-sha:         #888888
--color-added:       #22C55E   /* green-500  */
--color-missing:     #EF4444   /* red-500    */
--color-moved:       #F59E0B   /* amber-500  */
--color-present:     #E5E5E5   /* neutral    */
```

## Semantic Diff Color System

Every bounding box overlay and diff line uses one of four semantic states:

| Status    | Symbol | Color  | Border style     | Usage                          |
|-----------|--------|--------|------------------|--------------------------------|
| `added`   | `+`    | Green  | 2px solid        | New object not in HEAD         |
| `missing` | `-`    | Red    | 2px dashed       | Object in HEAD, absent now     |
| `moved`   | `~`    | Amber  | 2px solid        | Object present but repositioned|
| `present` | ` `    | White  | 1px solid        | Unchanged object               |

Dashed borders on `missing` are intentional — they signal "this was here." Never use dashed for `added` or `moved`.

In unified diff output, prefix lines with `+`, `-`, or `~` in the corresponding color. Unchanged lines use the default text color with no prefix symbol.

## Camera Viewfinder

- Full-bleed camera feed as the base layer, constrained to a portrait or square aspect ratio on mobile.
- **Onion-skin ghost overlay**: render HEAD's `frame.webp` at **30% opacity** directly above the live feed. This gives the user a visual alignment reference before capturing.
  - Blend mode: `mix-blend-mode: luminosity` or plain `opacity: 0.3` — whichever produces a cleaner reference on the target device.
  - The overlay must be toggleable (tap to show/hide).
- Bounding box overlays drawn on a transparent `<canvas>` layered above both the feed and the ghost.
- HUD chrome (commit button, branch indicator, SHA display) sits in an absolutely positioned toolbar at the bottom, `background: rgba(0,0,0,0.75)`, `backdrop-filter: blur(4px)`.

## Desktop Fallback

When `navigator.mediaDevices.getUserMedia` is unavailable or denied:

- Show a file-upload input styled as a dashed drop-zone (using `--color-border` dashes).
- Label: `"DROP FRAME OR CLICK TO UPLOAD"` in monospace, uppercase.
- Accepted formats: `image/webp`, `image/jpeg`, `image/png` (convert to WebP client-side before committing).
- The rest of the HUD (diff output, bounding boxes, onion skin) works identically with an uploaded image.

## Mobile-First Breakpoints

Design for a 390px viewport width first. The camera viewfinder occupies the top 55–60% of the viewport. The diff/log panel occupies the bottom 40–45%, scrollable, with the monospace terminal aesthetic.

On `md:` (768px+), the layout may shift to a two-column split: viewfinder left, diff panel right.

## Component Naming Conventions

| Component          | Description                                         |
|--------------------|-----------------------------------------------------|
| `<HudOverlay>`     | Root canvas layer for bounding box rendering        |
| `<ViewfinderPane>` | Camera feed + ghost overlay container               |
| `<DiffPanel>`      | Scrollable unified diff output with semantic colors |
| `<CommitBar>`      | Bottom toolbar: branch, SHA, capture button         |
| `<GhostToggle>`    | Button to show/hide the onion-skin overlay          |
| `<DropZone>`       | Desktop file-upload fallback                        |
