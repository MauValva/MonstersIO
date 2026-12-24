import type { SceneAssetRegistry } from "../../assets/scene-asset-registry";
import type { SceneContext } from "../../game/scene-context";
import type { FixedShadowStyle } from "../../world/world-scenery";
import { DESERT_WORLD_RIVAL_FALLBACKS } from "../../assets";
import { getStageVisualScale } from "../../config/game-config";
import type { WorldData } from "../level-types";
import { createLayeredScenery, createSceneryLevel } from "../scenery-level";
import {
  DESERT_SCENERY_MANIFEST,
  DESERT_WORLD_ASSET_MANIFEST,
  desertObjectId,
  desertRivalFallbackId,
  desertSceneryId,
} from "./desert-assets";
import { WATER_NEST_SIZE, WATER_PORTAL_SIZE } from "../water/water-level";
import { DESERT_LEVEL_DESIGN } from "./desert-level-design";

export type DesertWorldLevel = ReturnType<typeof createDesertWorldLevel>;

const { hideouts } = DESERT_LEVEL_DESIGN;

const shadow: FixedShadowStyle = { color: 0x43182a, alpha: 0.5 };

export const DESERT_WORLD: WorldData = {
  manifest: DESERT_WORLD_ASSET_MANIFEST,
  playerFallback: "desertWorldPlayerFallback",
  rivalVisuals: {
    enemyFrames: DESERT_WORLD_RIVAL_FALLBACKS.map((_, index) => desertRivalFallbackId(index)),
    enemyNestFrames: ["desertWorldEnemyNest01", "desertWorldEnemyNest02"],
    preserveAspectRatio: true,
    nestSize: 265,
    hideCloud: true,
  },
  nest: {
    texture: "desertWorldPlayerNest",
    size: WATER_NEST_SIZE,
    previewGroundY: (_stageIndex, _stageScale, previewY) => 34 - previewY,
  },
  portal: { texture: "desertWorldPortal", size: WATER_PORTAL_SIZE },
  actorShadow: shadow,
  tutorial: { worldId: "desert-world", enabled: false, objectives: [] },
  sign: { evolutionCount: 10, refreshOnEntry: true, alwaysLocked: true },
  openingChase: false,
  rivalsUnlockStageIndex: 0,
  upgradeTutorial: false,
  eggVisualScale: getStageVisualScale,
  lateEggSpawn: { fromStageIndex: 6, extraEggs: 16, extraPerZone: 2, unchangedZone: "DESERT_MC_NEST" },
  firstFugitiveFromRegions: true,
  showMineMarkers: false,
  unlockMineOnEvolution: true,
  legacyNestIndicator: true,
};

export function createDesertWorldLevel(context: SceneContext, assets: SceneAssetRegistry) {
  const scenery = createLayeredScenery(assets, {
    manifest: DESERT_SCENERY_MANIFEST,
    sceneryId: desertSceneryId,
    objectId: desertObjectId,
    hideouts: {
      positions: hideouts,
      proportion: 200 / 204,
      coverProportion: 300 / 306,
    },
    shadow,
    fallbackColor: 0xe79a70,
  });
  return createSceneryLevel(context, {
    id: "desert-world",
    design: DESERT_LEVEL_DESIGN,
    assetManifest: DESERT_WORLD.manifest,
  }, scenery);
}
