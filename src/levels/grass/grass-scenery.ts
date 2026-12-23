import { PLANT_POSITIONS } from "../../config/game-config";
import { createSceneryDistribution } from "../../world/scatter";
import { DRAWN_MAP, SHADOW_DROP } from "../../world/world-scenery";
import { GRASS_LEVEL_DESIGN } from "./grass-level-design";

export const GRASS_HIDEOUTS = {
  positions: PLANT_POSITIONS,
  // Height divided by width of the hideout art.
  proportion: 194 / 200,
};
export const GRASS_SCENERY_SHADOW = { color: 0x0b3a3c, alpha: 0.55 };

const { player, nest, rivals, eggMine } = GRASS_LEVEL_DESIGN;
const MINE_SIGNS = [1400, 3100, 4800].map((x) => ({ x, y: 1690 }));
const LARGE_ROCK = "pedra-grande";
const MEDIUM_ROCK = "pedra-media";

export const {
  ornaments: GRASS_ORNAMENTS,
  details: GRASS_DETAILS,
  rocks: GRASS_ROCKS,
} = createSceneryDistribution({
  area: DRAWN_MAP,
  // Leave space for the neighbor, the ornament and some air.
  clearingGroups: [
    { points: [player.initialPosition], radius: 260 },
    { points: [nest.position], radius: 280 },
    { points: [{ x: nest.position.x + 300, y: nest.position.y }], radius: 230 },
    { points: [...rivals.bases, ...rivals.enemies], radius: 300 },
    // A hideout is anchored near its foot; its center is higher.
    { points: PLANT_POSITIONS.map(({ x, y }) => ({ x, y: y - 75 })), radius: 260 },
    { points: eggMine.spawnLocations ?? [], radius: 340 },
    { points: MINE_SIGNS, radius: 230 },
  ],
  // Ornaments stay on the grass; details may reach the plants of the border.
  ornaments: {
    inset: 260,
    cellSize: 456,
    kinds: ["enfeite-cogumelos", "enfeite-pedra", "enfeite-poca", "enfeite-toco", "enfeite-tronco"],
    seed: 1223,
  },
  details: { inset: 170, cellSize: 326, kinds: ["detalhe-1", "detalhe-2", "detalhe-3"], seed: 2312 },
  detailClearingRadius: 170,
  rockClearings: [{ x: 3100, y: 4085, radius: 150 }],
  bottomRocks: { kind: LARGE_ROCK, fractions: [0.25, 0.40, 0.75] },
  scatteredRocks: { inset: 400, cellSize: 1800, kind: MEDIUM_ROCK, seed: 3221 },
  // Dimensions in world units, after the renderer scales the art.
  sizes: {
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
  },
  shadowDrop: SHADOW_DROP.ornament,
});
