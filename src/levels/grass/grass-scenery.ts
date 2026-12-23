import { PLANT_POSITIONS } from "../../config/game-config";
import { scatterItems, type ScatterClearing } from "../../world/scatter";
import { DRAWN_MAP } from "../../world/world-scenery";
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

export const GRASS_ORNAMENTS = scatterItems({
  area: inset(ORNAMENT_INSET),
  cellSize: 456,
  clearings: GRASS_CLEARINGS,
  kinds: ORNAMENT_KINDS,
  seed: 1223,
});

export const GRASS_DETAILS = scatterItems({
  area: inset(DETAIL_INSET),
  cellSize: 326,
  clearings: [...GRASS_CLEARINGS, ...clear(GRASS_ORNAMENTS, CLEARING_RADIUS.ornament)],
  kinds: DETAIL_KINDS,
  seed: 2312,
});
