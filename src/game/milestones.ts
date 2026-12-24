import type { Creature } from "../config/world-creatures";
import type { LevelId } from "../levels/level-types";
import type { WorldSaveState } from "./save-game";

type TutorialMilestone =
  | "first-move"
  | "first-egg"
  | "first-delivery"
  | "first-robbery"
  | "first-purchase";

export type Milestone =
  | `tutorial:${TutorialMilestone}`
  | `evolution:${LevelId}-${number}`
  | `menu:${LevelId}`
  | `creature:${LevelId}-${Creature}`
  | `portal:${LevelId}`;

type Measure = (category: string, what: string, action: string) => void;

/** Reports each milestone once per player: the save keeps the reached ones. */
export function createMilestoneTracker(alreadyReached: readonly string[], measure: Measure) {
  const reached = new Set<string>(alreadyReached);
  return {
    get reached() { return [...reached]; },
    reach(milestone: Milestone) {
      if (reached.has(milestone)) return;
      reached.add(milestone);
      const [category, what] = milestone.split(":");
      measure(category, what, "complete");
    },
  };
}

/** Saves from before the milestones existed: deduce them from the progress. */
export function inferMilestones(
  worldId: LevelId,
  world: WorldSaveState,
  completedWorlds: readonly LevelId[],
): Milestone[] {
  const veteran = completedWorlds.length > 0 || world.stageIndex > 0;
  const reached: Milestone[] = completedWorlds.map((id): Milestone => `portal:${id}`);
  if (veteran || world.delivered > 0 || world.playerCollected > 0 || world.carried > 0) {
    reached.push("tutorial:first-move", "tutorial:first-egg");
  }
  if (veteran || world.delivered > 0) reached.push("tutorial:first-delivery");
  // The old save does not record robberies; rivals only hunt from evolution 2.
  if (veteran) reached.push("tutorial:first-robbery");
  // 280 and 92 are the values of a player without upgrades.
  if (
    completedWorlds.length > 0 ||
    world.upgrades.speed > 280 ||
    world.upgrades.pickupRadius > 92
  ) {
    reached.push("tutorial:first-purchase");
  }
  for (let evolution = 2; evolution <= world.stageIndex + 1; evolution += 1) {
    reached.push(`evolution:${worldId}-${evolution}`);
  }
  return reached;
}
