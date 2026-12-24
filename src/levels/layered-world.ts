import type { SceneAssetRegistry } from "../assets/scene-asset-registry";
import type { SceneContext } from "../game/scene-context";
import type { FixedShadowStyle } from "../world/world-scenery";
import { getStageVisualScale } from "../config/game-config";
import type { WorldData } from "./level-types";
import { createLayeredScenery, createSceneryLevel } from "./scenery-level";
import { WATER_NEST_SIZE, WATER_PORTAL_SIZE, WATER_WORLD } from "./water/water-level";
import { createWaterLayoutDesign } from "./water/water-level-design";
import { getPlayerFallbackPath } from "../assets";
import { WORLD_CREATURES } from "../config/world-creatures";
import type { SceneAssetManifest } from "../assets/scene-asset-types";
import type { LevelId } from "./level-types";

export function createLayeredManifests(
  sceneId: LevelId, prefix: string, scenery: Record<string, string>, objects: Record<string, string>,
  fallbacks: string[],
) {
  const sceneryId = (name: string) => prefix + "Scenery:" + name;
  const objectId = (name: string) => prefix + "Object:" + name;
  const rivalFallbackId = (index: number) => prefix + "RivalFallback:" + index;
  const world: SceneAssetManifest = {
    sceneId,
    assets: [
      { id: prefix + "WorldPlayerNest", path: scenery.ninho, scope: "SCENE" },
      { id: prefix + "WorldPortal", path: scenery.portal, scope: "SCENE" },
      { id: prefix + "WorldPlayerFallback", path: getPlayerFallbackPath(WORLD_CREATURES[sceneId][0]), scope: "SCENE" },
      ...fallbacks.map((path, index) => ({ id: rivalFallbackId(index), path, scope: "SCENE" as const })),
      { id: prefix + "WorldEnemyNest01", path: objects["ninho-inimigo-1"], scope: "SCENE" },
      { id: prefix + "WorldEnemyNest02", path: objects["ninho-inimigo-2"], scope: "SCENE" },
    ],
  };
  const layers: SceneAssetManifest = {
    sceneId,
    assets: [
      ...Object.entries(scenery).filter(([name]) => !name.startsWith("ninho") && !name.startsWith("portal"))
        .map(([name, path]) => ({ id: sceneryId(name), path, scope: "SCENE" as const })),
      ...Object.entries(objects).filter(([name]) => !name.startsWith("ninho-inimigo"))
        .map(([name, path]) => ({ id: objectId(name), path, scope: "SCENE" as const })),
    ],
  };
  return { world, layers, sceneryId, objectId, rivalFallbackId };
}

type LayeredWorldOptions = {
  design: ReturnType<typeof createWaterLayoutDesign>;
  manifests: ReturnType<typeof createLayeredManifests>;
  shadowColor: number;
  fallbackColor: number;
  /** Width / height of the hideout image and of its cover. */
  hideout: { proportion: number; coverProportion: number };
  /** The last world never previews the next portal nor unlocks the sign. */
  last: boolean;
};

export function createLayeredWorld(
  { design, manifests, shadowColor, fallbackColor, hideout, last }: LayeredWorldOptions,
) {
  const { world: manifest, layers, sceneryId, objectId, rivalFallbackId } = manifests;
  const { worldId } = design;
  const prefix = worldId.split("-")[0] + "World";
  const shadow: FixedShadowStyle = { color: shadowColor, alpha: 0.5 };
  const data: WorldData = {
    manifest,
    playerFallback: prefix + "PlayerFallback",
    rivalVisuals: {
      enemyFrames: [0, 1].map(rivalFallbackId),
      enemyNestFrames: [prefix + "EnemyNest01", prefix + "EnemyNest02"],
      preserveAspectRatio: true,
      nestSize: 265,
      hideCloud: true,
    },
    nest: {
      texture: prefix + "PlayerNest",
      size: WATER_NEST_SIZE,
      previewGroundY: (_stageIndex, _stageScale, previewY) => 34 - previewY,
    },
    portal: { texture: prefix + "Portal", size: WATER_PORTAL_SIZE, ...(!last && { nestPreviewWidth: WATER_WORLD.portal.nestPreviewWidth }) },
    actorShadow: shadow,
    tutorial: { worldId, enabled: false, objectives: [] },
    sign: last ? null : { evolutionCount: 10, refreshOnEntry: true },
    openingChase: false,
    rivalsUnlockStageIndex: 0,
    upgradeTutorial: false,
    eggVisualScale: getStageVisualScale,
    lateEggSpawn: { fromStageIndex: 6, extraEggs: 16, extraPerZone: 2, unchangedZone: design.eggs.spawnZones[0].name },
    firstFugitiveFromRegions: true,
    showMineMarkers: false,
    unlockMineOnEvolution: true,
    legacyNestIndicator: true,
  };
  function createLevel(context: SceneContext, assets: SceneAssetRegistry) {
    const scenery = createLayeredScenery(assets, {
      manifest: layers, sceneryId, objectId, hasSign: !last,
      hideouts: { positions: design.hideouts, ...hideout },
      shadow, fallbackColor,
    });
    return createSceneryLevel(context, { id: worldId, design, assetManifest: manifest }, scenery);
  }
  return { data, createLevel };
}
