import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "../levels/level-types") {
      // Keep Pixi out of the Node storage test.
      const worlds = new URL("../src/config/world-creatures.ts", import.meta.url);
      return {
        url: `data:text/javascript,export { CAMPAIGN_WORLDS as REGISTERED_WORLD_IDS } from "${worlds}"`,
        shortCircuit: true,
      };
    }
    const local = context.parentURL?.includes("/src/") || context.parentURL?.endsWith("/vite.config.ts");
    const modulePath = /^(\.\.\/)+[\w/-]+$|^\.\/[\w/-]+$/.test(specifier);
    return nextResolve(local && modulePath ? `${specifier}.ts` : specifier, context);
  },
});
const { INITIAL_EGG_POSITIONS } = await import("../src/config/game-config.ts");
const { createMilestoneTracker, inferMilestones } = await import("../src/game/milestones.ts");
const { WATER_LEVEL_DESIGN } = await import("../src/levels/water/water-level-design.ts");

assert.deepEqual(INITIAL_EGG_POSITIONS.find(({ x, y }) => x === 3240 && y === 3450), { x: 3240, y: 3450 });
const sea = WATER_LEVEL_DESIGN.eggs.initialPositions;
for (const [x, y] of [[2850, 620], [3100, 700], [3350, 620]]) {
  assert.ok(sea.some(point => point.x === x && point.y === y));
}
for (const name of ["desert", "ice", "lava"]) {
  const designs = await import(`../src/levels/${name}/${name}-level-design.ts`);
  assert.deepEqual(designs[`${name.toUpperCase()}_LEVEL_DESIGN`].eggs.initialPositions, sea);
}

const events = ["menu:grass-world", "creature:grass-world-abelha", "evolution:grass-world-1"];
const sent = [];
const measure = (category, what, action) => sent.push([category, what, action]);
const tracker = createMilestoneTracker([], measure);
for (const event of events) {
  tracker.reach(event);
  tracker.reach(event);
}
const restored = createMilestoneTracker(tracker.reached, measure);
for (const event of events) restored.reach(event);
assert.deepEqual(sent, events.map(event => [...event.split(":"), "complete"]));

const old = inferMilestones("water-world", {
  stageIndex: 2, delivered: 10, carried: 0, playerCollected: 10,
  upgrades: { speed: 280, pickupRadius: 92 },
}, ["grass-world"]);
assert.ok(old.includes("evolution:water-world-2"));
assert.ok(!old.some(event => /^evolution:.*-1$/.test(event)));
console.log("Level zero OK");