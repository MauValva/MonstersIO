import { ICE_WORLD_OBJECT_ASSETS, ICE_WORLD_SCENERY_ASSETS } from "../../assets";
import { createLayeredManifests } from "../layered-world";

export const ICE_MANIFESTS = createLayeredManifests(
  "ice-world", "ice", ICE_WORLD_SCENERY_ASSETS, ICE_WORLD_OBJECT_ASSETS,
);
