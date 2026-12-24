import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import {
  GAME_ASSETS,
  GUARD_CRAB_ASSETS,
  PLAYER_CREATURE_ASSETS,
  RIVAL_ART_ASSETS,
  GRASS_WORLD_OBJECT_ASSETS,
  GRASS_WORLD_PLAYER_NEST_ASSET,
  GRASS_WORLD_PORTAL_ASSET,
  GRASS_WORLD_SCENE_ASSETS,
  GRASS_WORLD_SCENERY_ASSETS,
} from './src/assets';
import { WATER_SCENERY_MANIFEST, WATER_WORLD_ASSET_MANIFEST } from './src/levels/water/water-assets';

export const BUILD_ASSET_PATHS = [...new Set([
  ...Object.values(GAME_ASSETS),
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
])];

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
          source: readFileSync(new URL(`./public/${path}`, import.meta.url)),
        });
      }
    },
  }],
});
