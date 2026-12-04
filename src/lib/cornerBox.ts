export type CornerArm = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

/**
 * Eight short line segments forming four corner brackets around a box.
 * Arms clamp to half the box dimensions so tiny boxes stay valid.
 */
export function cornerArms(
  x: number,
  y: number,
  width: number,
  height: number,
  arm = 10
): CornerArm[] {
  const a = Math.max(0, Math.min(arm, width / 2, height / 2));

  return [
    // top-left
    { x1: x, y1: y + a, x2: x, y2: y },
    { x1: x, y1: y, x2: x + a, y2: y },
    // top-right
    { x1: x + width - a, y1: y, x2: x + width, y2: y },
    { x1: x + width, y1: y, x2: x + width, y2: y + a },
    // bottom-right
    { x1: x + width, y1: y + height - a, x2: x + width, y2: y + height },
    { x1: x + width - a, y1: y + height, x2: x + width, y2: y + height },
    // bottom-left
    { x1: x, y1: y + height - a, x2: x, y2: y + height },
    { x1: x + a, y1: y + height, x2: x, y2: y + height },
  ];
}
