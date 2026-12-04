"use client";

import { useEffect, useRef } from "react";
import { cornerArms } from "@/lib/cornerBox";
import {
  DIFF_COLORS,
  DIFF_DASHES,
  DIFF_LINE_WIDTHS,
  DIFF_SYMBOLS,
} from "@/lib/diff";
import {
  FULL_RECT,
  computeMediaRect,
  type MediaInfo,
  type MediaRect,
} from "@/lib/mediaLayout";
import type { SceneObject } from "@/types/scene";

type Dimensions = { width: number; height: number };

type HudOverlayProps = {
  objects: SceneObject[];
  viewfinderDimensions?: Dimensions;
  resolvedIds?: Set<string>;
  onObjectClick?: (id: string) => void;
  /** Aspect/fit of the media underneath the canvas. */
  mediaInfo?: MediaInfo | null;
};

const CANVAS_BG = "#0D0D0D";
const LABEL_FONT =
  '9px "JetBrains Mono", "Fira Code", "Courier New", monospace';
const LABEL_TAG_HEIGHT = 12;
const LABEL_TAG_PADDING_X = 4;
const LABEL_GAP = 2;
const LABEL_FALLBACK_WIDTH = 80;
const CORNER_ARM = 10;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function intersects(a: MediaRect, b: MediaRect): boolean {
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

/** Width of the label text, tolerant of canvas mocks without measureText. */
function measureLabel(
  ctx: CanvasRenderingContext2D,
  label: string
): number {
  if (typeof ctx.measureText !== "function") return LABEL_FALLBACK_WIDTH;
  const width = ctx.measureText(label)?.width;
  return Number.isFinite(width) && width > 0 ? width : LABEL_FALLBACK_WIDTH;
}

/**
 * Draw one frame of the HUD. Exported separately so the P4.2 color-mapping
 * test can exercise it without a real canvas.
 */
export function drawHud(
  ctx: CanvasRenderingContext2D,
  objects: SceneObject[],
  width: number,
  height: number,
  resolvedIds: Set<string> = new Set(),
  mediaRect: MediaRect = FULL_RECT(width, height)
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.save();

  const mediaRight = mediaRect.left + mediaRect.width;
  const mediaBottom = mediaRect.top + mediaRect.height;
  const placedLabels: MediaRect[] = [];

  for (const object of objects) {
    const [x, y, w, h] = object.bbox;
    const px = mediaRect.left + x * mediaRect.width;
    const py = mediaRect.top + y * mediaRect.height;
    const pw = w * mediaRect.width;
    const ph = h * mediaRect.height;
    const semanticColor = DIFF_COLORS[object.status];

    ctx.globalAlpha = resolvedIds.has(object.id) ? 0.4 : 1;
    ctx.strokeStyle = semanticColor;
    ctx.lineWidth = DIFF_LINE_WIDTHS[object.status];
    ctx.setLineDash(DIFF_DASHES[object.status]);

    ctx.beginPath();
    for (const arm of cornerArms(px, py, pw, ph, CORNER_ARM)) {
      ctx.moveTo(arm.x1, arm.y1);
      ctx.lineTo(arm.x2, arm.y2);
    }
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.font = LABEL_FONT;
    ctx.textBaseline = "middle";

    const label = `${DIFF_SYMBOLS[object.status]} ${object.id} ${object.label}`;
    const tagWidth = Math.min(
      measureLabel(ctx, label) + LABEL_TAG_PADDING_X * 2,
      mediaRect.width
    );
    const tagHeight = Math.min(LABEL_TAG_HEIGHT, mediaRect.height);
    const tag: MediaRect = {
      left: clamp(px, mediaRect.left, mediaRight - tagWidth),
      top: clamp(
        py - tagHeight - LABEL_GAP,
        mediaRect.top,
        mediaBottom - tagHeight
      ),
      width: tagWidth,
      height: tagHeight,
    };

    // Nudge overlapping tags upward, then fall back to the lowest free slot.
    let guard = 0;
    while (
      placedLabels.some((placed) => intersects(placed, tag)) &&
      guard < 10
    ) {
      const nextTop = tag.top - (tagHeight + LABEL_GAP);
      tag.top =
        nextTop >= mediaRect.top ? nextTop : mediaBottom - tagHeight;
      guard += 1;
    }
    placedLabels.push({ ...tag });

    ctx.fillStyle = CANVAS_BG;
    ctx.fillRect(tag.left, tag.top, tag.width, tag.height);

    ctx.fillStyle = semanticColor;
    ctx.fillText(
      label,
      tag.left + LABEL_TAG_PADDING_X,
      tag.top + tagHeight / 2
    );
  }

  ctx.restore();
}

/**
 * Absolutely positioned canvas that renders semantic bounding boxes over the
 * viewfinder. Clicking a box resolves that object.
 */
export default function HudOverlay({
  objects,
  viewfinderDimensions,
  resolvedIds = new Set(),
  onObjectClick,
  mediaInfo,
}: HudOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function render() {
      if (!canvas) return;
      const width =
        viewfinderDimensions?.width ??
        (canvas.clientWidth > 0 ? canvas.clientWidth : 1);
      const height =
        viewfinderDimensions?.height ??
        (canvas.clientHeight > 0 ? canvas.clientHeight : 1);

      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const mediaRect = computeMediaRect(width, height, mediaInfo);
      drawHud(
        ctx,
        objects,
        canvas.width,
        canvas.height,
        resolvedIds,
        mediaRect
      );
    }

    render();

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => render())
        : null;
    observer?.observe(canvas);
    window.addEventListener("resize", render);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", render);
    };
  }, [
    objects,
    resolvedIds,
    viewfinderDimensions?.width,
    viewfinderDimensions?.height,
    mediaInfo,
  ]);

  function handlePointer(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!onObjectClick) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const bounds = canvas.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    const mediaRect = computeMediaRect(bounds.width, bounds.height, mediaInfo);
    if (mediaRect.width <= 0 || mediaRect.height <= 0) return;

    const x =
      (event.clientX - bounds.left - mediaRect.left) / mediaRect.width;
    const y =
      (event.clientY - bounds.top - mediaRect.top) / mediaRect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;

    // Topmost object wins: iterate in reverse paint order.
    for (let i = objects.length - 1; i >= 0; i -= 1) {
      const [bx, by, bw, bh] = objects[i].bbox;
      if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) {
        onObjectClick(objects[i].id);
        return;
      }
    }
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid="hud-overlay"
      aria-label="Object bounding boxes"
      onPointerDown={handlePointer}
      className="absolute inset-0 z-10 h-full w-full touch-none"
    />
  );
}
