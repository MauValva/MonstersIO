export const CAMPAIGN_WORLDS = [
  "grass-world", "water-world", "desert-world", "ice-world", "lava-world",
] as const;

export type CampaignWorld = (typeof CAMPAIGN_WORLDS)[number];

export const ANIMATED_RIVAL_WORLDS = [
  "grass-world", "water-world", "desert-world", "ice-world", "lava-world",
] as const satisfies readonly CampaignWorld[];

export const ANIMATED_PLAYER_WORLDS = ["grass-world", "water-world", "desert-world", "ice-world", "lava-world"] as const satisfies readonly CampaignWorld[];

export const WORLD_CREATURES = {
  "grass-world": ["abelha", "leao", "rinoceronte"],
  "water-world": ["polvo", "axolote"],
  "desert-world": ["escorpiao", "aguia"],
  "ice-world": ["urso-gelo", "morcego"],
  "lava-world": ["vulcao", "sapo-dragao"],
} as const satisfies Record<CampaignWorld, readonly [string, string, ...string[]]>;

export type Creature = (typeof WORLD_CREATURES)[CampaignWorld][number];

export function getPlayerCreature(world: CampaignWorld | null): Creature | undefined {
  if (!world || !ANIMATED_PLAYER_WORLDS.some((animated) => animated === world)) return;
  return WORLD_CREATURES[world][0];
}

export const WORLD_ENEMY_CANDIDATES = {
  "grass-world": ["caranguejo"],
  "water-world": ["morcego", "aguia"],
  "desert-world": ["rinoceronte", "sapo-dragao"],
  "ice-world": ["urso-gelo", "vulcao"],
  "lava-world": ["polvo", "escorpiao"],
} as const satisfies Record<CampaignWorld, readonly (Creature | "caranguejo")[]>;

export const RIVAL_STAGE_EVOLUTIONS = {
  hatchling: 2,
  adult: 5,
  boss: 8,
  king: 9,
} as const;
