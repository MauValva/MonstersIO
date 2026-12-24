import {
  DESERT_WORLD_OBJECT_ASSETS,
  DESERT_WORLD_SCENERY_ASSETS,
  getPlayerFallbackPath,
  DESERT_WORLD_RIVAL_FALLBACKS,
} from "../../assets";
import { WORLD_CREATURES } from "../../config/world-creatures";
import type { SceneAssetManifest } from "../../assets/scene-asset-types";

export const desertRivalFallbackId = (index: number) => "desertRivalFallback:" + index;

export const DESERT_WORLD_ASSET_MANIFEST: SceneAssetManifest = {
  sceneId: "desert-world",
  assets: [
    { id: "desertWorldPlayerNest", path: DESERT_WORLD_SCENERY_ASSETS.ninho, scope: "SCENE" },
    { id: "desertWorldPortal", path: DESERT_WORLD_SCENERY_ASSETS.portal, scope: "SCENE" },
    { id: "desertWorldPlayerFallback", path: getPlayerFallbackPath(WORLD_CREATURES["desert-world"][0]), scope: "SCENE" },
    ...DESERT_WORLD_RIVAL_FALLBACKS.map((path, index) => ({
      id: desertRivalFallbackId(index), path, scope: "SCENE" as const,
    })),
    { id: "desertWorldEnemyNest01", path: DESERT_WORLD_OBJECT_ASSETS["ninho-inimigo-1"], scope: "SCENE" },
    { id: "desertWorldEnemyNest02", path: DESERT_WORLD_OBJECT_ASSETS["ninho-inimigo-2"], scope: "SCENE" },
  ],
};

export const desertSceneryId = (name: string) => "desertScenery:" + name;
export const desertObjectId = (name: string) => "desertObject:" + name;

const DESERT_SCENERY_ASSETS = Object.fromEntries(
  Object.entries(DESERT_WORLD_SCENERY_ASSETS).filter(([name]) =>
    !name.startsWith("ninho") && !name.startsWith("portal")),
);
const DESERT_OBJECT_ASSETS = Object.entries(DESERT_WORLD_OBJECT_ASSETS)
  .filter(([name]) => !name.startsWith("ninho-inimigo"));

export const DESERT_SCENERY_MANIFEST: SceneAssetManifest = {
  sceneId: "desert-world",
  assets: [
    ...Object.entries(DESERT_SCENERY_ASSETS).map(([name, path]) => ({
      id: desertSceneryId(name), path, scope: "SCENE" as const,
    })),
    ...DESERT_OBJECT_ASSETS.map(([name, path]) => ({
      id: desertObjectId(name), path, scope: "SCENE" as const,
    })),
  ],
};
