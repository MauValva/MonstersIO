import { Container, Mesh, Sprite } from "pixi.js";
import { CreatureView, loadCreatureResource, type CreatureResource } from "./creature-view";

const HEADING_RESPONSE = 16;
const TURN_RESPONSE = 12;
const FULL_TURN_SPEED = 10;

type PartPair = { source: Container; shadow: Container };

function cloneShadowPart(source: Container, pairs: PartPair[]): Container {
  // The shadow draws the same atlas and mesh buffers, without another pose sample.
  const shadow = source instanceof Mesh
    ? new Mesh({ geometry: source.geometry, texture: source.texture })
    : source instanceof Sprite
      ? new Sprite({ texture: source.texture, anchor: source.anchor })
      : new Container();
  pairs.push({ source, shadow });
  for (const child of source.children) shadow.addChild(cloneShadowPart(child, pairs));
  return shadow;
}

function syncShadowParts(pairs: readonly PartPair[]) {
  for (const { source, shadow } of pairs) {
    shadow.position.copyFrom(source.position);
    shadow.scale.copyFrom(source.scale);
    shadow.skew.copyFrom(source.skew);
    shadow.rotation = source.rotation;
    shadow.alpha = source.alpha;
    shadow.visible = source.visible;
  }
}

/** A second drawing of the creature, for the ground shadow; sync it after each pose. */
export function createCreatureShadow(source: Container) {
  const shadow = new Container();
  const pairs: PartPair[] = [];
  for (const part of source.children) shadow.addChild(cloneShadowPart(part, pairs));
  const sync = () => syncShadowParts(pairs);
  sync();
  return {
    sync,
    getCaster: (drop: number) => ({ source, shadow, drop }),
    destroy: () => shadow.destroy({ children: true }),
  };
}

const resources = new Map<string, Promise<CreatureResource | undefined>>();

function resourceKey(directory: string, evolution: number) {
  return `${directory.replace(/\/$/, "")}/evo${evolution}`;
}

export function loadAnimatedCreature(directory: string, evolution: number) {
  const key = resourceKey(directory, evolution);
  const existing = resources.get(key);
  if (existing) return existing;

  const pending = loadCreatureResource(directory, evolution).catch((error: unknown) => {
    if (resources.get(key) === pending) resources.delete(key);
    console.error(`Failed to load animated creature ${key}`, error);
    return undefined;
  });
  resources.set(key, pending);
  return pending;
}

export function getAnimatedCreatureResource(directory: string, evolution: number) {
  return resources.get(resourceKey(directory, evolution));
}

export function forgetAnimatedCreatureResource(directory: string, evolution: number) {
  // Existing views still own references to the atlas and frames.
  resources.delete(resourceKey(directory, evolution));
}

export function createAnimatedCreature(resource: CreatureResource, motion = { heading: 0, turn: 0 }) {
  const view = new CreatureView(resource);
  const shadow = createCreatureShadow(view.container);
  view.container.rotation = motion.heading;

  function update(dt: number, deltaX: number, deltaY: number) {
    if (dt <= 0) return;
    const speed = Math.hypot(deltaX, deltaY) / dt;
    let step = 0;
    if (speed > 0) {
      const difference = Math.atan2(deltaX, -deltaY) - motion.heading;
      const shortestArc = Math.atan2(Math.sin(difference), Math.cos(difference));
      step = shortestArc * (1 - Math.exp(-HEADING_RESPONSE * dt));
      motion.heading += step;
    }
    const targetTurn = Math.max(-1, Math.min(1, step / dt / FULL_TURN_SPEED));
    motion.turn += (targetTurn - motion.turn) * (1 - Math.exp(-TURN_RESPONSE * dt));
    view.container.rotation = motion.heading;
    view.update(dt, { speed, turn: motion.turn });
    shadow.sync();
  }

  return {
    container: view.container,
    update,
    getShadow: shadow.getCaster,
    destroy() {
      shadow.destroy();
      view.destroy();
    },
  };
}
