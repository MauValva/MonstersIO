import { Container, Sprite, Texture } from "pixi.js";
import type { ShadowCaster } from "./actor-shadows";
import { IMAGE_SCALE, SHADOW_DROP } from "./world-scenery";

/** The object art of one world; every world uses these names, sizes and pivots. */
export type WorldObjectArt = {
  signBase?: Texture;
  signLock?: Texture;
  mineBase: Texture;
  mineGold: Texture;
  mineWarning: Texture;
  upgradeBase: Texture;
};

/** The part of a level that says which art its world uses, if it has its own. */
export type WorldObjectSource = {
  loadScenery?(): Promise<void>;
  getObjectArt?(): WorldObjectArt | null;
};

/** Where the counter sits on the drawn board, from the pivot of the sign. */
const COUNTER_ON_ART = { x: 4, y: 45, rotation: (-6 * Math.PI) / 180 };
/** Where the station's texts sit around its base, from the pivot. */
const UPGRADE_LABELS_ON_ART = { title: { x: 0, y: -124 }, alert: { x: 84, y: -84 } };
/** The sign of the passage to the next world, with the counter written on it. */
export function createWorldSign(
  counter: Container,
  position: { x: number; y: number },
) {
  const node = new Container();
  node.position.set(position.x, position.y);
  const base = new Sprite(Texture.EMPTY);
  const lock = new Sprite(Texture.EMPTY);
  base.anchor.set(0.5);
  lock.anchor.set(0.5);
  base.scale.set(1 / IMAGE_SCALE);
  lock.scale.set(1 / IMAGE_SCALE);
  counter.position.copyFrom(COUNTER_ON_ART);
  counter.rotation = COUNTER_ON_ART.rotation;
  node.addChild(base, lock, counter);
  let locked = true;

  function setArt(art: WorldObjectArt | null) {
    base.texture = art?.signBase ?? Texture.EMPTY;
    lock.texture = art?.signLock ?? Texture.EMPTY;
    base.visible = counter.visible = base.texture !== Texture.EMPTY;
    lock.visible = locked && base.visible;
  }

  function setLocked(value: boolean) {
    locked = value;
    lock.visible = locked && base.texture !== Texture.EMPTY;
  }

  setArt(null);
  return { node, shadowSprite: base, setArt, setLocked };
}

/**
 * The arrow over a mine spot. The caller animates `node`, so the size of the art
 * stays on the sprite inside it.
 */
export function createMineWarning(position: { x: number; y: number }) {
  const node = new Container();
  node.position.set(position.x, position.y);
  const sprite = new Sprite(Texture.EMPTY);
  sprite.anchor.set(0.5, 1);
  node.addChild(sprite);
  sprite.scale.set(1 / IMAGE_SCALE);

  return {
    node,
    shadowSprite: sprite,
    setArt(art: WorldObjectArt | null) {
      sprite.texture = art?.mineWarning ?? Texture.EMPTY;
    },
  };
}

/** The upgrade station's base, with its texts placed around it. */
export function createUpgradeBase(labels: { title: Container; alert: Container }) {
  const sprite = new Sprite(Texture.EMPTY);
  sprite.anchor.set(0.5);
  sprite.scale.set(1 / IMAGE_SCALE);
  labels.title.position.copyFrom(UPGRADE_LABELS_ON_ART.title);
  labels.alert.position.copyFrom(UPGRADE_LABELS_ON_ART.alert);

  return {
    sprite,
    shadowSprite: sprite,
    setArt(art: WorldObjectArt | null) {
      sprite.texture = art?.upgradeBase ?? Texture.EMPTY;
      labels.title.renderable = art !== null;
      labels.alert.renderable = art !== null;
    },
  };
}

type WorldObject = { shadowSprite: Sprite; setArt(art: WorldObjectArt | null): void };

/** Swaps the art of all the objects when a world is entered. */
export function createWorldObjects(objects: readonly WorldObject[]) {
  let entry = 0;
  const show = (art: WorldObjectArt | null) => {
    for (const object of objects) object.setArt(art);
  };

  function enter(level: WorldObjectSource) {
    const current = ++entry;
    show(level.getObjectArt?.() ?? null);
    level.loadScenery?.().then(
      () => {
        if (current === entry) show(level.getObjectArt?.() ?? null);
      },
      (error: unknown) => console.error("World object art failed to load", error),
    );
  }

  const shadowCasters = (): ShadowCaster[] =>
    objects.map(({ shadowSprite }) => ({ sprite: shadowSprite, drop: SHADOW_DROP.object }));

  return { enter, shadowCasters };
}
