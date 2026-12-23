import {
  GAME_ASSETS,
  GRASS_WORLD_PLAYER_NEST_ASSET,
  GRASS_WORLD_PORTAL_ASSET,
  GRASS_WORLD_SCENE_ASSETS,
  GRASS_WORLD_SCENERY_ASSETS,
} from "../../assets";
import type { SceneAssetManifest } from "../../assets/scene-asset-types";

export const GRASS_WORLD_ASSET_MANIFEST: SceneAssetManifest = {
  sceneId: "grass-world",
  assets: [
    { id: "playerEvolutionTexture", path: GAME_ASSETS.player, scope: "SCENE" },
    { id: "grassWorldPlayerNest", path: GRASS_WORLD_PLAYER_NEST_ASSET, scope: "SCENE" },
    { id: "grassWorldPortal", path: GRASS_WORLD_PORTAL_ASSET, scope: "SCENE" },
    { id: "grassWorldEnemyBat", path: GRASS_WORLD_SCENE_ASSETS.enemyBat, scope: "SCENE" },
    { id: "grassWorldEnemyRed", path: GRASS_WORLD_SCENE_ASSETS.enemyRed, scope: "SCENE" },
    { id: "grassWorldEnemyNest01", path: GRASS_WORLD_SCENE_ASSETS.nest01, scope: "SCENE" },
    { id: "grassWorldEnemyNest02", path: GRASS_WORLD_SCENE_ASSETS.nest02, scope: "SCENE" },
    { id: "grassWorldCloud", path: GRASS_WORLD_SCENE_ASSETS.cloud, scope: "SCENE" },
  ],
};

export const grassSceneryId = (name: string) => `grassScenery:${name}`;

/** Kept apart from the manifest above, which loads at startup for every world. */
export const GRASS_SCENERY_MANIFEST: SceneAssetManifest = {
  sceneId: "grass-world",
  assets: Object.entries(GRASS_WORLD_SCENERY_ASSETS).map(([name, path]) => ({
    id: grassSceneryId(name),
    path,
    scope: "SCENE",
  })),
};
