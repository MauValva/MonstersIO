import type { Container } from "pixi.js";
import { PLAYER_BEE_DIRECTORY, PLAYER_BEE_EVOLUTIONS } from "../../assets";
import {
  createAnimatedCreature, forgetAnimatedCreatureResource, loadAnimatedCreature,
} from "../creatures/animated-creature";

export function createPlayerBee(
  player: Container,
  getGrassWorldActive: () => boolean,
  getStageIndex: () => number,
  setActive: (active: boolean) => void,
) {
  let requestedEvolution: number | undefined;
  let retainedEvolutions: ReadonlySet<number> = new Set();
  let requestId = 0;
  let active: ReturnType<typeof createAnimatedCreature> | undefined;
  let ready: Promise<void> = Promise.resolve();
  // The heading and turn carry across evolutions, but each evolution starts in idle.
  const motion = { heading: 0, turn: 0 };

  function getEvolution() {
    const evolution = getStageIndex() + 1;
    return getGrassWorldActive() && evolution >= 1 && evolution <= PLAYER_BEE_EVOLUTIONS
      ? evolution
      : undefined;
  }

  function getResources(evolutions: ReadonlySet<number>) {
    for (const evolution of retainedEvolutions) {
      if (!evolutions.has(evolution)) forgetAnimatedCreatureResource(PLAYER_BEE_DIRECTORY, evolution);
    }
    retainedEvolutions = evolutions;
    return new Map([...evolutions].map((evolution) => [
      evolution, loadAnimatedCreature(PLAYER_BEE_DIRECTORY, evolution),
    ]));
  }

  function clearView() {
    if (!active) return;
    active.destroy();
    active = undefined;
    setActive(false);
  }

  async function show(evolution: number, id: number) {
    const resource = await loadAnimatedCreature(PLAYER_BEE_DIRECTORY, evolution);
    if (!resource || id !== requestId || getEvolution() !== evolution) return;
    active = createAnimatedCreature(resource, motion);
    player.addChild(active.container);
    setActive(true);
  }

  function refresh() {
    const evolution = getEvolution();
    if (evolution === requestedEvolution) return;
    requestedEvolution = evolution;
    requestId += 1;
    clearView();
    ready = evolution === undefined
      ? Promise.resolve()
      : show(evolution, requestId).catch((error: unknown) => {
          console.error(`Failed to create player bee evolution ${evolution}`, error);
        });
  }

  return {
    refresh,
    update: (dt: number, dx: number, dy: number) => { active?.update(dt, dx, dy); },
    getResources,
    whenReady: () => ready,
    isVisible: () => active !== undefined,
    getShadow: (drop: number) => active?.getShadow(drop),
  };
}
