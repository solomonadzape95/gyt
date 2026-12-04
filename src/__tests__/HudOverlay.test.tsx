// @vitest-environment jsdom
/**
 * P4.2 — every status maps to the exact design-system stroke color, and the
 * HUD draws corner brackets plus a canvas-backed label tag per object.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, cleanup } from "@testing-library/react";
import HudOverlay from "@/components/HudOverlay";
import {
  DIFF_COLORS,
  DIFF_DASHES,
  DIFF_LINE_WIDTHS,
} from "@/lib/diff";
import type { ObjectStatus, SceneObject } from "@/types/scene";

type Segment = { x1: number; y1: number; x2: number; y2: number };
type Stroke = {
  color: string;
  width: number;
  dash: number[];
  alpha: number;
  segments: Segment[];
};
type Fill = { x: number; y: number; w: number; h: number; color: string };
type Text = { text: string; x: number; y: number; color: string; font: string };

type CanvasSpy = { strokes: Stroke[]; fills: Fill[]; texts: Text[] };

function object(status: ObjectStatus, id: string): SceneObject {
  const index = Number(id.slice(-1)) || 1;
  return {
    id,
    label: status,
    zone: "center",
    status,
    bbox: [0.1 * index, 0.1, 0.1, 0.1],
  };
}

/**
 * Canvas mock that records completed strokes (path segments), label
 * backgrounds (fillRect) and label text (fillText).
 */
function mockCanvas({ measure = true }: { measure?: boolean } = {}): CanvasSpy {
  const strokes: Stroke[] = [];
  const fills: Fill[] = [];
  const texts: Text[] = [];
  let dash: number[] = [];
  let cursor: { x: number; y: number } | null = null;
  let path: Segment[] = [];

  const ctx = {
    strokeStyle: "#000000",
    fillStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "",
    textBaseline: "alphabetic",
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    setLineDash: vi.fn((value: number[]) => {
      dash = [...value];
    }),
    beginPath: vi.fn(() => {
      path = [];
      cursor = null;
    }),
    moveTo: vi.fn((x: number, y: number) => {
      cursor = { x, y };
    }),
    lineTo: vi.fn((x: number, y: number) => {
      if (cursor) path.push({ x1: cursor.x, y1: cursor.y, x2: x, y2: y });
      cursor = { x, y };
    }),
    stroke: vi.fn(() => {
      strokes.push({
        color: String(ctx.strokeStyle),
        width: ctx.lineWidth,
        dash: [...dash],
        alpha: ctx.globalAlpha,
        segments: [...path],
      });
    }),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      fills.push({ x, y, w, h, color: String(ctx.fillStyle) });
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      texts.push({
        text,
        x,
        y,
        color: String(ctx.fillStyle),
        font: String(ctx.font),
      });
    }),
    ...(measure
      ? { measureText: vi.fn((text: string) => ({ width: text.length * 5 })) }
      : {}),
  };

  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D
  );

  return { strokes, fills, texts };
}

/** Axis-aligned bounds of all corner-bracket segments in a stroke. */
function boundingBox(stroke: Stroke): [number, number, number, number] {
  const xs = stroke.segments.flatMap((segment) => [segment.x1, segment.x2]);
  const ys = stroke.segments.flatMap((segment) => [segment.y1, segment.y2]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return [minX, minY, Math.max(...xs) - minX, Math.max(...ys) - minY];
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("P4.2 Color Mapping", () => {
  it("draws four corner brackets per object with exact semantic color, width and dash", () => {
    /**
     * Validates: Requirements P4.2
     */
    const { strokes } = mockCanvas();
    const statuses: ObjectStatus[] = ["added", "missing", "moved", "present"];
    const objects = statuses.map((status, index) =>
      object(status, `obj_${index + 1}`)
    );

    render(
      <HudOverlay
        objects={objects}
        viewfinderDimensions={{ width: 400, height: 300 }}
      />
    );

    expect(strokes).toHaveLength(4);
    for (let i = 0; i < statuses.length; i += 1) {
      const status = statuses[i];
      expect(strokes[i].color).toBe(DIFF_COLORS[status]);
      expect(strokes[i].width).toBe(DIFF_LINE_WIDTHS[status]);
      expect(strokes[i].dash).toEqual(DIFF_DASHES[status]);
      // Four L-shaped brackets, two arms each — no full strokeRect border.
      expect(strokes[i].segments).toHaveLength(8);
    }
  });

  it("maps normalized bboxes into an object-contain media rect", () => {
    const { strokes } = mockCanvas();

    render(
      <HudOverlay
        objects={[
          {
            id: "obj_001",
            label: "laptop",
            zone: "center",
            status: "present",
            bbox: [0.1, 0.2, 0.3, 0.4],
          },
        ]}
        viewfinderDimensions={{ width: 200, height: 100 }}
        mediaInfo={{ mediaWidth: 100, mediaHeight: 100, fit: "contain" }}
      />
    );

    // contain: 100x100 image in a 200x100 box -> left 50, width 100.
    expect(boundingBox(strokes[0])).toEqual([60, 20, 30, 40]);
  });

  it("hit-tests pointer coordinates against the media rect", () => {
    mockCanvas();
    const onObjectClick = vi.fn();

    const { getByTestId } = render(
      <HudOverlay
        objects={[
          {
            id: "obj_001",
            label: "laptop",
            zone: "center",
            status: "moved",
            bbox: [0.1, 0.2, 0.3, 0.4],
          },
        ]}
        viewfinderDimensions={{ width: 200, height: 100 }}
        mediaInfo={{ mediaWidth: 100, mediaHeight: 100, fit: "contain" }}
        onObjectClick={onObjectClick}
      />
    );

    const canvas = getByTestId("hud-overlay") as HTMLCanvasElement;
    Object.defineProperty(canvas, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        width: 200,
        height: 100,
        right: 200,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    // Media starts at x=50; (75, 30) -> normalized (0.25, 0.3), inside bbox.
    fireEvent(
      canvas,
      new MouseEvent("pointerdown", {
        bubbles: true,
        clientX: 75,
        clientY: 30,
      })
    );
    expect(onObjectClick).toHaveBeenCalledWith("obj_001");
  });

  it("uses a 2px dashed stroke only for missing objects", () => {
    /**
     * Validates: Requirements P4.2
     */
    const { strokes } = mockCanvas();
    render(
      <HudOverlay
        objects={[
          object("added", "obj_1"),
          object("missing", "obj_2"),
          object("moved", "obj_3"),
          object("present", "obj_4"),
        ]}
        viewfinderDimensions={{ width: 200, height: 200 }}
      />
    );

    const missing = strokes[1];
    expect(missing.color).toBe("#EF4444");
    expect(missing.width).toBe(2);
    expect(missing.dash).toEqual([6, 4]);

    for (const index of [0, 2, 3]) {
      expect(strokes[index].dash).toEqual([]);
    }
  });

  it("dims resolved objects to 0.4 alpha", () => {
    const { strokes } = mockCanvas();
    render(
      <HudOverlay
        objects={[object("added", "obj_1"), object("missing", "obj_2")]}
        resolvedIds={new Set(["obj_1"])}
        viewfinderDimensions={{ width: 200, height: 200 }}
      />
    );

    expect(strokes[0].alpha).toBe(0.4);
    expect(strokes[1].alpha).toBe(1);
  });

  it("draws compact canvas-backed tags in the semantic color", () => {
    const { fills, texts } = mockCanvas();
    render(
      <HudOverlay
        objects={[
          object("added", "obj_1"),
          object("missing", "obj_2"),
          object("moved", "obj_3"),
        ]}
        viewfinderDimensions={{ width: 400, height: 300 }}
      />
    );

    const labels = [
      { text: "+ obj_1 added", color: DIFF_COLORS.added },
      { text: "- obj_2 missing", color: DIFF_COLORS.missing },
      { text: "~ obj_3 moved", color: DIFF_COLORS.moved },
    ];

    expect(fills).toHaveLength(3);
    expect(texts).toHaveLength(3);
    for (let i = 0; i < labels.length; i += 1) {
      expect(fills[i].color).toBe("#0D0D0D");
      expect(fills[i].h).toBe(12);
      expect(texts[i].text).toBe(labels[i].text);
      expect(texts[i].color).toBe(labels[i].color);
      expect(texts[i].font.startsWith("9px")).toBe(true);
      expect(texts[i].y).toBeGreaterThanOrEqual(fills[i].y);
      expect(texts[i].y).toBeLessThanOrEqual(fills[i].y + fills[i].h);
    }
  });

  it("clamps label tags inside the media rect", () => {
    const { fills } = mockCanvas();
    render(
      <HudOverlay
        objects={[
          {
            id: "obj_001",
            label: "supercalifragilistic",
            zone: "right",
            status: "added",
            bbox: [0.9, 0.2, 0.1, 0.1],
          },
        ]}
        viewfinderDimensions={{ width: 400, height: 100 }}
        mediaInfo={{ mediaWidth: 200, mediaHeight: 200, fit: "contain" }}
      />
    );

    // Media rect is x=100..300. Label would start at 280 and overflow.
    const tag = fills[0];
    expect(tag.x).toBeGreaterThanOrEqual(100);
    expect(tag.x + tag.w).toBeLessThanOrEqual(300);
    expect(tag.y).toBeGreaterThanOrEqual(0);
    expect(tag.y + tag.h).toBeLessThanOrEqual(100);
  });

  it("falls back to a default label width when measureText is unavailable", () => {
    const { fills } = mockCanvas({ measure: false });
    render(
      <HudOverlay
        objects={[object("added", "obj_1")]}
        viewfinderDimensions={{ width: 400, height: 300 }}
      />
    );

    // ~80px text fallback plus 4px padding on each side.
    expect(fills).toHaveLength(1);
    expect(fills[0].w).toBe(88);
  });
});
