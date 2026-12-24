import { CAMPAIGN_WORLDS, WORLD_CREATURES, type CampaignWorld, type Creature } from "../config/world-creatures";
import { CREATURE_CHOICE_EGGS, CREATURE_CHOICE_PROGRESS } from "../config/world-evolution-config";
import type { WorldSaveState } from "./save-game";

export type CreatureCards = readonly [Creature, Creature, Creature];

export function getInheritanceCandidates(previous: CampaignWorld, chosen: Creature): Creature[] {
  return WORLD_CREATURES[previous].filter((creature) => creature !== chosen);
}

export function getCreatureCards(
  world: CampaignWorld,
  previousChoice: Creature | undefined,
  random: () => number,
): CreatureCards {
  if (world === "grass-world") return WORLD_CREATURES[world];
  const previous = CAMPAIGN_WORLDS[CAMPAIGN_WORLDS.indexOf(world) - 1];
  const candidates = getInheritanceCandidates(previous, previousChoice ?? WORLD_CREATURES[previous][0]);
  const inherited = candidates.length === 1 ? candidates[0] : candidates[Math.floor(random() * candidates.length)];
  const [first, second] = WORLD_CREATURES[world];
  return [first, second, inherited];
}

export function shouldOpenCreatureChoice(delivered: number, chosen?: Creature): boolean {
  return !chosen && delivered >= CREATURE_CHOICE_EGGS;
}

export function migrateWorldSave(
  world: CampaignWorld,
  save: WorldSaveState,
  previousChoice: Creature | undefined,
  random: () => number,
): WorldSaveState {
  const cards = save.cards ?? getCreatureCards(world, previousChoice, random);
  if (save.stageIndex === 0) return { ...save, cards };

  const { thresholds } = CREATURE_CHOICE_PROGRESS[world];
  const minimum = thresholds[Math.min(save.stageIndex, thresholds.length - 1)];
  const difference = Math.max(0, minimum - save.delivered);
  return {
    ...save,
    cards,
    chosen: save.chosen ?? cards[0],
    delivered: save.delivered + difference,
    globalDelivered: save.globalDelivered + difference,
  };
}
