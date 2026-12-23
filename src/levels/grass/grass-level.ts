import { Container, type Texture } from "pixi.js";
import type { SceneAssetRegistry } from "../../assets/scene-asset-registry";
import { PLANT_POSITIONS } from "../../config/game-config";
import type { SceneContext } from "../../game/scene-context";
import type { Point } from "../../game/types";
import { createBushCoverSystem } from "../../world/bush-cover";
import type { ScatteredItem } from "../../world/scatter";
import type { WorldObjectArt } from "../../world/world-objects";
import type { Bush } from "../../world/world-scene";
import {
  createLayeredHideouts,
  drawGround,
  drawScatteredItems,
} from "../../world/world-scenery";
import type { Level } from "../level-types";
import {
  GRASS_SCENERY_MANIFEST,
  GRASS_WORLD_ASSET_MANIFEST,
  grassObjectId,
  grassSceneryId,
} from "./grass-assets";
import { GRASS_LEVEL_DESIGN } from "./grass-level-design";
import {
  GRASS_DETAILS,
  GRASS_HIDEOUT_PROPORTION,
  GRASS_ORNAMENTS,
  GRASS_ROCKS,
} from "./grass-scenery";

export type GrassWorldLevel = Level & {
  id: "grass-world";
  obstacles: Container;
  bushes: Bush[];
  getCover(point: Point): number;
  getNearestBush(point: Point): Bush;
  setHideFeedback(point: Point, hidden: boolean): void;
  refreshVisualScale(scale: number): void;
  loadScenery(): Promise<void>;
  getObjectArt(): WorldObjectArt | null;
};

export function createGrassWorldLevel(
  context: SceneContext,
  assets: SceneAssetRegistry,
): GrassWorldLevel {
  const root = new Container();
  root.label = "level-grass-world";
  root.visible = false;
  const floor = new Container();
  const shadows = new Container();
  const ornaments = new Container();
  const hideoutBases = new Container();
  root.addChild(floor, shadows, ornaments, hideoutBases);
  context.layers.scenes.addChild(root);
  // The covers live outside the scene root so they can hide gameplay actors.
  // Keep them hidden until Grass World is entered; otherwise they would show
  // when Water World is the start scene.
  const obstacles = new Container();
  obstacles.visible = false;
  context.layers.world.addChild(obstacles);

  const { bushes, setTextures } = createLayeredHideouts(
    { shadows, bases: hideoutBases, covers: obstacles },
    PLANT_POSITIONS,
    GRASS_HIDEOUT_PROPORTION,
  );
  const { getCover, getNearestBush, setHideFeedback, refreshVisualScale } =
    createBushCoverSystem(obstacles, bushes);

  let objectArt: WorldObjectArt | null = null;

  function drawScenery() {
    const object = (name: string) => assets.get(grassObjectId(name));
    objectArt = {
      signBase: object("placa-base"),
      signLock: object("placa-cadeado"),
      mineBase: object("mina-base"),
      mineGold: object("mina-ouro"),
      mineWarning: object("mina-aviso"),
      upgradeBase: object("base-melhorias"),
    };
    const image = (name: string) => assets.get(grassSceneryId(name));
    const imagesOf = (items: readonly ScatteredItem[], suffix = ""): Record<string, Texture> =>
      Object.fromEntries(items.map(({ kind }) => [kind, image(kind + suffix)]));
    drawGround(floor, {
      ground: image("chao"),
      outside: image("fora"),
      borders: [image("borda-1"), image("borda-2")],
      corner: image("canto"),
    });
    drawScatteredItems(floor, GRASS_DETAILS, imagesOf(GRASS_DETAILS));
    drawScatteredItems(ornaments, GRASS_ORNAMENTS, imagesOf(GRASS_ORNAMENTS), {
      layer: shadows,
      textures: imagesOf(GRASS_ORNAMENTS, "-sombra"),
    });
    const rockImages = (suffix = "") =>
      Object.fromEntries(GRASS_ROCKS.map(({ kind }) => [kind, object(kind + suffix)]));
    drawScatteredItems(ornaments, GRASS_ROCKS, rockImages(), {
      layer: shadows,
      textures: rockImages("-sombra"),
    });
    setTextures({
      base: image("esconderijo-base"),
      cover: image("esconderijo-copa"),
      shadow: image("esconderijo-sombra"),
    });
  }

  let scenery: Promise<void> | null = null;
  const loadScenery = () => {
    scenery ??= assets.loadManifest(GRASS_SCENERY_MANIFEST).then(
      () => {
        if (!root.destroyed) drawScenery();
      },
      (error: unknown) => {
        // Let the next entry try again.
        scenery = null;
        throw error;
      },
    );
    return scenery;
  };

  const dispose = () => {
    root.destroy({ children: true });
    obstacles.destroy({ children: true });
  };

  return {
    id: "grass-world",
    root,
    design: GRASS_LEVEL_DESIGN,
    assetManifest: GRASS_WORLD_ASSET_MANIFEST,
    context,
    obstacles,
    bushes,
    getCover,
    getNearestBush,
    setHideFeedback,
    refreshVisualScale,
    loadScenery,
    getObjectArt: () => objectArt,
    enter() {
      root.visible = true;
      obstacles.visible = true;
      loadScenery().catch((error: unknown) => console.error("Grass scenery failed to load", error));
    },
    exit() {
      root.visible = false;
      obstacles.visible = false;
    },
    update() {},
    dispose,
    destroy: dispose,
  };
}
