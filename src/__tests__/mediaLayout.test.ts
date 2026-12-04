import { describe, expect, it } from "vitest";
import { computeMediaRect } from "@/lib/mediaLayout";

describe("computeMediaRect", () => {
  it("returns the full container when media dimensions are unknown", () => {
    expect(computeMediaRect(400, 300, null)).toEqual({
      left: 0,
      top: 0,
      width: 400,
      height: 300,
    });
  });

  it("letterboxes object-contain media", () => {
    expect(
      computeMediaRect(100, 100, {
        mediaWidth: 200,
        mediaHeight: 100,
        fit: "contain",
      })
    ).toEqual({ left: 0, top: 25, width: 100, height: 50 });
  });

  it("center-crops object-cover media", () => {
    expect(
      computeMediaRect(100, 100, {
        mediaWidth: 200,
        mediaHeight: 100,
        fit: "cover",
      })
    ).toEqual({ left: -50, top: 0, width: 200, height: 100 });
  });

  it("handles portrait media in a landscape container", () => {
    const rect = computeMediaRect(400, 200, {
      mediaWidth: 800,
      mediaHeight: 1000,
      fit: "contain",
    });
    expect(rect.height).toBe(200);
    expect(rect.width).toBe(160);
    expect(rect.left).toBe(120);
    expect(rect.top).toBe(0);
  });
});
