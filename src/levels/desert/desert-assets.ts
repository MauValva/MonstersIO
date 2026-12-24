import { DESERT_WORLD_OBJECT_ASSETS, DESERT_WORLD_SCENERY_ASSETS, DESERT_WORLD_RIVAL_FALLBACKS } from "../../assets";
import { createLayeredManifests } from "../layered-world";

export const DESERT_MANIFESTS = createLayeredManifests(
  "desert-world", "desert", DESERT_WORLD_SCENERY_ASSETS, DESERT_WORLD_OBJECT_ASSETS, DESERT_WORLD_RIVAL_FALLBACKS,
);
