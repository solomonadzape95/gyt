import { describe, expect, it } from "vitest";
import { cornerArms } from "@/lib/cornerBox";

describe("cornerArms", () => {
  it("returns eight segments for four brackets", () => {
    const arms = cornerArms(10, 20, 100, 60, 10);
    expect(arms).toHaveLength(8);
    expect(arms[0]).toEqual({ x1: 10, y1: 30, x2: 10, y2: 20 });
    expect(arms[3]).toEqual({ x1: 110, y1: 20, x2: 110, y2: 30 });
  });

  it("clamps arms to half the smallest dimension", () => {
    const arms = cornerArms(0, 0, 8, 4, 100);
    expect(arms[0].y2).toBe(0);
    expect(arms[1].x2).toBe(2);
  });
});
