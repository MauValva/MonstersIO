import { readFileSync } from 'node:fs';
import { gzipSync } from "node:zlib";
import { defineConfig } from 'vite';
import {
  GAME_ASSETS,
  CREATURE_MENU_SHELLS,
  CREATURE_MENU_POSES,
  CREATURE_ANIMATION_EXTENSION,
  DESERT_WORLD_OBJECT_ASSETS,
  ICE_WORLD_OBJECT_ASSETS,
  LAVA_WORLD_OBJECT_ASSETS,
  DESERT_WORLD_SCENERY_ASSETS,
  ICE_WORLD_SCENERY_ASSETS,
  LAVA_WORLD_SCENERY_ASSETS,
  getPlayerFallbackPath,
  GUARD_CRAB_ASSETS,
  PLAYER_CREATURE_ASSETS,
  RIVAL_ART_ASSETS,
  GRASS_WORLD_OBJECT_ASSETS,
  GRASS_WORLD_PLAYER_NEST_ASSET,
  GRASS_WORLD_PORTAL_ASSET,
  GRASS_WORLD_SCENE_ASSETS,
  GRASS_WORLD_SCENERY_ASSETS,
} from './src/assets';
import { WORLD_CREATURES } from "./src/config/world-creatures";
import { WATER_SCENERY_MANIFEST, WATER_WORLD_ASSET_MANIFEST } from './src/levels/water/water-assets';
import { packCreatureAnimation } from "./src/systems/creatures/creature-pack";

export const BUILD_ASSET_PATHS = [...new Set([
  ...Object.values(GAME_ASSETS),
  ...CREATURE_MENU_SHELLS,
  ...Object.values(CREATURE_MENU_POSES),
  ...GUARD_CRAB_ASSETS,
  ...PLAYER_CREATURE_ASSETS,
  ...RIVAL_ART_ASSETS,
  GRASS_WORLD_PLAYER_NEST_ASSET,
  GRASS_WORLD_PORTAL_ASSET,
  ...Object.values(GRASS_WORLD_SCENE_ASSETS),
  ...Object.values(GRASS_WORLD_SCENERY_ASSETS),
  ...Object.values(GRASS_WORLD_OBJECT_ASSETS),
  ...WATER_WORLD_ASSET_MANIFEST.assets.map(({ path }) => path),
  ...WATER_SCENERY_MANIFEST.assets.map(({ path }) => path),
  ...Object.values(DESERT_WORLD_SCENERY_ASSETS),
  ...Object.values(ICE_WORLD_SCENERY_ASSETS),
  ...Object.values(LAVA_WORLD_SCENERY_ASSETS),
  ...Object.values(DESERT_WORLD_OBJECT_ASSETS),
  ...Object.values(ICE_WORLD_OBJECT_ASSETS),
  ...Object.values(LAVA_WORLD_OBJECT_ASSETS),
  getPlayerFallbackPath(WORLD_CREATURES["desert-world"][0]),
  getPlayerFallbackPath(WORLD_CREATURES["ice-world"][0]),
  getPlayerFallbackPath(WORLD_CREATURES["lava-world"][0]),
])];

function isPackedAnimation(path: string) {
  return path.endsWith(CREATURE_ANIMATION_EXTENSION);
}

function readGameAsset(path: string): Uint8Array {
  const sourcePath = isPackedAnimation(path)
    ? path.slice(0, -CREATURE_ANIMATION_EXTENSION.length) + ".anim.json"
    : path;
  const source = new URL(`./public/${sourcePath}`, import.meta.url);
  return isPackedAnimation(path)
    ? gzipSync(packCreatureAnimation(JSON.parse(readFileSync(source, "utf8"))), { level: 9 })
    : readFileSync(source);
}

export default defineConfig({
  plugins: [{
    name: 'game-assets-only',
    apply: 'build',
    config: () => ({ build: { copyPublicDir: false } }),
    generateBundle() {
      for (const path of BUILD_ASSET_PATHS) {
        this.emitFile({
          type: 'asset',
          fileName: path.replace(/^\.\//, ''),
          source: readGameAsset(path),
        });
      }
    },
  }, {
    name: "packed-creature-animation-dev",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0];
        if (!path || !isPackedAnimation(path)
          || !/^\/assets\/creatures\/[a-z0-9_-]+\/evo\d+$/.test(path.slice(0, -CREATURE_ANIMATION_EXTENSION.length))) {
          return next();
        }
        try {
          const bytes = readGameAsset(path.slice(1));
          response.setHeader("Content-Type", "application/octet-stream");
          response.end(bytes);
        } catch (error) {
          next(error);
        }
      });
    },
  }],
});
