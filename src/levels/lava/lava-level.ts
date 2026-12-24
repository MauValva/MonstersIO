import { createLayeredWorld } from "../layered-world";
import { LAVA_MANIFESTS } from "./lava-assets";
import { LAVA_LEVEL_DESIGN } from "./lava-level-design";

export const { data: LAVA_WORLD, createLevel: createLavaWorldLevel } = createLayeredWorld({
  design: LAVA_LEVEL_DESIGN,
  manifests: LAVA_MANIFESTS,
  shadowColor: 0x1c1230,
  fallbackColor: 0x9b859a,
  hideout: { proportion: 215 / 192, coverProportion: 323 / 288 },
  last: true,
});

export type LavaWorldLevel = ReturnType<typeof createLavaWorldLevel>;
