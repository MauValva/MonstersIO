import type { SceneAssetRegistry } from "../../assets/scene-asset-registry";
import type { SceneContext } from "../../game/scene-context";
import { createLayeredScenery, createSceneryLevel } from "../scenery-level";
import {
  GRASS_SCENERY_MANIFEST,
  GRASS_WORLD_ASSET_MANIFEST,
  grassObjectId,
  grassSceneryId,
} from "./grass-assets";
import { GRASS_LEVEL_DESIGN } from "./grass-level-design";
import {
  GRASS_DETAILS,
  GRASS_HIDEOUTS,
  GRASS_ORNAMENTS,
  GRASS_ROCKS,
  GRASS_SCENERY_SHADOW,
} from "./grass-scenery";

export type GrassWorldLevel = ReturnType<typeof createGrassWorldLevel>;

export function createGrassWorldLevel(context: SceneContext, assets: SceneAssetRegistry) {
  const scenery = createLayeredScenery(assets, {
    manifest: GRASS_SCENERY_MANIFEST,
    sceneryId: grassSceneryId,
    objectId: grassObjectId,
    hideouts: GRASS_HIDEOUTS,
    shadow: GRASS_SCENERY_SHADOW,
    details: GRASS_DETAILS,
    ornaments: GRASS_ORNAMENTS,
    rocks: GRASS_ROCKS,
  });
  return createSceneryLevel(context, {
    id: "grass-world",
    design: GRASS_LEVEL_DESIGN,
    assetManifest: GRASS_WORLD_ASSET_MANIFEST,
  }, scenery);
}
