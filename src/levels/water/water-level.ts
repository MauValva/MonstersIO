import type { SceneAssetRegistry } from "../../assets/scene-asset-registry";
import type { SceneContext } from "../../game/scene-context";
import type { FixedShadowStyle } from "../../world/world-scenery";
import { getStageVisualScale } from "../../config/game-config";
import type { WorldData } from "../level-types";
import { createLayeredScenery, createSceneryLevel } from "../scenery-level";
import {
  WATER_SCENERY_MANIFEST,
  WATER_WORLD_ASSET_MANIFEST,
  waterObjectId,
  waterSceneryId,
} from "./water-assets";
import { WATER_LEVEL_DESIGN } from "./water-level-design";

export type WaterWorldLevel = ReturnType<typeof createWaterWorldLevel>;

const { hideouts = [] } = WATER_LEVEL_DESIGN;

const shadow: FixedShadowStyle = { color: 0x0b2f52, alpha: 0.5 };

export const WATER_NEST_SIZE = { width: 209, height: 185 };
// The evolution cutscene was framed around the original portal dimensions.
export const WATER_PORTAL_SIZE = { width: 340, height: 285 };

export const WATER_WORLD: WorldData = {
  manifest: WATER_WORLD_ASSET_MANIFEST,
  playerFallback: "waterWorldPlayerFallback",
  rivalVisuals: {
    enemyFrames: ["waterWorldEnemyOctopus", "waterWorldEnemyShark"],
    enemyNestFrames: ["waterWorldEnemyNest01", "waterWorldEnemyNest02"],
    preserveAspectRatio: true,
    nestSize: 265,
    hideCloud: true,
    cloudTextures: [null, "waterWorldEnemyCloud"],
  },
  nest: {
    texture: "waterWorldPlayerNest",
    size: WATER_NEST_SIZE,
    previewGroundY: (_stageIndex, _stageScale, previewY) => 34 - previewY,
  },
  portal: { texture: "waterWorldPortal", size: WATER_PORTAL_SIZE, nestPreviewWidth: 300 },
  actorShadow: shadow,
  tutorial: { worldId: "water-world", enabled: false, objectives: [] },
  sign: { evolutionCount: 10, refreshOnEntry: true, alwaysLocked: false },
  openingChase: false,
  rivalsUnlockStageIndex: 0,
  upgradeTutorial: false,
  eggVisualScale: getStageVisualScale,
  lateEggSpawn: { fromStageIndex: 6, extraEggs: 16, extraPerZone: 2, unchangedZone: "WATER_MC_NEST" },
  firstFugitiveFromRegions: true,
  showMineMarkers: false,
  unlockMineOnEvolution: true,
  legacyNestIndicator: true,
};

export function createWaterWorldLevel(context: SceneContext, assets: SceneAssetRegistry) {
  const scenery = createLayeredScenery(assets, {
    manifest: WATER_SCENERY_MANIFEST,
    sceneryId: waterSceneryId,
    objectId: waterObjectId,
    hideouts: {
      positions: hideouts,
      proportion: 194 / 200,
      coverProportion: 180 / 215,
    },
    shadow,
    fallbackColor: 0x3da5a8,
  });
  return createSceneryLevel(context, {
    id: "water-world",
    design: WATER_LEVEL_DESIGN,
    assetManifest: WATER_WORLD.manifest,
  }, scenery);
}
