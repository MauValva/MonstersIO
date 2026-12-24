import type { SceneAssetRegistry } from "../../assets/scene-asset-registry";
import type { SceneContext } from "../../game/scene-context";
import type { WorldData } from "../level-types";
import { createLayeredScenery, createSceneryLevel } from "../scenery-level";
import {
  GRASS_SCENERY_MANIFEST,
  GRASS_WORLD_ASSET_MANIFEST,
  grassObjectId,
  grassSceneryId,
} from "./grass-assets";
import { GRASS_LEVEL_DESIGN } from "./grass-level-design";
import { GRASS_HIDEOUTS, GRASS_SCENERY_SHADOW } from "./grass-scenery";

export type GrassWorldLevel = ReturnType<typeof createGrassWorldLevel>;

// The player and rivals without their own cloud share this startup asset.
export const DEFAULT_PLAYER_CLOUD = "grassWorldCloud";

const previewGroundFractions = [
  0.004, 0.007, 0, 0.004, 0.022, 0.007, 0.007, 0, 0.015, 0.002,
];

export const GRASS_WORLD: WorldData = {
  manifest: GRASS_WORLD_ASSET_MANIFEST,
  playerFallback: "playerEvolutionTexture",
  rivalVisuals: {
    enemyFrames: ["grassWorldEnemyRed", "grassWorldEnemyBat"],
    enemyNestFrames: ["grassWorldEnemyNest01", "grassWorldEnemyNest02"],
    preserveAspectRatio: false,
    nestSize: 265,
    hideCloud: false,
  },
  nest: {
    texture: "grassWorldPlayerNest",
    previewGroundY(stageIndex, stageScale) {
      const fraction = previewGroundFractions[Math.min(stageIndex, previewGroundFractions.length - 1)];
      const offset = [3, 4, 5].includes(stageIndex) ? 12 : 0;
      return -150 + offset + 226 * stageScale * (0.5 - fraction);
    },
  },
  portal: { texture: "grassWorldPortal", nestPreviewWidth: 300 },
  tutorial: {
    worldId: "grass-world",
    enabled: true,
    objectives: [
      { id: "opening-egg-collection", target: "EGG" },
      { id: "opening-nest-deposit", target: "NEST" },
      { id: "hide-in-bush", target: "BUSH" },
      { id: "recover-from-enemy", target: "ENEMY" },
      { id: "collect-magnet", target: "MAGNET" },
      { id: "visit-egg-mine", target: "GOLD_MINE" },
      { id: "upgrade-station", target: "UPGRADE" },
    ],
  },
  sign: { evolutionCount: 10, refreshOnEntry: false, alwaysLocked: false },
  openingChase: true,
  rivalsUnlockStageIndex: 1,
  upgradeTutorial: true,
  firstFugitiveFromRegions: false,
  fugitiveBatchStageIndex: 7,
  showMineMarkers: true,
  unlockMineOnEvolution: false,
  legacyNestIndicator: false,
};

export function createGrassWorldLevel(context: SceneContext, assets: SceneAssetRegistry) {
  const scenery = createLayeredScenery(assets, {
    manifest: GRASS_SCENERY_MANIFEST,
    sceneryId: grassSceneryId,
    objectId: grassObjectId,
    hideouts: GRASS_HIDEOUTS,
    shadow: GRASS_SCENERY_SHADOW,
  });
  return createSceneryLevel(context, {
    id: "grass-world",
    design: GRASS_LEVEL_DESIGN,
    assetManifest: GRASS_WORLD.manifest,
  }, scenery);
}
