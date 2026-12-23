import type { Container } from "pixi.js";
import { PLAYER_BEE_DIRECTORY, PLAYER_BEE_EVOLUTIONS } from "../../assets";
import {
  createAnimatedCreature, forgetAnimatedCreatureResource, getAnimatedCreatureResource, loadAnimatedCreature,
} from "../creatures/animated-creature";

export function createPlayerBee(
  player: Container,
  getGrassWorldActive: () => boolean,
  getStageIndex: () => number,
  setActive: (active: boolean) => void,
) {
  let requestedEvolution: number | undefined;
  let requestId = 0;
  let active: ReturnType<typeof createAnimatedCreature> | undefined;
  // The heading and turn carry across evolutions, but each evolution starts in idle.
  const motion = { heading: 0, turn: 0 };

  function getEvolution() {
    const evolution = getStageIndex() + 1;
    return getGrassWorldActive() && evolution >= 1 && evolution <= PLAYER_BEE_EVOLUTIONS
      ? evolution
      : undefined;
  }

  function keepsEvolution(current: number | undefined, evolution: number) {
    return current !== undefined && evolution <= PLAYER_BEE_EVOLUTIONS
      && (evolution === current || evolution === current + 1);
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
    const previous = requestedEvolution;
    requestedEvolution = evolution;
    requestId += 1;
    clearView();
    if (previous !== undefined) {
      for (const cached of [previous, previous + 1]) {
        if (cached <= PLAYER_BEE_EVOLUTIONS && !keepsEvolution(evolution, cached)) {
          forgetAnimatedCreatureResource(PLAYER_BEE_DIRECTORY, cached);
        }
      }
    }
    if (evolution !== undefined) {
      void show(evolution, requestId).catch((error: unknown) => {
        console.error(`Failed to create player bee evolution ${evolution}`, error);
      });
      if (evolution < PLAYER_BEE_EVOLUTIONS) void loadAnimatedCreature(PLAYER_BEE_DIRECTORY, evolution + 1);
    }
  }

  return {
    refresh,
    update: (dt: number, dx: number, dy: number) => { active?.update(dt, dx, dy); },
    getResource: (evolution: number) => keepsEvolution(requestedEvolution, evolution)
      ? getAnimatedCreatureResource(PLAYER_BEE_DIRECTORY, evolution)
      : undefined,
    isVisible: () => active !== undefined,
    getShadow: (drop: number) => active?.getShadow(drop),
  };
}
