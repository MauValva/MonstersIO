import type { Container } from "pixi.js";
import { getRivalArtDirectory, PLAYER_CREATURE_EVOLUTIONS, SLIME_DIRECTORY } from "../../assets";
import { type CampaignWorld, type Creature } from "../../config/world-creatures";
import {
  createAnimatedCreature, forgetAnimatedCreatureResource, loadAnimatedCreature,
} from "../creatures/animated-creature";

const defaultResources = { load: loadAnimatedCreature, forget: forgetAnimatedCreatureResource };

export function createPlayerCreature(
  player: Container,
  getWorld: () => CampaignWorld | null,
  getPlayerCreature: (world: CampaignWorld | null) => Creature | undefined,
  getStageIndex: () => number,
  setActive: (active: boolean) => void,
  resources = defaultResources,
) {
  let requested: { creature: Creature | undefined; evolution: number } | undefined;
  let retained: { creature: Creature; evolutions: ReadonlySet<number> } | undefined;
  let preloaded: Creature | undefined;
  let active: ReturnType<typeof createAnimatedCreature> | undefined;
  let ready: Promise<void> = Promise.resolve();
  // Heading and turn carry across evolutions, but each evolution starts in idle.
  const motion = { heading: 0, turn: 0 };

  function preload(world: CampaignWorld) {
    const creature = getPlayerCreature(world);
    if (!creature || creature === preloaded || creature === requested?.creature) return;
    if (preloaded) resources.forget(getRivalArtDirectory(preloaded), 1);
    preloaded = creature;
    void resources.load(getRivalArtDirectory(creature), 1);
  }

  function getResources(creature: Creature | undefined, evolutions: ReadonlySet<number>) {
    if (retained) {
      const directory = getRivalArtDirectory(retained.creature);
      for (const evolution of retained.evolutions) {
        if (retained.creature !== creature || !evolutions.has(evolution)) {
          resources.forget(directory, evolution);
        }
      }
    }
    retained = creature ? { creature, evolutions } : undefined;
    if (!creature) return new Map();
    const directory = getRivalArtDirectory(creature);
    return new Map([...evolutions].map((evolution) => [evolution, resources.load(directory, evolution)]));
  }

  async function show(request: NonNullable<typeof requested>) {
    const { creature, evolution } = request;
    const directory = creature ? getRivalArtDirectory(creature) : SLIME_DIRECTORY;
    const resource = await resources.load(directory, evolution);
    if (!resource || requested !== request ||
        getPlayerCreature(getWorld()) !== creature || (creature && getStageIndex() + 1 !== evolution)) return;
    active = createAnimatedCreature(resource, motion);
    player.addChild(active.container);
    setActive(true);
  }

  function refresh() {
    const creature = getPlayerCreature(getWorld());
    const evolution = creature ? getStageIndex() + 1 : 1;
    const next = evolution >= 1 && evolution <= PLAYER_CREATURE_EVOLUTIONS
      ? { creature, evolution }
      : undefined;
    if (requested?.creature === next?.creature && requested?.evolution === next?.evolution) return;
    if (requested?.creature !== next?.creature) {
      motion.heading = 0;
      motion.turn = 0;
    }
    if (requested && !requested.creature && creature) resources.forget(SLIME_DIRECTORY, 1);
    requested = next;
    if (preloaded === creature) preloaded = undefined;
    active?.destroy();
    active = undefined;
    setActive(false);
    ready = next
      ? show(next).catch((error: unknown) => {
          console.error(`Failed to create player ${next.creature} evolution ${next.evolution}`, error);
        })
      : Promise.resolve();
  }

  return {
    refresh,
    preload,
    update: (dt: number, dx: number, dy: number) => { active?.update(dt, dx, dy); },
    getResources,
    whenReady: () => ready,
    isVisible: () => active !== undefined,
    getShadow: (drop: number) => active?.getShadow(drop),
  };
}
