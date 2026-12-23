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

type SceneryScatter = Pick<ScatterRequest, "cellSize" | "kinds" | "seed"> & { inset: number };

type SceneryDistributionConfig = {
  area: ScatterArea;
  clearingGroups: readonly { points: readonly Point[]; radius: number }[];
  ornaments: SceneryScatter;
  details: SceneryScatter;
  detailClearingRadius: number;
  keepOrnamentFootprintClear?: boolean;
  topRocks?: {
    fractions: readonly number[];
    pattern: readonly Pick<ScatteredItem, "kind" | "mirrored">[];
  };
  rockClearings: readonly ScatterClearing[];
  bottomRocks: { kind: string; fractions: readonly number[] };
  scatteredRocks: Omit<SceneryScatter, "kinds"> & { kind: string };
  sizes: Readonly<Record<string, readonly [number, number]>>;
  shadowDrop: number;
};

export function createSceneryDistribution(config: SceneryDistributionConfig) {
  const { area, sizes, shadowDrop } = config;
  const inset = (distance: number) => ({
    left: area.left + distance,
    right: area.right - distance,
    top: area.top + distance,
    bottom: area.bottom - distance,
  });
  const clear = (points: readonly Point[], radius: number): ScatterClearing[] =>
    points.map(({ x, y }) => ({ x, y, radius }));
  const clearings = config.clearingGroups.flatMap(({ points, radius }) => clear(points, radius));
  const place = ({ inset: distance, ...request }: SceneryScatter, avoid: readonly ScatterClearing[]) =>
    scatterItems({ ...request, area: inset(distance), clearings: avoid });

  const reach = (kind: string) => {
    const [width, height] = sizes[kind];
    return Math.hypot(width / 2, height / 2 + shadowDrop);
  };
  const expand = (spots: readonly ScatterClearing[], margin: number) =>
    spots.map((spot) => ({ ...spot, radius: spot.radius + margin }));
  const ornamentClearings = config.keepOrnamentFootprintClear
    ? expand(clearings, Math.max(...config.ornaments.kinds.map(reach)))
    : clearings;
  const ornaments = place(config.ornaments, ornamentClearings);
  const details = place(config.details, [
    ...clearings,
    ...clear(ornaments, config.detailClearingRadius),
  ]);

  const rockClearings = (kind: string) =>
    expand([...clearings, ...config.rockClearings], reach(kind));
  const topRocks = config.topRocks;
  const upperEdge = topRocks?.fractions.flatMap((fraction, index) => {
    const variation = topRocks.pattern[index % topRocks.pattern.length];
    const [width, height] = sizes[variation.kind];
    const x = area.left + Math.max(width / 2,
      Math.min((area.right - area.left) * fraction, area.right - area.left - width / 2));
    const y = area.top + height / 2;
    return rockClearings(variation.kind).every((spot) =>
      Math.hypot(x - spot.x, y - spot.y) >= spot.radius) ? [{ ...variation, x, y }] : [];
  }) ?? [];
  const { kind: scatteredRockKind, ...scatteredRocks } = config.scatteredRocks;
  const rocks = [
    ...upperEdge,
    ...placeBottomRocks(area, config.bottomRocks, sizes, rockClearings(config.bottomRocks.kind)),
    ...place({ ...scatteredRocks, kinds: [scatteredRockKind] }, rockClearings(scatteredRockKind)),
  ];

  return {
    ornaments: ornaments.filter((item) => awayFromRocks(item, rocks, sizes, shadowDrop, shadowDrop)),
    details: details.filter((item) => awayFromRocks(item, rocks, sizes, 0, shadowDrop)),
    rocks,
  };
}

function placeBottomRocks(
  { left, right, bottom }: ScatterArea,
  { kind, fractions }: SceneryDistributionConfig["bottomRocks"],
  sizes: SceneryDistributionConfig["sizes"],
  clearings: readonly ScatterClearing[],
): ScatteredItem[] {
  const [width, height] = sizes[kind];
  const edgeX = (fraction: number) => left + (right - left) * fraction;
  const positions = [left + width / 2, ...fractions.map(edgeX), right - width / 2];
  const y = bottom - height / 2;
  return positions
    .map((x, index) => ({ x, y, kind, mirrored: index % 2 === 1 }))
    .filter((rock) => clearings.every((spot) =>
      Math.hypot(rock.x - spot.x, rock.y - spot.y) >= spot.radius));
}

function awayFromRocks(
  item: ScatteredItem,
  rocks: readonly ScatteredItem[],
  sizes: SceneryDistributionConfig["sizes"],
  itemShadowDrop: number,
  rockShadowDrop: number,
) {
  const [width, height] = sizes[item.kind];
  return rocks.every((rock) => {
    const [rockWidth, rockHeight] = sizes[rock.kind];
    const yDistance = item.y - rock.y;
    const halfHeight = (height + rockHeight) / 2;
    return Math.abs(item.x - rock.x) > (width + rockWidth) / 2 ||
      yDistance < -halfHeight - itemShadowDrop ||
      yDistance > halfHeight + rockShadowDrop;
  });
}
