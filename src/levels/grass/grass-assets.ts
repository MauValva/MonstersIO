import {
  GAME_ASSETS,
  GRASS_WORLD_OBJECT_ASSETS,
  GRASS_WORLD_PLAYER_NEST_ASSET,
  GRASS_WORLD_PORTAL_ASSET,
  GRASS_WORLD_SCENE_ASSETS,
  GRASS_WORLD_SCENERY_ASSETS,
} from "../../assets";
import type { SceneAssetManifest } from "../../assets/scene-asset-types";

export const GRASS_WORLD_ASSET_MANIFEST: SceneAssetManifest = {
  sceneId: "grass-world",
  assets: [
    { id: "playerEvolutionTexture", path: GAME_ASSETS.playerFallback, scope: "SCENE" },
    { id: "grassWorldPlayerNest", path: GRASS_WORLD_PLAYER_NEST_ASSET, scope: "SCENE" },
    { id: "grassWorldPortal", path: GRASS_WORLD_PORTAL_ASSET, scope: "SCENE" },
    { id: "grassWorldEnemyBat", path: GRASS_WORLD_SCENE_ASSETS.enemyBat, scope: "SCENE" },
    { id: "grassWorldEnemyRed", path: GRASS_WORLD_SCENE_ASSETS.enemyRed, scope: "SCENE" },
    { id: "grassWorldEnemyNest01", path: GRASS_WORLD_OBJECT_ASSETS["ninho-inimigo-1"], scope: "SCENE" },
    { id: "grassWorldEnemyNest02", path: GRASS_WORLD_OBJECT_ASSETS["ninho-inimigo-2"], scope: "SCENE" },
    { id: "grassWorldCloud", path: GRASS_WORLD_SCENE_ASSETS.cloud, scope: "SCENE" },
  ],
};

export const grassSceneryId = (name: string) => `grassScenery:${name}`;

export const grassObjectId = (name: string) => `grassObject:${name}`;

/** Only the rocks use dedicated shadow textures. */
const GRASS_OBJECT_NAMES = [
  "placa-base",
  "placa-cadeado",
  "mina-base",
  "mina-ouro",
  "mina-aviso",
  "base-melhorias",
  "pedra-grande",
  "pedra-grande-sombra",
  "pedra-media",
  "pedra-media-sombra",
] as const;

/** Kept apart from the manifest above, which loads at startup for every world. */
export const GRASS_SCENERY_MANIFEST: SceneAssetManifest = {
  sceneId: "grass-world",
  assets: [
    ...Object.entries(GRASS_WORLD_SCENERY_ASSETS).map(([name, path]) => ({
      id: grassSceneryId(name),
      path,
      scope: "SCENE" as const,
    })),
    ...GRASS_OBJECT_NAMES.map((name) => ({
      id: grassObjectId(name),
      path: GRASS_WORLD_OBJECT_ASSETS[name],
      scope: "SCENE" as const,
    })),
  ],
};
