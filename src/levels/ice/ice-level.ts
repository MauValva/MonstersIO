import { createLayeredWorld } from "../layered-world";
import { ICE_MANIFESTS } from "./ice-assets";
import { ICE_LEVEL_DESIGN } from "./ice-level-design";

export const { data: ICE_WORLD, createLevel: createIceWorldLevel } = createLayeredWorld({
  design: ICE_LEVEL_DESIGN,
  manifests: ICE_MANIFESTS,
  shadowColor: 0x14264f,
  fallbackColor: 0x8dc3df,
  hideout: { proportion: 200 / 194, coverProportion: 300 / 291 },
  last: false,
});

export type IceWorldLevel = ReturnType<typeof createIceWorldLevel>;
