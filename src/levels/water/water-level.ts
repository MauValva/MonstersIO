import type { SceneAssetRegistry } from "../../assets/scene-asset-registry";
import { GOLD_MINE_CONFIG } from "../../config/game-config";
import type { SceneContext } from "../../game/scene-context";
import { createSceneryDistribution } from "../../world/scatter";
import { DRAWN_MAP, SHADOW_DROP, type FixedShadowStyle } from "../../world/world-scenery";
import { createLayeredScenery, createSceneryLevel } from "../scenery-level";
import {
  WATER_SCENERY_MANIFEST,
  WATER_WORLD_ASSET_MANIFEST,
  waterObjectId,
  waterSceneryId,
} from "./water-assets";
import { WATER_LEVEL_DESIGN } from "./water-level-design";

export type WaterWorldLevel = ReturnType<typeof createWaterWorldLevel>;

const { player, nest, rivals, eggMine, hideouts = [] } = WATER_LEVEL_DESIGN;
const LARGE_ROCK = "pedra-grande";
const MEDIUM_ROCK = "pedra-media";

export const WATER_SHADOW_STYLE: FixedShadowStyle = { color: 0x0b2f52, alpha: 0.5 };
export const WATER_NEST_SIZE = { width: 209, height: 185 };
// The evolution cutscene was framed around the original portal's dimensions.
export const WATER_PORTAL_SIZE = { width: 340, height: 285 };

export const WATER_CLEARING_GROUPS = [
  { points: [player.initialPosition], radius: 260 },
  { points: [nest.position], radius: 280 },
  { points: [{ x: nest.position.x + 300, y: nest.position.y }], radius: 230 },
  { points: [...rivals.bases, ...rivals.enemies], radius: 300 },
  { points: hideouts.map(({ x, y }) => ({ x, y: y - 75 })), radius: 260 },
  { points: eggMine.spawnLocations ?? GOLD_MINE_CONFIG.spawnLocations, radius: 340 },
  { points: [{ x: 3100, y: 4085 }], radius: 230 },
];

export const WATER_SCENERY_SIZES = {
  [LARGE_ROCK]: [300, 270],
  [MEDIUM_ROCK]: [160, 140],
  "enfeite-ancora": [140, 144],
  "enfeite-bau": [146, 136],
  "enfeite-coral": [150, 140],
  "enfeite-cracas": [156, 116],
  "enfeite-estrela": [132, 126],
  "detalhe-1": [160, 128],
  "detalhe-2": [160, 128],
  "detalhe-3": [160, 128],
} as const;

export const WATER_DISTRIBUTION = createSceneryDistribution({
  area: DRAWN_MAP,
  clearingGroups: WATER_CLEARING_GROUPS,
  keepOrnamentFootprintClear: true,
  ornaments: {
    inset: 260,
    cellSize: 456,
    kinds: ["enfeite-ancora", "enfeite-bau", "enfeite-coral", "enfeite-cracas", "enfeite-estrela"],
    seed: 1223,
  },
  details: { inset: 170, cellSize: 326, kinds: ["detalhe-1", "detalhe-2", "detalhe-3"], seed: 2312 },
  detailClearingRadius: 170,
  rockClearings: [],
  bottomRocks: { kind: LARGE_ROCK, fractions: [0.25, 0.40, 0.75] },
  topRocks: {
    fractions: [0, 0.25, 0.5, 0.75, 1],
    pattern: [
      { kind: LARGE_ROCK, mirrored: false },
      { kind: LARGE_ROCK, mirrored: true },
      { kind: MEDIUM_ROCK, mirrored: false },
    ],
  },
  scatteredRocks: { inset: 400, cellSize: 1800, kind: MEDIUM_ROCK, seed: 3221 },
  sizes: WATER_SCENERY_SIZES,
  shadowDrop: SHADOW_DROP.ornament,
});

export function createWaterWorldLevel(context: SceneContext, assets: SceneAssetRegistry) {
  const scenery = createLayeredScenery(assets, {
    ...WATER_DISTRIBUTION,
    manifest: WATER_SCENERY_MANIFEST,
    sceneryId: waterSceneryId,
    objectId: waterObjectId,
    hideouts: {
      positions: hideouts,
      proportion: 194 / 200,
      coverProportion: 180 / 215,
    },
    shadow: WATER_SHADOW_STYLE,
    fallbackColor: 0x3da5a8,
  });
  return {
    ...createSceneryLevel(context, {
      id: "water-world",
      design: WATER_LEVEL_DESIGN,
      assetManifest: WATER_WORLD_ASSET_MANIFEST,
    }, scenery),
    preloadScenery() {
      scenery.loadScenery().catch((error: unknown) =>
        console.error("Water scenery preload failed", error));
    },
  };
}
