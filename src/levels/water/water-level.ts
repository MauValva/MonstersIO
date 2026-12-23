import { Container, type Sprite, type Texture } from "pixi.js";
import type { SceneContext } from "../../game/scene-context";
import { createWaterWorldScene } from "../../world/water-world-scene";
import { createBushes } from "../../world/world-scene";
import { createSceneryLevel } from "../scenery-level";
import { WATER_WORLD_ASSET_MANIFEST } from "./water-assets";
import { WATER_LEVEL_DESIGN } from "./water-level-design";

export type WaterWorldLevel = ReturnType<typeof createWaterWorldLevel>;

export function createWaterWorldLevel(assets: {
  groundAtlas: Texture;
  groundPath: string;
  marker: Sprite;
  hideoutTexture: Texture;
}, context: SceneContext) {
  const root = createWaterWorldScene(
    assets.groundAtlas,
    assets.groundPath,
    assets.marker,
  );
  assets.marker.visible = false;
  const obstacles = new Container();
  obstacles.label = "water-hideouts";
  const bushes = createBushes(
    obstacles,
    assets.hideoutTexture,
    WATER_LEVEL_DESIGN.hideouts ?? [],
    true,
  );

  const setMarkerVisible = (visible: boolean) => {
    assets.marker.visible = visible;
  };

  return createSceneryLevel(context, {
    id: "water-world",
    design: WATER_LEVEL_DESIGN,
    assetManifest: WATER_WORLD_ASSET_MANIFEST,
  }, {
    root,
    obstacles,
    bushes,
    marker: assets.marker,
    showMarker: () => setMarkerVisible(true),
    hideMarker: () => setMarkerVisible(false),
  }, setMarkerVisible);
}
