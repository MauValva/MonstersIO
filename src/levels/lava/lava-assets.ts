import { LAVA_WORLD_OBJECT_ASSETS, LAVA_WORLD_SCENERY_ASSETS } from "../../assets";
import { createLayeredManifests } from "../layered-world";

export const LAVA_MANIFESTS = createLayeredManifests(
  "lava-world", "lava", LAVA_WORLD_SCENERY_ASSETS, LAVA_WORLD_OBJECT_ASSETS,
);
