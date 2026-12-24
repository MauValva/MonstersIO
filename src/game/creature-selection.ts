import { CAMPAIGN_WORLDS, type CampaignWorld, type Creature } from "../config/world-creatures";
import { getRivalCast } from "../systems/creatures/rival-cast";
import { getCreatureCards, migrateWorldSave, shouldOpenCreatureChoice, type CreatureCards } from "./creature-choice";
import type { WorldSaveState } from "./save-game";

export type CreatureSelections = Partial<Record<CampaignWorld, { cards: CreatureCards; chosen?: Creature }>>;

export function createCreatureSelection(random: () => number, saved: CreatureSelections = {}) {
  const selections = { ...saved };

  function player(world: CampaignWorld | null) {
    return world ? selections[world]?.chosen : undefined;
  }

  function rivals(world: CampaignWorld) {
    const entry = selections[world];
    return entry?.chosen ? getRivalCast(world, entry.chosen, entry.cards) : [];
  }

  function ensureCards(world: CampaignWorld) {
    const previous = CAMPAIGN_WORLDS[CAMPAIGN_WORLDS.indexOf(world) - 1];
    const previousChoice = previous ? player(previous) : undefined;
    return (selections[world] ??= { cards: getCreatureCards(world, previousChoice, random) }).cards;
  }

  function choose(world: CampaignWorld, creature: Creature) {
    const entry = selections[world];
    if (!entry || entry.chosen || !entry.cards.includes(creature)) return false;
    selections[world] = { cards: entry.cards, chosen: creature };
    return true;
  }

  function restore(world: CampaignWorld, state: WorldSaveState) {
    const cards = ensureCards(world);
    const { save, chosen } = migrateWorldSave(world, state, cards);
    if (chosen) choose(world, chosen);
    return save;
  }

  function chooseFirstIfReady(world: CampaignWorld, delivered: number) {
    return shouldOpenCreatureChoice(delivered, player(world)) && choose(world, ensureCards(world)[0]);
  }

  return { player, rivals, ensureCards, choose, restore, chooseFirstIfReady, snapshot: () => ({ ...selections }) };
}
