import { Container, Graphics, type Texture } from "pixi.js";
import type { SceneAssetRegistry } from "../assets/scene-asset-registry";
import type { SceneAssetManifest } from "../assets/scene-asset-types";
import { WORLD } from "../config/game-config";
import type { SceneContext } from "../game/scene-context";
import type { Point } from "../game/types";
import { createBushCoverSystem } from "../world/bush-cover";
import type { ScatteredItem } from "../world/scatter";
import type { WorldObjectArt } from "../world/world-objects";
import type { Bush } from "../world/world-scene";
import {
  createLayeredHideouts,
  drawGround,
  drawScatteredItems,
  type FixedShadowStyle,
} from "../world/world-scenery";
import type { Level, LevelId } from "./level-types";
import type { WorldLevelDesignConfig } from "./world-level-design";

type LevelScenery = {
  root: Container;
  obstacles: Container;
  bushes: Bush[];
  loadScenery?(): Promise<void>;
};

export function createSceneryLevel<Id extends LevelId, Scenery extends LevelScenery>(
  context: SceneContext,
  config: { id: Id; design: WorldLevelDesignConfig; assetManifest: SceneAssetManifest },
  scenery: Scenery,
) {
  const { root, obstacles, bushes, loadScenery } = scenery;
  root.label = `level-${config.id}`;
  root.visible = false;
  obstacles.visible = false;
  context.layers.scenes.addChild(root);
  // Covers live outside the scene root so that they can hide gameplay actors.
  context.layers.world.addChild(obstacles);

  const setVisible = (visible: boolean) => {
    root.visible = visible;
    obstacles.visible = visible;
  };
  const dispose = () => {
    root.destroy({ children: true });
    obstacles.destroy({ children: true });
  };

  return {
    ...scenery,
    ...config,
    context,
    ...createBushCoverSystem(obstacles, bushes),
    enter() {
      setVisible(true);
      loadScenery?.().catch((error: unknown) =>
        console.error(`${config.id} scenery failed to load`, error));
    },
    exit() {
      setVisible(false);
    },
    update() {},
    dispose,
    destroy: dispose,
  } satisfies Level;
}

type LayeredSceneryConfig = {
  manifest: SceneAssetManifest;
  sceneryId(name: string): string;
  objectId(name: string): string;
  hideouts: { positions: readonly Point[]; proportion: number; coverProportion?: number };
  fallbackColor?: number;
  legacyObjects?: boolean;
  shadow: FixedShadowStyle;
  details: readonly ScatteredItem[];
  ornaments: readonly ScatteredItem[];
  rocks: readonly ScatteredItem[];
};

export function createLayeredScenery(assets: SceneAssetRegistry, config: LayeredSceneryConfig) {
  const root = new Container();
  const floor = new Container();
  const shadows = new Container();
  const ornaments = new Container();
  const hideoutBases = new Container();
  const fallback = config.fallbackColor === undefined ? null : new Graphics()
    .rect(0, WORLD.top, WORLD.width, WORLD.bottom - WORLD.top).fill(config.fallbackColor);
  if (fallback) root.addChild(fallback);
  root.addChild(floor, shadows, ornaments, hideoutBases);
  const obstacles = new Container();
  const { bushes, setTextures } = createLayeredHideouts(
    { shadows, bases: hideoutBases, covers: obstacles },
    config.hideouts.positions,
    config.hideouts.proportion,
    config.shadow,
    config.hideouts.coverProportion,
  );

  const object = (name: string) => assets.get(config.objectId(name));
  const image = (name: string) => assets.get(config.sceneryId(name));
  const imagesOf = (
    items: readonly ScatteredItem[],
    texture: (name: string) => Texture,
    suffix = "",
  ): Record<string, Texture> =>
    Object.fromEntries(items.map(({ kind }) => [kind, texture(kind + suffix)]));

  let objectArt: WorldObjectArt | null = null;
  function drawScenery() {
    if (!config.legacyObjects) objectArt = {
      signBase: object("placa-base"),
      signLock: object("placa-cadeado"),
      mineBase: object("mina-base"),
      mineGold: object("mina-ouro"),
      mineWarning: object("mina-aviso"),
      upgradeBase: object("base-melhorias"),
    };
    drawGround(floor, {
      ground: image("chao"),
      outside: image("fora"),
      borders: [image("borda-1"), image("borda-2")],
      corner: image("canto"),
    });
    drawScatteredItems(floor, config.details, imagesOf(config.details, image));
    drawScatteredItems(ornaments, config.ornaments, imagesOf(config.ornaments, image), {
      layer: shadows,
      textures: imagesOf(config.ornaments, image, "-sombra"),
      style: config.shadow,
    });
    drawScatteredItems(ornaments, config.rocks, imagesOf(config.rocks, object), {
      layer: shadows,
      textures: imagesOf(config.rocks, object, "-sombra"),
      style: config.shadow,
    });
    setTextures({
      base: image("esconderijo-base"),
      cover: image("esconderijo-copa"),
      shadow: image("esconderijo-sombra"),
    });
    fallback?.destroy();
  }

  let scenery: Promise<void> | null = null;
  const loadScenery = () => {
    scenery ??= assets.loadManifest(config.manifest).then(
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

  return { root, obstacles, bushes, loadScenery, getObjectArt: () => objectArt };
}
