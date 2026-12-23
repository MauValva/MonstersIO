import { Container, Sprite, Texture } from "pixi.js";
import type { ShadowCaster } from "./actor-shadows";
import { IMAGE_SCALE, SHADOW_DROP } from "./world-scenery";

/** The object art of one world; every world uses these names, sizes and pivots. */
export type WorldObjectArt = {
  signBase: Texture;
  signLock: Texture;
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

type CounterPlacement = { x: number; y: number; rotation: number };

/** Where the counter sits on the drawn board, from the pivot of the sign. */
const COUNTER_ON_ART = { x: 4, y: 45, rotation: (-6 * Math.PI) / 180 };
const LEGACY_SIGN_SIZE = { width: 205, height: 179 };
const LEGACY_UPGRADE_WIDTH = 172;
/** Where the station's texts sit around its base, from the pivot. */
const UPGRADE_LABELS_ON_ART = { title: { x: 0, y: -124 }, alert: { x: 84, y: -84 } };
const LEGACY_UPGRADE_LABELS = { title: { x: 0, y: -92 }, alert: { x: 58, y: -58 } };

/** The sign of the passage to the next world, with the counter written on it. */
export function createWorldSign(
  legacy: { texture: Texture; counter: CounterPlacement },
  counter: Container,
  position: { x: number; y: number },
) {
  const node = new Container();
  node.position.set(position.x, position.y);
  const base = new Sprite(legacy.texture);
  const lock = new Sprite(Texture.EMPTY);
  base.anchor.set(0.5);
  lock.anchor.set(0.5);
  node.addChild(base, lock);
  let drawn = false;
  let locked = true;

  function setArt(art: WorldObjectArt | null) {
    drawn = art !== null;
    lock.visible = drawn && locked;
    if (art) {
      base.texture = art.signBase;
      lock.texture = art.signLock;
      base.scale.set(1 / IMAGE_SCALE);
      lock.scale.set(1 / IMAGE_SCALE);
      counter.position.set(position.x + COUNTER_ON_ART.x, position.y + COUNTER_ON_ART.y);
      counter.rotation = COUNTER_ON_ART.rotation;
    } else {
      base.texture = legacy.texture;
      base.setSize(LEGACY_SIGN_SIZE.width, LEGACY_SIGN_SIZE.height);
      counter.position.set(legacy.counter.x, legacy.counter.y);
      counter.rotation = legacy.counter.rotation;
    }
  }

  function setLocked(value: boolean) {
    locked = value;
    lock.visible = drawn && locked;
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
  let legacy = Texture.EMPTY;
  let art: WorldObjectArt | null = null;

  function apply() {
    sprite.texture = art ? art.mineWarning : legacy;
    sprite.scale.set(art ? 1 / IMAGE_SCALE : 1);
  }

  return {
    node,
    shadowSprite: sprite,
    setArt(next: WorldObjectArt | null) {
      art = next;
      apply();
    },
    setLegacyTexture(texture: Texture) {
      legacy = texture;
      apply();
    },
  };
}

/**
 * The upgrade station's base, with its texts placed around it. Its old art arrives
 * late, with the menu images.
 */
export function createUpgradeBase(labels: { title: Container; alert: Container }) {
  const sprite = new Sprite(Texture.EMPTY);
  sprite.anchor.set(0.5);
  let legacy = Texture.EMPTY;
  let art: WorldObjectArt | null = null;

  function apply() {
    const places = art ? UPGRADE_LABELS_ON_ART : LEGACY_UPGRADE_LABELS;
    labels.title.position.copyFrom(places.title);
    labels.alert.position.copyFrom(places.alert);
    if (art) {
      sprite.texture = art.upgradeBase;
      sprite.scale.set(1 / IMAGE_SCALE);
      return;
    }
    sprite.texture = legacy;
    sprite.setSize(
      LEGACY_UPGRADE_WIDTH,
      LEGACY_UPGRADE_WIDTH * (legacy.height / Math.max(1, legacy.width)),
    );
  }

  apply();
  return {
    sprite,
    shadowSprite: sprite,
    setArt(next: WorldObjectArt | null) {
      art = next;
      apply();
    },
    setLegacyTexture(texture: Texture) {
      legacy = texture;
      apply();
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
