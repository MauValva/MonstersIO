import type { Point } from "../game/types";

export type ScatterArea = { left: number; right: number; top: number; bottom: number };

/** A place that must stay clear, measured to the center of the scattered item. */
export type ScatterClearing = Point & { radius: number };

export type ScatterRequest = {
  area: ScatterArea;
  /** One item is tried per cell of this size, so density is even. */
  cellSize: number;
  clearings: readonly ScatterClearing[];
  kinds: readonly string[];
  seed: number;
};

export type ScatteredItem = Point & { kind: string; mirrored: boolean };

const ATTEMPTS_PER_CELL = 4;

/** Mulberry32: the same seed gives the same map in every session. */
function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function scatterItems(request: ScatterRequest): ScatteredItem[] {
  const { area, cellSize, clearings, kinds, seed } = request;
  if (cellSize <= 0 || kinds.length === 0) throw new Error("Scatter needs a cell size and kinds");
  const random = createSeededRandom(seed);
  const columns = Math.max(1, Math.round((area.right - area.left) / cellSize));
  const rows = Math.max(1, Math.round((area.bottom - area.top) / cellSize));
  const cellWidth = (area.right - area.left) / columns;
  const cellHeight = (area.bottom - area.top) / rows;
  const items: ScatteredItem[] = [];
  let previousKind = "";
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      for (let attempt = 0; attempt < ATTEMPTS_PER_CELL; attempt += 1) {
        // Keep to the middle of the cell so neighbors never touch.
        const x = area.left + (column + 0.2 + random() * 0.6) * cellWidth;
        const y = area.top + (row + 0.2 + random() * 0.6) * cellHeight;
        if (clearings.some((clear) => Math.hypot(x - clear.x, y - clear.y) < clear.radius)) continue;
        const choices = kinds.length > 1 ? kinds.filter((kind) => kind !== previousKind) : kinds;
        const kind = choices[Math.floor(random() * choices.length)];
        items.push({ x, y, kind, mirrored: random() < 0.5 });
        previousKind = kind;
        break;
      }
    }
  }
  return items;
}
