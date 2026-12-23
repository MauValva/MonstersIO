import { PLANT_POSITIONS } from "../../config/game-config";
import { scatterItems, type ScatterClearing, type ScatteredItem } from "../../world/scatter";
import { DRAWN_MAP, SHADOW_DROP } from "../../world/world-scenery";
import { GRASS_LEVEL_DESIGN } from "./grass-level-design";

/** Height divided by width of the hideout art. */
export const GRASS_HIDEOUT_PROPORTION = 194 / 200;

const ORNAMENT_KINDS = [
  "enfeite-cogumelos",
  "enfeite-pedra",
  "enfeite-poca",
  "enfeite-toco",
  "enfeite-tronco",
];
const DETAIL_KINDS = ["detalhe-1", "detalhe-2", "detalhe-3"];

// Distances to the center of an ornament, which is up to 100 units wide from
// its center: half of the neighbor plus that and some air.
const CLEARING_RADIUS = {
  playerStart: 260,
  nest: 280,
  upgradeStation: 230,
  rivalNest: 300,
  hideout: 260,
  eggMine: 340,
  mineSign: 230,
  ornament: 170,
};
/** Where the signs that point to the egg mines stand. */
const MINE_SIGNS = [1400, 3100, 4800].map((x) => ({ x, y: 1690 }));
/** Ornaments stay on the grass; details may reach the plants of the border. */
const ORNAMENT_INSET = 260;
const DETAIL_INSET = 170;

const inset = (distance: number) => ({
  left: DRAWN_MAP.left + distance,
  right: DRAWN_MAP.right - distance,
  top: DRAWN_MAP.top + distance,
  bottom: DRAWN_MAP.bottom - distance,
});

const { player, nest, rivals, eggMine } = GRASS_LEVEL_DESIGN;
const clear = (points: readonly { x: number; y: number }[], radius: number): ScatterClearing[] =>
  points.map(({ x, y }) => ({ x, y, radius }));

export const GRASS_CLEARINGS: readonly ScatterClearing[] = [
  ...clear([player.initialPosition], CLEARING_RADIUS.playerStart),
  ...clear([nest.position], CLEARING_RADIUS.nest),
  ...clear([{ x: nest.position.x + 300, y: nest.position.y }], CLEARING_RADIUS.upgradeStation),
  ...clear([...rivals.bases, ...rivals.enemies], CLEARING_RADIUS.rivalNest),
  // A hideout is anchored near its foot; its center is higher.
  ...clear(PLANT_POSITIONS.map(({ x, y }) => ({ x, y: y - 75 })), CLEARING_RADIUS.hideout),
  ...clear(eggMine.spawnLocations ?? [], CLEARING_RADIUS.eggMine),
  ...clear(MINE_SIGNS, CLEARING_RADIUS.mineSign),
];

const ornaments = scatterItems({
  area: inset(ORNAMENT_INSET),
  cellSize: 456,
  clearings: GRASS_CLEARINGS,
  kinds: ORNAMENT_KINDS,
  seed: 1223,
});

const details = scatterItems({
  area: inset(DETAIL_INSET),
  cellSize: 326,
  clearings: [...GRASS_CLEARINGS, ...clear(ornaments, CLEARING_RADIUS.ornament)],
  kinds: DETAIL_KINDS,
  seed: 2312,
});

const LARGE_ROCK = "pedra-grande";
const MEDIUM_ROCK = "pedra-media";
// Dimensions in world units, after the renderer scales the art.
const SCENERY_SIZE: Readonly<Record<string, readonly [number, number]>> = {
  [LARGE_ROCK]: [300, 270],
  [MEDIUM_ROCK]: [160, 140],
  "enfeite-cogumelos": [116, 122],
  "enfeite-pedra": [146, 116],
  "enfeite-poca": [132, 96],
  "enfeite-toco": [126, 124],
  "enfeite-tronco": [160, 116],
  "detalhe-1": [160, 128],
  "detalhe-2": [160, 128],
  "detalhe-3": [160, 128],
};
const PASSAGE_SIGN = { x: 3100, y: 4085, radius: 150 };

function rockClearings(kind: string): ScatterClearing[] {
  const [width, height] = SCENERY_SIZE[kind];
  const reach = Math.hypot(width / 2, height / 2 + SHADOW_DROP.ornament);
  return [...GRASS_CLEARINGS, PASSAGE_SIGN].map((clearing) => ({
    ...clearing,
    radius: clearing.radius + reach,
  }));
}

function bottomRocks(): ScatteredItem[] {
  const { left, right, bottom } = DRAWN_MAP;
  const [width, height] = SCENERY_SIZE[LARGE_ROCK];
  const edgeX = (fraction: number) => left + (right - left) * fraction;
  const positions = [left + width / 2, edgeX(0.25), edgeX(0.40), edgeX(0.75), right - width / 2];
  const y = bottom - height / 2;
  const clearings = rockClearings(LARGE_ROCK);
  return positions
    .map((x, index) => ({ x, y, kind: LARGE_ROCK, mirrored: index % 2 === 1 }))
    .filter((rock) => clearings.every((spot) =>
      Math.hypot(rock.x - spot.x, rock.y - spot.y) >= spot.radius));
}

export const GRASS_ROCKS = [
  ...bottomRocks(),
  ...scatterItems({
    area: inset(400),
    cellSize: 1800,
    clearings: rockClearings(MEDIUM_ROCK),
    kinds: [MEDIUM_ROCK],
    seed: 3221,
  }),
];

function awayFromRocks(item: ScatteredItem, shadowDrop: number) {
  const [width, height] = SCENERY_SIZE[item.kind];
  return GRASS_ROCKS.every((rock) => {
    const [rockWidth, rockHeight] = SCENERY_SIZE[rock.kind];
    const yDistance = item.y - rock.y;
    const halfHeight = (height + rockHeight) / 2;
    return Math.abs(item.x - rock.x) > (width + rockWidth) / 2 ||
      yDistance < -halfHeight - shadowDrop ||
      yDistance > halfHeight + SHADOW_DROP.ornament;
  });
}

export const GRASS_ORNAMENTS = ornaments.filter((item) => awayFromRocks(item, SHADOW_DROP.ornament));
export const GRASS_DETAILS = details.filter((item) => awayFromRocks(item, 0));
