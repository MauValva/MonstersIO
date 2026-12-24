import type { SceneAssetRegistry } from "../../assets/scene-asset-registry";
import type { SceneContext } from "../../game/scene-context";
import type { FixedShadowStyle } from "../../world/world-scenery";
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

export const WATER_SHADOW_STYLE: FixedShadowStyle = { color: 0x0b2f52, alpha: 0.5 };
export const WATER_NEST_SIZE = { width: 209, height: 185 };
// The evolution cutscene was framed around the original portal's dimensions.
export const WATER_PORTAL_SIZE = { width: 340, height: 285 };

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
