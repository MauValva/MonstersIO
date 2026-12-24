import type { LevelId, WorldData } from "../levels/level-types";
import { GRASS_WORLD, createGrassWorldLevel } from "../levels/grass/grass-level";
import { WATER_WORLD, createWaterWorldLevel } from "../levels/water/water-level";
import { DESERT_WORLD, createDesertWorldLevel } from "../levels/desert/desert-level";
import { ICE_WORLD, createIceWorldLevel } from "../levels/ice/ice-level";
import { LAVA_WORLD, createLavaWorldLevel } from "../levels/lava/lava-level";
export { DEFAULT_PLAYER_CLOUD } from "../levels/grass/grass-level";

/** Development-only switch for quickly testing a specific initial Scene. */
export const TEST_INITIAL_WORLD: LevelId | undefined = undefined;

export const DEFAULT_ASSET_WORLD: LevelId = "grass-world";

type WorldRegistration = {
  data: WorldData;
  createLevel(
    ...args: Parameters<typeof createGrassWorldLevel>
  ): Omit<ReturnType<typeof createGrassWorldLevel>, "id"> & { id: LevelId };
};

export const WORLD_LEVELS = {
  "grass-world": { data: GRASS_WORLD, createLevel: createGrassWorldLevel },
  "water-world": { data: WATER_WORLD, createLevel: createWaterWorldLevel },
  "desert-world": { data: DESERT_WORLD, createLevel: createDesertWorldLevel },
  "ice-world": { data: ICE_WORLD, createLevel: createIceWorldLevel },
  "lava-world": { data: LAVA_WORLD, createLevel: createLavaWorldLevel },
} satisfies Record<LevelId, WorldRegistration>;

/**
 * The campaign order is the only place that defines world sequencing.
 * Keep this list limited to implemented, registered Levels.
 */
export const CAMPAIGN_CONFIG = {
  worldOrder: ["grass-world", "water-world", "desert-world", "ice-world", "lava-world"],
} as const satisfies { worldOrder: readonly LevelId[] };
