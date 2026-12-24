import type { LevelId } from "../levels/level-types";

export type TutorialTarget =
  | "EGG"
  | "NEST"
  | "UPGRADE"
  | "BUSH"
  | "ENEMY"
  | "MAGNET"
  | "GOLD_MINE";

export type TutorialObjective = {
  id: string;
  target: TutorialTarget;
};

export type SceneTutorialConfig = {
  worldId: LevelId;
  enabled: boolean;
  objectives: readonly TutorialObjective[];
};
