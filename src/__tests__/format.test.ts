import { describe, expect, it } from "vitest";
import { relativeTime, shortSha } from "@/lib/format";

describe("format helpers", () => {
  it("shortens SHAs to seven characters", () => {
    expect(shortSha("9c4e1a2b3c4d5e6f7890")).toBe("9c4e1a2");
    expect(shortSha(null)).toBe("-------");
  });

  it("formats relative times", () => {
    const now = new Date("2026-01-10T12:00:00.000Z").getTime();
    const secondsAgo = (input: string) =>
      Math.floor(new Date(input).getTime() / 1000);

    expect(relativeTime(secondsAgo("2026-01-10T11:59:40.000Z"), now)).toBe(
      "now"
    );
    expect(relativeTime(secondsAgo("2026-01-10T11:45:00.000Z"), now)).toBe(
      "15m"
    );
    expect(relativeTime(secondsAgo("2026-01-10T09:00:00.000Z"), now)).toBe(
      "3h"
    );
    expect(relativeTime(secondsAgo("2026-01-07T12:00:00.000Z"), now)).toBe(
      "3d"
    );
    expect(relativeTime(null, now)).toBe("no commits");
  });
});
