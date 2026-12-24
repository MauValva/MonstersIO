import { createLayeredWorld } from "../layered-world";
import { DESERT_MANIFESTS } from "./desert-assets";
import { DESERT_LEVEL_DESIGN } from "./desert-level-design";

export const { data: DESERT_WORLD, createLevel: createDesertWorldLevel } = createLayeredWorld({
  design: DESERT_LEVEL_DESIGN,
  manifests: DESERT_MANIFESTS,
  shadowColor: 0x43182a,
  fallbackColor: 0xe79a70,
  hideout: { proportion: 200 / 204, coverProportion: 300 / 306 },
  last: false,
});

export type DesertWorldLevel = ReturnType<typeof createDesertWorldLevel>;
