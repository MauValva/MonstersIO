import { CAMPAIGN_WORLDS, WORLD_CREATURES, WORLD_ENEMY_CANDIDATES } from "../../config/world-creatures";
import type { CampaignWorld, Creature } from "../../config/world-creatures";
import type { CreatureCards } from "../../game/creature-choice";

export function getRivalCast(world: CampaignWorld, player?: Creature, cards?: CreatureCards): readonly [Creature, Creature] {
  const worldIndex = CAMPAIGN_WORLDS.indexOf(world);
  if (worldIndex < 0) throw new Error(`Unknown world: "${world}"`);
  const locals: readonly Creature[] = WORLD_CREATURES[world];
  if (cards) {
    if (!player || !cards.includes(player)) throw new Error("Player must choose a card");
    const [first, second] = cards.filter((creature) => creature !== player);
    return [first, second];
  }
  const chosen = player ?? locals[0];
  if (!locals.includes(chosen)) throw new Error(`Player creature "${chosen}" does not belong to "${world}"`);

  const [localRival, secondLocal] = locals.filter((creature) => creature !== chosen);
  if (secondLocal) return [localRival, secondLocal];

  const enemy = WORLD_ENEMY_CANDIDATES[world].find((candidate) =>
    !locals.some((creature) => creature === candidate));
  if (!enemy) throw new Error(`No new enemy available for "${world}"`);
  const previousWorld = CAMPAIGN_WORLDS.at(worldIndex - 1)!;
  const visitor = WORLD_CREATURES[previousWorld].find((creature) =>
    !locals.includes(creature) && creature !== enemy);
  if (!visitor) throw new Error(`No visitor available for "${world}"`);
  return [localRival, visitor];
}
