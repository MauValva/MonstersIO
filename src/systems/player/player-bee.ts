import { Container, Mesh, Sprite } from "pixi.js";
import { PLAYER_BEE_DIRECTORY, PLAYER_BEE_EVOLUTIONS } from "../../assets";
import { CreatureView, loadCreatureResource, type CreatureResource } from "../creatures/creature-view";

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

export function createPlayerBee(
  player: Container,
  getGrassWorldActive: () => boolean,
  getStageIndex: () => number,
  setActive: (active: boolean) => void,
) {
  const resources = new Map<number, Promise<CreatureResource | undefined>>();
  let requestedEvolution: number | undefined;
  let requestId = 0;
  let active: { view: CreatureView; shadow: Container; pairs: PartPair[] } | undefined;
  let heading = 0;
  let turn = 0;

  function getEvolution() {
    const evolution = getStageIndex() + 1;
    return getGrassWorldActive() && evolution >= 1 && evolution <= PLAYER_BEE_EVOLUTIONS
      ? evolution
      : undefined;
  }

  function load(evolution: number) {
    const existing = resources.get(evolution);
    if (existing) return existing;
    const pending = loadCreatureResource(PLAYER_BEE_DIRECTORY, evolution).catch((error: unknown) => {
      if (resources.get(evolution) === pending) resources.delete(evolution);
      console.error(`Failed to load player bee evolution ${evolution}`, error);
      return undefined;
    });
    resources.set(evolution, pending);
    return pending;
  }

  function clearView() {
    if (!active) return;
    active.shadow.destroy({ children: true });
    active.view.destroy();
    active = undefined;
    setActive(false);
  }

  async function show(evolution: number, id: number) {
    const resource = await load(evolution);
    if (!resource || id !== requestId || getEvolution() !== evolution) return;
    const view = new CreatureView(resource);
    const shadow = new Container();
    const pairs: PartPair[] = [];
    for (const part of view.container.children) shadow.addChild(cloneShadowPart(part, pairs));
    syncShadowParts(pairs);
    view.container.rotation = heading;
    player.addChild(view.container);
    active = { view, shadow, pairs };
    setActive(true);
  }

  function refresh() {
    const evolution = getEvolution();
    if (evolution === requestedEvolution) return;
    requestedEvolution = evolution;
    requestId += 1;
    clearView();
    for (const cached of resources.keys()) {
      if (evolution === undefined || (cached !== evolution && cached !== evolution + 1)) {
        resources.delete(cached);
      }
    }
    if (evolution !== undefined) {
      void show(evolution, requestId).catch((error: unknown) => {
        console.error(`Failed to create player bee evolution ${evolution}`, error);
      });
      if (evolution < PLAYER_BEE_EVOLUTIONS) void load(evolution + 1);
    }
  }

  function update(dt: number, deltaX: number, deltaY: number) {
    if (!active || dt <= 0) return;
    const speed = Math.hypot(deltaX, deltaY) / dt;
    let step = 0;
    if (speed > 0) {
      const difference = Math.atan2(deltaX, -deltaY) - heading;
      const shortestArc = Math.atan2(Math.sin(difference), Math.cos(difference));
      step = shortestArc * (1 - Math.exp(-HEADING_RESPONSE * dt));
      heading += step;
    }
    const targetTurn = Math.max(-1, Math.min(1, step / dt / FULL_TURN_SPEED));
    turn += (targetTurn - turn) * (1 - Math.exp(-TURN_RESPONSE * dt));
    active.view.container.rotation = heading;
    active.view.update(dt, { speed, turn });
    syncShadowParts(active.pairs);
  }

  return {
    refresh,
    update,
    getResource: (evolution: number) => resources.get(evolution),
    isVisible: () => active !== undefined,
    getShadow: (drop: number) => active && { source: active.view.container, shadow: active.shadow, drop },
  };
}

