import type { LevelId } from "../levels/level-types";
import { GUIDE_PRIORITY, type GuideTargetType } from "../systems/guidance/guide-target";

type WorldGuidanceConfig = {
  guideTargets: readonly GuideTargetType[];
};

const NEST_ONLY: WorldGuidanceConfig = { guideTargets: ["NEST"] };

export const WORLD_GUIDANCE_CONFIG: Readonly<Record<LevelId, WorldGuidanceConfig>> = {
  "grass-world": { guideTargets: GUIDE_PRIORITY },
  "water-world": NEST_ONLY,
  "desert-world": NEST_ONLY,
  "ice-world": NEST_ONLY,
  "lava-world": NEST_ONLY,
};
