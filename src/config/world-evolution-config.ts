import { STAGES } from "./game-config";
import type { LevelId } from "../levels/level-types";

export type EvolutionStage = {
  name: string;
  threshold: number;
  color: number;
  scale: number;
};

export type WorldEvolutionConfig = {
  worldId: LevelId;
  stages: readonly EvolutionStage[];
  /** Local delivered-egg requirement that activates the world portal. */
  portalEggRequirement: number | null;
};

const choiceThresholds = [5, 10, 18] as const;
export const CREATURE_CHOICE_EGGS = choiceThresholds[0];
const grassStages = Object.freeze(STAGES.slice(0, 10).map((stage, index) => ({
  ...stage,
  threshold: choiceThresholds[index] ?? stage.threshold,
})));
const WATER_WORLD_THRESHOLDS = [
  ...choiceThresholds,
  28,
  46,
  68,
  94,
  124,
  158,
  194,
] as const;
const waterStages = Object.freeze(
  STAGES.slice(10, 20).map((stage, index) => ({
    ...stage,
    threshold: WATER_WORLD_THRESHOLDS[index],
  })),
);

const namedStages = (world: string) => Object.freeze(waterStages.map((stage, index) => ({
  ...stage,
  name: `${world} World ${index + 1}`,
})));
// These worlds reach evolution 10 at 194 eggs and complete at 230.
const SHARED_PORTAL_EGGS = 230;

export const WORLD_EVOLUTION_CONFIGS: Readonly<
  Record<LevelId, WorldEvolutionConfig>
> = {
  "grass-world": {
    worldId: "grass-world",
    stages: grassStages,
    // Existing Grass -> portal threshold: global 230, local Grass progress 230.
    portalEggRequirement: 230,
  },
  "water-world": {
    worldId: "water-world",
    stages: waterStages,
    portalEggRequirement: SHARED_PORTAL_EGGS,
  },
  "desert-world": {
    worldId: "desert-world",
    stages: namedStages("Desert"),
    portalEggRequirement: SHARED_PORTAL_EGGS,
  },
  "ice-world": {
    worldId: "ice-world",
    stages: namedStages("Ice"),
    portalEggRequirement: SHARED_PORTAL_EGGS,
  },
  "lava-world": {
    worldId: "lava-world",
    stages: namedStages("Lava"),
    portalEggRequirement: SHARED_PORTAL_EGGS,
  },
};

export function getWorldEvolutionConfig(worldId: LevelId) {
  return WORLD_EVOLUTION_CONFIGS[worldId];
}

export function getGlobalEvolutionLevel(
  worldOrder: readonly LevelId[],
  worldId: LevelId,
  localEvolutionLevel: number,
): number {
  const worldIndex = worldOrder.indexOf(worldId);
  if (worldIndex < 0) return localEvolutionLevel + 1;
  const previousEvolutionCount = worldOrder
    .slice(0, worldIndex)
    .reduce(
      (total, previousWorldId) =>
        total + getWorldEvolutionConfig(previousWorldId).stages.length,
      0,
    );
  return previousEvolutionCount + localEvolutionLevel + 1;
}
