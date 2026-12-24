import type { LevelId } from "../levels/level-types";
import { GUIDE_PRIORITY, type GuideTargetType } from "../systems/guidance/guide-target";

type WorldGuidanceConfig = {
  guideTargets: readonly GuideTargetType[];
  upgradeTutorial: boolean;
};

export const WORLD_GUIDANCE_CONFIG: Readonly<Record<LevelId, WorldGuidanceConfig>> = {
  "grass-world": { guideTargets: GUIDE_PRIORITY, upgradeTutorial: true },
  "water-world": { guideTargets: ["NEST"], upgradeTutorial: false },
};
