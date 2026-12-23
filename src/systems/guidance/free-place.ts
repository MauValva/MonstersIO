import type { Point } from "../../game/types";

export type Size = { width: number; height: number };
export type Box = Size & Point;

/**
 * Centre closest to `desired` where an item of `size` stays on screen and off
 * every obstacle. `gap` is the space kept around it. With no free place, it
 * returns the closest one on screen.
 */
export function findFreePlace(
  desired: Point,
  size: Size,
  screen: Size,
  obstacles: readonly Box[],
  gap: number,
): Point {
  const reachX = size.width / 2 + gap;
  const reachY = size.height / 2 + gap;
  const clamp = (value: number, reach: number, length: number) =>
    Math.max(reach, Math.min(Math.max(reach, length - reach), value));
  const start = {
    x: clamp(desired.x, reachX, screen.width),
    y: clamp(desired.y, reachY, screen.height),
  };
  // The closest free place always lines up with the start or with the side of
  // an obstacle, on each axis.
  const columns = [start.x];
  const rows = [start.y];
  for (const box of obstacles) {
    columns.push(box.x - reachX, box.x + box.width + reachX);
    rows.push(box.y - reachY, box.y + box.height + reachY);
  }
  let best: Point | null = null;
  let bestDistance = Infinity;
  for (const x of columns) {
    if (x !== clamp(x, reachX, screen.width)) continue;
    for (const y of rows) {
      if (y !== clamp(y, reachY, screen.height)) continue;
      const distance = Math.hypot(x - start.x, y - start.y);
      if (distance >= bestDistance) continue;
      const covered = obstacles.some(
        (box) =>
          x + reachX > box.x &&
          x - reachX < box.x + box.width &&
          y + reachY > box.y &&
          y - reachY < box.y + box.height,
      );
      if (covered) continue;
      best = { x, y };
      bestDistance = distance;
    }
  }
  return best ?? start;
}
