import { getRivalArtDirectory } from "../../assets";
import type { CampaignWorld, Creature } from "../../config/world-creatures";
import type { CreatureCards } from "../../game/creature-choice";
import { forgetAnimatedCreatureResource, loadAnimatedCreature } from "./animated-creature";

const defaultResources = { load: loadAnimatedCreature, forget: forgetAnimatedCreatureResource };

export function createChoicePreload(resources = defaultResources) {
  const requested = new Set<CampaignWorld>();
  let pending: CreatureCards | undefined;

  function preload(world: CampaignWorld, cards: CreatureCards) {
    // Failed loads leave the cache, but the frame loop must not retry them.
    if (requested.has(world)) return;
    requested.add(world);
    pending = cards;
    for (const card of cards) void resources.load(getRivalArtDirectory(card), 1);
  }

  function release(chosen: Creature) {
    if (!pending) return;
    for (const card of pending) {
      if (card !== chosen) resources.forget(getRivalArtDirectory(card), 1);
    }
    pending = undefined;
  }

  return { preload, release };
}
