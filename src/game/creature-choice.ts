import { CAMPAIGN_WORLDS, WORLD_CREATURES, WORLD_ENEMY_CANDIDATES, type CampaignWorld, type Creature } from "../config/world-creatures";
import { CREATURE_CHOICE_EGGS, WORLD_EVOLUTION_CONFIGS } from "../config/world-evolution-config";
import type { WorldSaveState } from "./save-game";

export const CREATURE_MENU_DELAY = 0.4;
export const CREATURE_MENU_RETRY_MS = 1000;

export type CreatureCards = readonly [Creature, Creature, Creature];

export function getInheritanceCandidates(
  world: CampaignWorld, previousCards: readonly Creature[], chosen: Creature,
): Creature[] {
  // A world's new enemies cannot also arrive as its inherited card.
  const enemies: readonly string[] = WORLD_ENEMY_CANDIDATES[world];
  return previousCards.filter((creature) => creature !== chosen && !enemies.includes(creature));
}

export function getCreatureCards(
  world: CampaignWorld,
  previousSelection: { cards: CreatureCards; chosen?: Creature } | undefined,
  random: () => number,
): CreatureCards {
  if (world === "grass-world") return WORLD_CREATURES[world];
  const previous = CAMPAIGN_WORLDS[CAMPAIGN_WORLDS.indexOf(world) - 1];
  const previousCards = previousSelection?.cards ?? WORLD_CREATURES[previous];
  const candidates = getInheritanceCandidates(world, previousCards, previousSelection?.chosen ?? previousCards[0]);
  const inherited = candidates.length === 1 ? candidates[0] : candidates[Math.floor(random() * candidates.length)];
  const [first, second] = WORLD_CREATURES[world];
  return [first, second, inherited];
}

export function shouldOpenCreatureChoice(delivered: number, chosen?: Creature): boolean {
  return !chosen && delivered >= CREATURE_CHOICE_EGGS;
}

export function migrateWorldSave(world: CampaignWorld, save: WorldSaveState, cards: CreatureCards) {
  if (save.stageIndex === 0) return { save, chosen: undefined };

  const { stages } = WORLD_EVOLUTION_CONFIGS[world];
  const minimum = stages[Math.min(save.stageIndex, stages.length - 1)].threshold;
  const difference = Math.max(0, minimum - save.delivered);
  return {
    chosen: cards[0],
    save: {
      ...save,
      delivered: save.delivered + difference,
      globalDelivered: save.globalDelivered + difference,
    },
  };
}
