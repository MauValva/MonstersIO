import { CREATURE_MENU_POSES, GAME_ASSETS } from "../assets";
import type { SceneAssetManifest } from "./scene-asset-types";

const shared = (id: string, path: string) => ({ id, path, scope: "SHARED" as const });

export function creaturePoseId(creature: string) {
  return "creaturePose:" + creature;
}

export const SHARED_ASSET_MANIFEST: SceneAssetManifest = {
  sceneId: "shared",
  assets: [
    ...Object.entries(CREATURE_MENU_POSES).map(([creature, path]) => shared(creaturePoseId(creature), path)),
    shared("upgradeUiTexture", GAME_ASSETS.upgradeUi),
    shared("upgradeBaseTexture", GAME_ASSETS.upgradeBase),
    shared("eggTexture", GAME_ASSETS.eggs),
    shared("featuresTexture", GAME_ASSETS.features),
    shared("hudTexture", GAME_ASSETS.hud),
    shared("evolutionUiTexture", GAME_ASSETS.evolutionUi),
  ],
};
