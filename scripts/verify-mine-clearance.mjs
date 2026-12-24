import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(/^\.\.?\//.test(specifier) && !specifier.endsWith(".ts")
      ? specifier + ".ts" : specifier, context);
  },
});
const { GOLD_MINE_CONFIG, PLANT_POSITIONS } = await import("../src/config/game-config.ts");
const { GRASS_LEVEL_DESIGN } = await import("../src/levels/grass/grass-level-design.ts");
const { WATER_LEVEL_DESIGN } = await import("../src/levels/water/water-level-design.ts");
const { DESERT_LEVEL_DESIGN } = await import("../src/levels/desert/desert-level-design.ts");
const { ICE_LEVEL_DESIGN } = await import("../src/levels/ice/ice-level-design.ts");
const { LAVA_LEVEL_DESIGN } = await import("../src/levels/lava/lava-level-design.ts");
hooks.deregister();

// Drawn sizes in world units: the mine art, and the widest hideout that
// createLayeredHideouts can pick, anchored near its foot.
const MINE_HALF = { x: 215, y: 190 };
const HIDEOUT = { halfWidth: 133, above: 226, below: 48 };
const MIN_GAP = 60;

// A new world enters this list with its own hideouts.
const worlds = [
  { design: GRASS_LEVEL_DESIGN, hideouts: PLANT_POSITIONS },
  { design: WATER_LEVEL_DESIGN, hideouts: WATER_LEVEL_DESIGN.hideouts },
  { design: DESERT_LEVEL_DESIGN, hideouts: DESERT_LEVEL_DESIGN.hideouts },
  { design: ICE_LEVEL_DESIGN, hideouts: ICE_LEVEL_DESIGN.hideouts },
  { design: LAVA_LEVEL_DESIGN, hideouts: LAVA_LEVEL_DESIGN.hideouts },
];

for (const { design, hideouts } of worlds) {
  assert.ok(hideouts.length > 0, `${design.worldId} has hideouts`);
  for (const mine of design.eggMine.spawnLocations ?? GOLD_MINE_CONFIG.spawnLocations) {
    for (const hideout of hideouts) {
      const gapX = Math.abs(hideout.x - mine.x) - MINE_HALF.x - HIDEOUT.halfWidth;
      const gapY = Math.max(
        hideout.y - HIDEOUT.above - (mine.y + MINE_HALF.y),
        mine.y - MINE_HALF.y - (hideout.y + HIDEOUT.below),
      );
      assert.ok(
        Math.max(gapX, gapY) >= MIN_GAP,
        `${design.worldId}: hideout ${hideout.x},${hideout.y} is too close to the mine at ${mine.x},${mine.y}`,
      );
    }
  }
}
console.log("Mine clearance: every hideout stays clear of every mine position.");
