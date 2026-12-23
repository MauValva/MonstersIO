export const RIVAL_STAGES = {
  hatchling: { unlockEvolution: 1, guaranteedEvolution: 1, deliveredEggs: 0, speed: 155, capacity: 4, scale: 0.8 },
  adult: { unlockEvolution: 4, guaranteedEvolution: 5, deliveredEggs: 12, speed: 200, capacity: 8, scale: 1 },
  boss: { unlockEvolution: 7, guaranteedEvolution: 8, deliveredEggs: 36, speed: 240, capacity: 10, scale: 1.2 },
  king: { unlockEvolution: 10, guaranteedEvolution: 10, deliveredEggs: 0, speed: 260, capacity: 12, scale: 1.35 },
} as const;

export type RivalStage = keyof typeof RIVAL_STAGES;

export const RIVAL_STAGE_ORDER: readonly RivalStage[] = ["hatchling", "adult", "boss", "king"];

export function canRivalBecomeKing(index: number) {
  return index === 0;
}

export function getRivalArtStages(index: number) {
  return RIVAL_STAGE_ORDER.filter((stage) => stage !== "king" || canRivalBecomeKing(index));
}

export const RIVAL_SETTINGS = {
  limitStolenEggsByStage: false,
  growthDuration: 0.8,
  growthJumpHeight: 64,
  growthSoundScreenMargin: 90,
  kingPatrolRadius: 320,
  kingPatrolLookahead: Math.PI / 4,
  eggRecoveryDistance: 54,
  eggRecoveryDazeDuration: 4,
} as const;
