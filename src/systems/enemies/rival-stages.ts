import { RIVAL_STAGE_ORDER, RIVAL_STAGES, type RivalStage } from "../../config/rival-stages";

export function getRivalStage(
  currentStage: RivalStage,
  evolution: number,
  deliveredEggs: number,
  canBecomeKing = false,
): RivalStage {
  for (let index = RIVAL_STAGE_ORDER.length - 1; index > RIVAL_STAGE_ORDER.indexOf(currentStage); index -= 1) {
    const stage = RIVAL_STAGE_ORDER[index];
    if (stage === "king" && !canBecomeKing) continue;
    const rule = RIVAL_STAGES[stage];
    if (
      evolution >= rule.guaranteedEvolution ||
      (evolution >= rule.unlockEvolution && deliveredEggs >= rule.deliveredEggs)
    ) return stage;
  }
  return currentStage;
}
