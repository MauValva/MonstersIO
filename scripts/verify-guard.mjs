import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { Container, Graphics, Text, Texture } from "pixi.js";

// Match Vite's extensionless resolution for every relative import.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(
      /^\.\.?\//.test(specifier) && !specifier.endsWith(".ts")
        && !context.parentURL?.includes("/node_modules/")
        ? specifier + ".ts"
        : specifier,
      context,
    );
  },
});
const { GUARD } = await import("../src/config/guard.ts");
const { GOLD_MINE_CONFIG, PLAYABLE_BOUNDS, PLANT_POSITIONS } = await import(
  "../src/config/game-config.ts"
);
const { GRASS_LEVEL_DESIGN } = await import(
  "../src/levels/grass/grass-level-design.ts"
);
const { WATER_LEVEL_DESIGN } = await import(
  "../src/levels/water/water-level-design.ts"
);
const { DESERT_LEVEL_DESIGN } = await import("../src/levels/desert/desert-level-design.ts");
const { ICE_LEVEL_DESIGN } = await import("../src/levels/ice/ice-level-design.ts");
const { LAVA_LEVEL_DESIGN } = await import("../src/levels/lava/lava-level-design.ts");
const { createEggSystem } = await import("../src/systems/eggs/egg-system.ts");
const { createGuardSystem } = await import("../src/systems/enemies/guard-system.ts");
const { drawGuardCrab } = await import("../src/systems/enemies/guard-art.ts");
const { createGuardViewFactory } = await import("../src/systems/enemies/guard-view.ts");
const { decodeCreatureData } = await import("../src/systems/creatures/creature-data.ts");
const { decodeCreatureAnimation } = await import("../src/systems/creatures/creature-pack.ts");
const { getCreatureAnimationPath } = await import("../src/assets.ts");
const { createEnemySystem } = await import("../src/systems/enemies/enemy-system.ts");
const { default: viteConfig } = await import("../vite.config.ts");
hooks.deregister();

const designs = {
  "grass-world": GRASS_LEVEL_DESIGN,
  "water-world": WATER_LEVEL_DESIGN,
  "desert-world": DESERT_LEVEL_DESIGN,
  "ice-world": ICE_LEVEL_DESIGN,
  "lava-world": LAVA_LEVEL_DESIGN,
};
const designFor = (worldId) => designs[worldId];
const hideoutsFor = (worldId) => designFor(worldId).hideouts ?? PLANT_POSITIONS;
const minePositions = () => [GOLD_MINE_CONFIG.center, ...GOLD_MINE_CONFIG.spawnLocations];
const probeLabel = (content, size, color) =>
  new Text({ text: content, style: { fontSize: size ?? 18, fill: color ?? 0xffffff } });

function createFixture({
  world = "grass-world",
  evolution = 4,
  createView = createGuardViewFactory(() => new Promise(() => {})),
} = {}) {
  const root = new Container();
  const eggLayer = root.addChild(new Container());
  const player = root.addChild(new Container());
  let worldId = world;
  let stageIndex = evolution - 1;
  let time = 0;
  let visible = true;
  let rivalChasing = false;
  const startNest = designFor(worldId).nest.position;
  player.position.set(startNest.x, startNest.y);

  const design = () => designFor(worldId);

  const eggs = createEggSystem({
    eggLayer,
    eggFrames: [Texture.EMPTY],
    coinTexture: Texture.WHITE,
    eggResolutionScale: 1,
    getStageIndex: () => stageIndex,
    getPlayerPosition: () => player.position,
    getNestPosition: () => design().nest.position,
    getCarriedEggScale: () => 0.7,
    getCarriedEggGap: () => 20,
    onCarriedEggsDropped: () => {},
    setDropProtectionAlpha: (alpha) => {
      player.alpha = alpha;
    },
  });

  const guards = createGuardSystem({
    world: root,
    eggLayer,
    eggSystem: eggs,
    getPlayerPosition: () => player.position,
    getPlayerVisible: () => visible,
    getPlayerEvolution: () => stageIndex + 1,
    getWorldId: () => worldId,
    getPlayerNest: () => design().nest.position,
    getRivalNests: () => design().rivals.bases,
    getHideouts: () => hideoutsFor(worldId),
    getMinePositions: minePositions,
    getStageIndex: () => stageIndex,
    getTime: () => time,
    label: probeLabel,
  }, createView);

  function advance(dt) {
    time += dt;
    eggs.updateWorldEggMotion(dt, time);
    guards.update(dt, rivalChasing);
  }

  function createEnemies() {
    return createEnemySystem({
      world: root,
      eggLayer,
      eggSystem: eggs,
      enemyFrames: [Texture.EMPTY],
      enemyNestFrames: [Texture.EMPTY],
      playerCloudTexture: Texture.EMPTY,
      label: (content) => new Text({ text: content }),
      getPlayerPosition: () => player.position,
      getTime: () => time,
      getCarriedEggScale: () => 0.7,
      getPlayerEvolution: () => stageIndex + 1,
      onRivalGrowth: () => {},
      onRedIntroSteal: () => {},
      onPlayerRobbed: () => {},
      onEnemyCollectedEgg: () => {},
      onPlayerCarriedCountChanged: () => {},
      isGuardEngaged: () => guards.isEngaged(),
      getRivalLayout: () => design().rivals,
    });
  }

  function carry(count) {
    const carried = [];
    for (let index = 0; index < count; index += 1) {
      const egg = eggs.spawnEgg(design().nest.position, stageIndex, {
        type: "NORMAL",
        source: "CLUSTER",
      });
      eggs.addCarriedEgg(root.addChild(egg));
      carried.push(egg);
    }
    return carried;
  }

  function collect(egg) {
    eggLayer.removeChild(egg);
    root.addChild(egg);
    eggs.addCarriedEgg(egg);
  }

  return {
    root,
    eggLayer,
    player,
    eggs,
    guardSystem: guards,
    guards: guards.guards,
    advance,
    createEnemies,
    carry,
    collect,
    time: () => time,
    worldIdValue: () => worldId,
    visible: (value) => {
      visible = value;
    },
    rivalChasing: (value) => {
      rivalChasing = value;
    },
    setWorld: (value) => {
      worldId = value;
    },
    setEvolution: (value) => {
      stageIndex = value - 1;
      advance(0);
    },
  };
}

function guardEggsInLayer(fixture) {
  return fixture.eggs.eggs.filter(
    (egg) =>
      egg.parent === fixture.eggLayer &&
      fixture.eggs.getEggData(egg).source === "GUARD_POST",
  );
}

function ringPosition(post, index) {
  const angle = -Math.PI / 2 + (index / GUARD.postEggCount) * Math.PI * 2;
  return {
    x: post.x + Math.cos(angle) * GUARD.postEggRingRadius,
    y: post.y + Math.sin(angle) * GUARD.postEggRingRadius,
  };
}

function assertPostValid(fixture, guard, otherPosts) {
  const post = guard.post;
  const design = designFor(fixture.worldIdValue());
  const inset = GUARD.chaseRadius + GUARD.waterClearance;
  assert.ok(post.x >= PLAYABLE_BOUNDS.left + inset - 1e-9, "post inside left edge");
  assert.ok(post.x <= PLAYABLE_BOUNDS.right - inset + 1e-9, "post inside right edge");
  assert.ok(post.y >= PLAYABLE_BOUNDS.top + inset - 1e-9, "post inside top edge");
  assert.ok(post.y <= PLAYABLE_BOUNDS.bottom - inset + 1e-9, "post inside bottom edge");
  const nest = design.nest.position;
  assert.ok(
    Math.hypot(post.x - nest.x, post.y - nest.y) > GUARD.chaseRadius + GUARD.clearances.playerNest,
    "post more than 950 from player nest",
  );
  const zones = [
    ...design.rivals.bases.map((p) => [p, GUARD.clearances.rivalNest]),
    ...minePositions().map((p) => [p, GUARD.clearances.mine]),
    ...hideoutsFor(fixture.worldIdValue()).map((p) => [p, GUARD.clearances.hideout]),
    ...otherPosts.map((p) => [p, GUARD.clearances.otherPost]),
  ];
  for (const [point, clearance] of zones) {
    assert.ok(
      Math.hypot(post.x - point.x, post.y - point.y) > GUARD.chaseRadius + clearance,
      "post far from rivals, mine, hideouts and other post",
    );
  }
  assert.equal(guard.eggs.length, GUARD.postEggCount);
  for (let index = 0; index < GUARD.postEggCount; index += 1) {
    const egg = guard.eggs[index];
    assert.ok(egg, "post egg exists");
    assert.equal(egg.parent, fixture.eggLayer);
    const data = fixture.eggs.getEggData(egg);
    assert.equal(data.type, "NORMAL");
    assert.equal(data.source, "GUARD_POST");
    const expected = ringPosition(post, index);
    assert.ok(Math.hypot(egg.x - expected.x, egg.y - expected.y) < 1e-6, "egg on 96 ring");
  }
}

// 1. Existence by evolution and world.
{
  const grass = createFixture({ world: "grass-world", evolution: 3 });
  grass.advance(0.016);
  assert.equal(grass.guards.length, 0, "no guard at evolution 3");
  for (const [evolution, expected] of [[4, 1], [5, 1], [6, 2], [7, 2], [10, 2]]) {
    grass.setEvolution(evolution);
    assert.equal(grass.guards.length, expected, `grass evolution ${evolution}`);
    assert.ok(grass.guards.length <= GUARD.maxCount);
  }
  grass.setEvolution(3);
  assert.equal(grass.guards.length, 0, "guard removed below evolution 4");
}

const sharedLayoutWorlds = ["water-world", "desert-world", "ice-world", "lava-world"];
for (const world of sharedLayoutWorlds) {
  const fixture = createFixture({ world, evolution: 3 });
  fixture.advance(0.016);
  assert.equal(fixture.guards.length, 0, `no guard in ${world} at evolution 3`);
  for (const [evolution, expected] of [[4, 1], [6, 1], [10, 1]]) {
    fixture.setEvolution(evolution);
    assert.equal(fixture.guards.length, expected, `${world} evolution ${evolution}`);
  }
}

// 2. Post placement, ring eggs and map-goal exclusion.
for (const [world, evolution, expected] of [
  ["grass-world", 4, 1],
  ["grass-world", 6, 2],
  ...sharedLayoutWorlds.flatMap((world) => [[world, 4, 1], [world, 6, 1]]),
]) {
  const fixture = createFixture({ world, evolution });
  fixture.advance(0.016);
  assert.equal(fixture.guards.length, expected, `${world} evolution ${evolution}`);
  for (const guard of fixture.guards) {
    const others = fixture.guards.filter((other) => other !== guard).map((other) => other.post);
    assertPostValid(fixture, guard, others);
    assert.ok(Math.hypot(guard.container.x - guard.post.x, guard.container.y - guard.post.y) - GUARD.patrolRadius < 1e-6);
  }
  assert.equal(fixture.eggs.countActiveWorldEggs(), 0, "guard eggs not counted in map goal");
  assert.deepEqual(fixture.eggs.getActiveWorldEggs(), []);
  assert.equal(guardEggsInLayer(fixture).length, 6 * expected);
}

// 2b. Repeated placement never fails or exceeds two guards.
for (const world of Object.keys(designs)) {
  const fixture = createFixture({ world, evolution: 4 });
  for (const evolution of [4, 6]) {
    fixture.setEvolution(evolution);
    const expected = world === "grass-world" && evolution === 6 ? 2 : 1;
    for (let run = 0; run < 100; run += 1) {
      fixture.guardSystem.resetForScene();
      fixture.advance(0);
      assert.equal(fixture.guards.length, expected, `${world} evo ${evolution} run ${run}`);
      for (const guard of fixture.guards) {
        const others = fixture.guards.filter((other) => other !== guard).map((other) => other.post);
        assertPostValid(fixture, guard, others);
      }
    }
  }
}

// 3. Patrol: orbit radius and 78 u/s.
{
  const fixture = createFixture({ world: "grass-world", evolution: 4 });
  fixture.advance(0.016);
  const [guard] = fixture.guards;
  const post = guard.post;
  assert.equal(guard.phase, "patrol");
  assert.equal(guard.alert.visible, false);
  const radius = () => Math.hypot(guard.container.x - post.x, guard.container.y - post.y);
  assert.ok(Math.abs(radius() - GUARD.patrolRadius) < 1e-6, "starts on patrol ring");
  const startAngle = Math.atan2(guard.container.y - post.y, guard.container.x - post.x);
  let unwrapped = 0;
  let previous = startAngle;
  for (let step = 0; step < 20; step += 1) {
    fixture.advance(0.05);
    const angle = Math.atan2(guard.container.y - post.y, guard.container.x - post.x);
    let delta = angle - previous;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    unwrapped += delta;
    previous = angle;
    assert.ok(Math.abs(radius() - GUARD.patrolRadius) < 1e-6, "stays on patrol ring");
  }
  assert.equal(guard.phase, "patrol");
  assert.ok(Math.abs(unwrapped - (GUARD.patrolSpeed / GUARD.patrolRadius) * 1) < 1e-3, "orbit speed 78 u/s");
}

// 4. Warning, chase, touch (empty queue), close, return and patrol again.
{
  const fixture = createFixture({ world: "grass-world", evolution: 4 });
  fixture.advance(0.016);
  const [guard] = fixture.guards;
  const post = guard.post;
  fixture.player.position.set(post.x, post.y);
  fixture.advance(0.01);
  assert.equal(guard.phase, "warn", "visible player in area starts warning");
  assert.equal(guard.alert.visible, true, "alert shown in warning");
  assert.equal(guard.alert.text, "!");
  assert.equal(fixture.guardSystem.isEngaged(), true);
  const warnX = guard.container.x;
  const warnY = guard.container.y;
  const expectedFacing = Math.atan2(fixture.player.y - warnY, fixture.player.x - warnX);
  assert.ok(Math.abs(guard.facing - expectedFacing) < 1e-9, "faces the player while warning");
  for (let step = 0; step < 49; step += 1) {
    fixture.advance(0.01);
    assert.equal(guard.phase, "warn", `still warning at ${(step + 1) * 0.01}s`);
    assert.equal(guard.container.x, warnX, "guard stands still while warning");
    assert.equal(guard.container.y, warnY);
    assert.equal(guard.alert.visible, true);
  }
  fixture.advance(0.01);
  assert.equal(guard.phase, "chase", "chases after 0.5 s of warning");
  assert.equal(guard.alert.visible, false, "alert hidden on chase");
  assert.equal(fixture.guardSystem.isEngaged(), true);
  const beforeChase = Math.hypot(guard.container.x - fixture.player.x, guard.container.y - fixture.player.y);
  fixture.advance(0.1);
  const afterChase = Math.hypot(guard.container.x - fixture.player.x, guard.container.y - fixture.player.y);
  assert.ok(Math.abs(beforeChase - afterChase - GUARD.chaseSpeed * 0.1) < 1e-6, "chase speed 200 u/s");
  assert.equal(guard.phase, "chase");

  let steps = 0;
  while (guard.phase === "chase" && steps < 500) {
    fixture.advance(0.01);
    steps += 1;
    const far = Math.hypot(guard.container.x - post.x, guard.container.y - post.y);
    assert.ok(far <= GUARD.chaseRadius + 1e-6, "chase stays inside 350 area");
  }
  assert.equal(guard.phase, "return", "empty-queue touch returns");
  assert.ok(Math.abs(guard.closeRemaining - GUARD.closeDuration) < 1e-9, "close lasts 0.3 s");
  assert.equal(fixture.eggs.isPlayerProtected(), false, "empty queue gives no protection");
  assert.equal(fixture.eggs.eggs.filter((egg) => fixture.eggs.isDroppedEgg(egg)).length, 0);
  assert.equal(fixture.guardSystem.isEngaged(), false, "return is not engaged");
  const touchX = guard.container.x;
  const touchY = guard.container.y;
  fixture.advance(0.1);
  assert.equal(guard.phase, "return");
  assert.ok(Math.abs(guard.closeRemaining - 0.2) < 1e-9);
  assert.equal(guard.container.x, touchX, "guard holds during close");
  assert.equal(guard.container.y, touchY);
  fixture.advance(0.2);
  assert.equal(guard.closeRemaining, 0, "close ends after 0.3 s");
  assert.equal(guard.container.x, touchX, "close frame still holds");
  const returnStartRadius = Math.hypot(guard.container.x - post.x, guard.container.y - post.y);
  fixture.advance(0.1);
  const returnRadius = Math.hypot(guard.container.x - post.x, guard.container.y - post.y);
  assert.ok(Math.abs(returnRadius - returnStartRadius - GUARD.patrolSpeed * 0.1) < 1e-6, "returns at 78 u/s");
  let lastX = guard.container.x;
  let lastY = guard.container.y;
  steps = 0;
  while (guard.phase === "return" && steps < 500) {
    fixture.advance(0.01);
    steps += 1;
    const moved = Math.hypot(guard.container.x - lastX, guard.container.y - lastY);
    assert.ok(moved <= GUARD.patrolSpeed * 0.01 + 1e-6, "return moves without teleporting");
    lastX = guard.container.x;
    lastY = guard.container.y;
  }
  assert.equal(guard.phase, "patrol", "returns to patrol");
  assert.ok(
    Math.abs(Math.hypot(guard.container.x - post.x, guard.container.y - post.y) - GUARD.patrolRadius) < 1e-6,
    "lands on the patrol ring",
  );
}

// 5. Chase is capped at 350 from the post.
{
  const fixture = createFixture({ world: "grass-world", evolution: 4 });
  fixture.advance(0.016);
  fixture.carry(3);
  const [guard] = fixture.guards;
  const post = guard.post;
  const radialX = (guard.container.x - post.x) / GUARD.patrolRadius;
  const radialY = (guard.container.y - post.y) / GUARD.patrolRadius;
  fixture.player.position.set(
    post.x + radialX * (GUARD.patrolRadius + 100),
    post.y + radialY * (GUARD.patrolRadius + 100),
  );
  fixture.advance(0.01);
  assert.equal(guard.phase, "warn");
  let warnSteps = 0;
  while (guard.phase === "warn" && warnSteps < 200) {
    fixture.advance(0.01);
    warnSteps += 1;
  }
  assert.equal(guard.phase, "chase");
  fixture.player.position.set(post.x + 3000, post.y);
  let maxRadius = 0;
  let returned = false;
  for (let step = 0; step < 400; step += 1) {
    fixture.advance(0.01);
    maxRadius = Math.max(
      maxRadius,
      Math.hypot(guard.container.x - post.x, guard.container.y - post.y),
    );
    if (guard.phase === "return") returned = true;
  }
  assert.ok(returned, "returns after reaching the 350 limit");
  assert.ok(maxRadius <= GUARD.chaseRadius + 1e-6, "never passes 350 from post");
  assert.ok(maxRadius >= GUARD.chaseRadius - 1e-6, "reaches 350 from post");
  assert.equal(fixture.eggs.carriedEggs.length, 3, "no touch without contact");
  assert.equal(guard.phase, "patrol", "back to patrol after returning");
}

// 6. Touch drops 2 eggs, protects the player, and drops nothing while protected.
{
  const fixture = createFixture({ world: "grass-world", evolution: 4 });
  fixture.advance(0.016);
  const carried = fixture.carry(5);
  const [guard] = fixture.guards;
  const post = guard.post;
  fixture.player.position.set(post.x, post.y);
  let steps = 0;
  while (fixture.eggs.carriedEggs.length === 5 && steps < 800) {
    fixture.advance(0.01);
    steps += 1;
  }
  assert.equal(fixture.eggs.carriedEggs.length, 3, "two eggs drop on touch");
  assert.deepEqual(
    fixture.eggs.carriedEggs,
    carried.slice(0, 3),
    "the tail of the queue falls",
  );
  const droppedEggs = fixture.eggs.eggs.filter((egg) => fixture.eggs.isDroppedEgg(egg));
  assert.equal(droppedEggs.length, 2);
  assert.deepEqual(new Set(droppedEggs), new Set(carried.slice(3)));
  assert.equal(fixture.eggs.isPlayerProtected(), true, "touch grants protection");
  assert.equal(guard.phase, "return");
  assert.ok(Math.abs(guard.closeRemaining - GUARD.closeDuration) < 1e-9, "close shown on touch");
  fixture.advance(0.05);
  assert.ok(fixture.player.alpha < 1, "protected player pulses");
  assert.equal(fixture.eggs.carriedEggs.length, 3, "no extra drop during protection");
  fixture.advance(1.4);
  assert.equal(fixture.eggs.isPlayerProtected(), true, "still protected before 1.5 s");
  assert.equal(fixture.eggs.carriedEggs.length, 3);
  assert.equal(fixture.eggs.eggs.filter((egg) => fixture.eggs.isDroppedEgg(egg)).length, 2);
  fixture.advance(0.1);
  assert.equal(fixture.eggs.isPlayerProtected(), false, "protection ends at 1.5 s");
  assert.equal(fixture.player.alpha, 1);
  assert.equal(fixture.eggs.carriedEggs.length, 3, "guard never drops again in this pass");
}

// 7. Becoming protected ends the chase without touching.
{
  const fixture = createFixture({ world: "grass-world", evolution: 4 });
  fixture.advance(0.016);
  fixture.carry(5);
  const [guard] = fixture.guards;
  fixture.player.position.set(guard.post.x, guard.post.y);
  let steps = 0;
  while (guard.phase !== "chase" && steps < 200) {
    fixture.advance(0.01);
    steps += 1;
  }
  assert.equal(guard.phase, "chase");
  assert.equal(
    fixture.eggs.dropCarriedEggs(1, { x: fixture.player.x, y: fixture.player.y }),
    1,
  );
  assert.equal(fixture.eggs.isPlayerProtected(), true);
  assert.equal(fixture.eggs.carriedEggs.length, 4);
  fixture.advance(0.01);
  assert.equal(guard.phase, "return", "protection ends the chase");
  assert.equal(fixture.eggs.carriedEggs.length, 4, "no touch while protected");
  assert.equal(fixture.eggs.eggs.filter((egg) => fixture.eggs.isDroppedEgg(egg)).length, 1);
  fixture.advance(0.5);
  assert.equal(fixture.eggs.carriedEggs.length, 4, "guard does not touch during protection");
}

// 8. Hiding ends the chase and prevents warning.
{
  const fixture = createFixture({ world: "grass-world", evolution: 4 });
  fixture.advance(0.016);
  fixture.carry(5);
  const [guard] = fixture.guards;
  fixture.player.position.set(guard.post.x, guard.post.y);
  let steps = 0;
  while (guard.phase !== "chase" && steps < 200) {
    fixture.advance(0.01);
    steps += 1;
  }
  assert.equal(guard.phase, "chase");
  fixture.visible(false);
  fixture.advance(0.01);
  assert.equal(guard.phase, "return", "hidden player ends the chase");
  assert.equal(fixture.eggs.carriedEggs.length, 5, "no touch when hidden");
  assert.equal(fixture.guardSystem.isEngaged(), false);

  const hidden = createFixture({ world: "grass-world", evolution: 4 });
  hidden.advance(0.016);
  const hiddenGuard = hidden.guards[0];
  hidden.visible(false);
  hidden.player.position.set(hiddenGuard.post.x, hiddenGuard.post.y);
  for (let step = 0; step < 100; step += 1) hidden.advance(0.01);
  assert.equal(hiddenGuard.phase, "patrol", "hidden player never triggers warning");
  assert.equal(hiddenGuard.alert.visible, false);
  hidden.visible(true);
  hidden.advance(0.01);
  assert.equal(hiddenGuard.phase, "warn", "visible player triggers warning");
}

// 9. Only one chases at a time, in both directions.
{
  const guardFirst = createFixture({ world: "grass-world", evolution: 4 });
  guardFirst.advance(0.016);
  const enemies = guardFirst.createEnemies();
  const [rival] = enemies.enemies;
  assert.equal(enemies.canChase(rival), true, "rival may chase while guard patrols");
  const [guard] = guardFirst.guards;
  guardFirst.player.position.set(guard.post.x, guard.post.y);
  guardFirst.advance(0.01);
  assert.equal(guard.phase, "warn");
  assert.equal(enemies.canChase(rival), false, "rival cannot start while guard warns");
  let guardSteps = 0;
  while (guard.phase === "warn" && guardSteps < 200) {
    guardFirst.advance(0.01);
    guardSteps += 1;
  }
  assert.equal(guard.phase, "chase");
  assert.equal(enemies.canChase(rival), false, "rival cannot start while guard chases");

  const rivalFirst = createFixture({ world: "grass-world", evolution: 4 });
  rivalFirst.advance(0.016);
  const rivalFirstGuard = rivalFirst.guards[0];
  rivalFirst.rivalChasing(true);
  rivalFirst.player.position.set(rivalFirstGuard.post.x, rivalFirstGuard.post.y);
  for (let step = 0; step < 100; step += 1) rivalFirst.advance(0.01);
  assert.equal(rivalFirstGuard.phase, "patrol", "guard stays on patrol while a rival chases");
  assert.equal(rivalFirstGuard.alert.visible, false);
  assert.equal(rivalFirst.guardSystem.isEngaged(), false);
  rivalFirst.rivalChasing(false);
  rivalFirst.advance(0.01);
  assert.equal(rivalFirstGuard.phase, "warn", "guard notices once the rival stops");

  // Chase areas may overlap: put the player where both guards could notice.
  const pair = createFixture({ world: "grass-world", evolution: 6 });
  pair.advance(0.016);
  const [first, second] = pair.guards;
  second.post = { x: first.post.x + 620, y: first.post.y };
  first.orbitAngle = 0;
  second.orbitAngle = Math.PI;
  pair.player.position.set(first.post.x + 310, first.post.y);
  let chased = false;
  for (let step = 0; step < 100; step += 1) {
    pair.advance(0.01);
    assert.equal(second.phase === "patrol" || first.phase === "return", true, "second guard waits its turn");
    chased ||= first.phase === "chase";
  }
  assert.equal(chased, true, "first guard chases");
}

// 10. Post eggs respawn slowly and only while the player is far; rivals skip them.
{
  const fixture = createFixture({ world: "grass-world", evolution: 4 });
  fixture.advance(0.016);
  const [guard] = fixture.guards;
  const post = guard.post;

  const first = guard.eggs[0];
  fixture.collect(first);
  fixture.advance(0);
  assert.ok(guard.eggs[0] === null, "guard notices the egg was collected");
  for (let step = 0; step < 79; step += 1) fixture.advance(0.1);
  assert.ok(guard.eggs[0] === null, "no respawn before 8 s");
  fixture.advance(0.2);
  assert.ok(guard.eggs[0], "respawns after 8 s with player far");
  assert.equal(guard.eggs[0].parent, fixture.eggLayer);
  const respawned = guard.eggs[0];
  assert.equal(fixture.eggs.getEggData(respawned).source, "GUARD_POST");
  assert.equal(fixture.eggs.getEggData(respawned).type, "NORMAL");
  const expected = ringPosition(post, 0);
  assert.ok(Math.hypot(respawned.x - expected.x, respawned.y - expected.y) < 1e-6);

  const second = guard.eggs[1];
  fixture.collect(second);
  fixture.advance(0);
  assert.ok(guard.eggs[1] === null, "guard notices the second egg was collected");
  fixture.player.position.set(post.x + 500, post.y);
  for (let step = 0; step < 100; step += 1) fixture.advance(0.1);
  assert.ok(guard.eggs[1] === null, "no respawn while player is near (<600)");
  fixture.player.position.set(...Object.values(GRASS_LEVEL_DESIGN.nest.position));
  for (let step = 0; step < 79; step += 1) fixture.advance(0.1);
  assert.ok(guard.eggs[1] === null, "near time does not accumulate");
  fixture.advance(0.2);
  assert.ok(guard.eggs[1], "respawns after 8 s far again");

  assert.equal(fixture.eggs.countActiveWorldEggs(), 0, "post eggs stay out of the map goal");
  assert.deepEqual(fixture.eggs.getActiveWorldEggs(), []);
  assert.equal(guardEggsInLayer(fixture).length, 6);

  const enemies = fixture.createEnemies();
  const [rival] = enemies.enemies;
  guard.eggs.forEach((egg, index) => {
    rival.container.position.copyFrom(egg.position);
    enemies.updateAI(0.016, null, null);
    assert.equal(rival.target, null, `rival ignores guard egg ${index}`);
    assert.equal(egg.parent, fixture.eggLayer, "rival leaves guard egg in the layer");
    assert.equal(rival.eggs.length, 0);
  });
}

// 11. Clearing, resetting, and changing world/evolution.
for (const world of sharedLayoutWorlds) {
  const fixture = createFixture({ world: "grass-world", evolution: 6 });
  fixture.advance(0.016);
  assert.equal(fixture.guards.length, 2);
  assert.equal(guardEggsInLayer(fixture).length, 12);
  const carriedGuardEgg = fixture.guards[0].eggs[2];
  fixture.collect(carriedGuardEgg);
  const childrenBefore = fixture.root.children.length;
  fixture.guardSystem.clear();
  assert.equal(fixture.guards.length, 0, "clear removes guards");
  assert.equal(fixture.root.children.length, childrenBefore - 2, "guard containers removed");
  assert.equal(guardEggsInLayer(fixture).length, 0, "post eggs removed on clear");
  assert.equal(fixture.eggLayer.children.length, 0);
  assert.equal(carriedGuardEgg.destroyed, false, "carried guard egg survives clear");
  assert.equal(carriedGuardEgg.parent, fixture.root);
  assert.ok(fixture.eggs.carriedEggs.includes(carriedGuardEgg));
  assert.equal(fixture.eggs.getEggData(carriedGuardEgg).source, "GUARD_POST");

  fixture.advance(0.016);
  assert.equal(fixture.guards.length, 2, "guards respawn after clear");
  assert.equal(guardEggsInLayer(fixture).length, 12, "fresh post eggs after clear");

  fixture.setWorld(world);
  fixture.setEvolution(6);
  fixture.guardSystem.resetForScene();
  assert.equal(fixture.guards.length, 0, "resetForScene clears immediately");
  fixture.advance(0.016);
  assert.equal(fixture.guards.length, 1, `${world} evolution 6 has one guard`);
  assertPostValid(fixture, fixture.guards[0], []);
  fixture.setEvolution(3);
  assert.equal(fixture.guards.length, 0, `below evolution 4 no guard in ${world}`);
  assert.equal(guardEggsInLayer(fixture).length, 0);
  fixture.setEvolution(4);
  assert.equal(fixture.guards.length, 1, `${world} evolution 4 has one guard`);
}

// 12. Provisional crab art draws for every state and turns with the guard.
{
  for (const state of ["walk", "warn", "chase", "close", "idle"]) {
    const graphics = new Graphics();
    drawGuardCrab(graphics, state, 1.2, 3.4);
    assert.equal(graphics.rotation, 1.2, `art turns for ${state}`);
    assert.ok(graphics.context.instructions.length > 0, `art draws for ${state}`);
    const count = graphics.context.instructions.length;
    drawGuardCrab(graphics, state, -0.4, 7.1);
    assert.equal(graphics.rotation, -0.4);
    assert.equal(graphics.context.instructions.length, count, "redraw replaces the drawing");
  }
}

// 13. The atlas is published, including the actual animation and its one-shot clips.
{
  const published = new Map();
  viteConfig.plugins.find((plugin) => plugin.name === "game-assets-only").generateBundle.call({
    emitFile: ({ fileName, source }) => published.set(fileName, source),
  });
  const stem = "assets/creatures/caranguejo/evo1";
  for (const extension of [".webp", ".json"]) {
    const path = stem + extension;
    assert.deepEqual(published.get(path), readFileSync(new URL(`../public/${path}`, import.meta.url)));
  }
  assert.ok(!published.has(stem + ".anim.json"));
  const data = await decodeCreatureAnimation(Uint8Array.from(published.get(getCreatureAnimationPath(stem))).buffer);
  assert.equal(data.size, 140);
  assert.equal(data.warn.loop, false);
  assert.equal(data.chase.loop, true);
  assert.equal(data.close.loop, false);
}

const clip = (x, loop = true) => ({ dur: 1, loop, curves: { probe: { x: [[0, x], [1, x + 1]] } }, mesh: {} });
const crab = {
  data: decodeCreatureData({
    name: "probe", evo: 1, size: 140, atlas: "probe.png", atlasSize: [1, 1], fps: 24, unit: 1,
    parts: [{ name: "probe", parent: null, pivot: [0, 0], type: "rigid", frame: "mark", rect: [0, 0, 1, 1] }],
    idle: clip(0), walk: { ...clip(10), speed: 78, rate: 1 },
    warn: clip(20, false), chase: clip(30), close: clip(40, false), turn: { curves: {}, mesh: {} },
  }),
  atlas: Texture.WHITE,
  frames: new Map([["mark", Texture.WHITE]]),
};
const flushLoads = () => new Promise((resolve) => setImmediate(resolve));
const frame = {
  phase: "patrol", closeRemaining: 0, facing: 0, time: 0,
  movement: { x: 0, y: 0 }, toPlayer: { x: 1, y: 0 },
};
const near = (value, expected, message) => assert.ok(Math.abs(value - expected) < 1e-9, message);

// 14. One lazy request per system; removed views never attach late, even after a world reset.
for (const world of sharedLayoutWorlds) {
  let resolve;
  let requests = 0;
  const createView = createGuardViewFactory(() => {
    requests++;
    return new Promise((done) => { resolve = done; });
  });
  const fixture = createFixture({ evolution: 3, createView });
  fixture.advance(0.016);
  assert.equal(requests, 0);
  fixture.setEvolution(6);
  assert.equal(requests, 1);
  const [gone, alsoGone] = fixture.guards;
  const fallback = gone.view.container.children[0];
  assert.equal(fallback.visible, true);
  assert.ok(fallback.context.instructions.length > 0);
  fixture.setWorld(world);
  fixture.guardSystem.resetForScene();
  fixture.advance(0.016);
  const [current] = fixture.guards;
  assert.equal(requests, 1);
  resolve(crab);
  await flushLoads();
  for (const removed of [gone, alsoGone]) {
    assert.equal(removed.view.container.destroyed, true);
    assert.equal(removed.view.container.children.length, 0);
  }
  fixture.advance(0.016);
  const [provisional, animated] = current.view.container.children;
  assert.equal(provisional.visible, false);
  assert.equal(animated.visible, true);
  const [caster] = fixture.guardSystem.getPosedShadows(9);
  assert.equal(caster.source, animated, "the shadow follows the animated crab");
  assert.equal(caster.drop, 9);
  assert.deepEqual(caster.shadow.children.map((part) => part.x), animated.children.map((part) => part.x));
  fixture.guardSystem.clear();
  assert.equal(animated.destroyed, true);
  assert.equal(caster.shadow.destroyed, true);
  assert.deepEqual(fixture.guardSystem.getPosedShadows(9), []);
  assert.equal(current.container.parent, null);
}

// 15. Walk travels sideways in both directions; phases blend and face the player.
{
  const createView = createGuardViewFactory(async () => crab);
  const view = createView();
  const reverse = createView();
  await flushLoads();
  const animation = view.container.children[1];
  const mark = animation.children[0];
  const reverseAnimation = reverse.container.children[1];
  view.update(0.25, { ...frame, movement: { x: 19.5, y: 0 } });
  near(mark.x, 10.25, "patrol uses forward walk at 78 px/s");
  near(animation.rotation, 0, "body points up while travelling right");
  reverse.update(0.25, { ...frame, movement: { x: -19.5, y: 0 } });
  near(reverseAnimation.children[0].x, 10.75, "walk goes backwards without turning the shell");
  near(reverseAnimation.rotation, 0, "uses nearer of the two sideways orientations");
  view.update(0.05, { ...frame, phase: "warn" });
  near(mark.x, (10.25 + 20.05) / 2, "walk to warn blends over 0.1 s");
  assert.ok(animation.rotation > 0 && animation.rotation < Math.PI / 2, "turn does not snap");
  view.update(0.2, { ...frame, phase: "warn" });
  near(mark.x, 20.25, "warn keeps playing without restarting");
  near(animation.rotation, Math.PI / 2, "warn points -y towards the player");
  view.update(0.2, { ...frame, phase: "chase", movement: { x: 20, y: 0 } });
  near(mark.x, 30.1, "chase uses actual speed divided by 200 px/s");
  view.update(0.05, { ...frame, phase: "return", closeRemaining: 0.25 });
  near(mark.x, (30.1 + 40.05) / 2, "chase to close has the same 0.1 s blend");
  view.update(0.05, { ...frame, phase: "return", closeRemaining: 0.2 });
  near(mark.x, 40.1, "close overrides return");
  view.update(0.25, { ...frame, phase: "return", movement: { x: 0, y: 19.5 } });
  near(mark.x, 10.25, "return switches back to walk");
  view.destroy();
  reverse.destroy();
}

// 16. Failed art never hides the provisional view.
{
  const error = new Error("atlas unavailable");
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  const view = createGuardViewFactory(async () => { throw error; })();
  try {
    await flushLoads();
    view.update(0.016, { ...frame, phase: "warn" });
    assert.deepEqual(warnings.map(([, cause]) => cause), [error]);
    assert.equal(view.container.children.length, 1);
    assert.equal(view.container.children[0].visible, true);
    assert.ok(view.container.children[0].context.instructions.length > 0);
  } finally {
    console.warn = originalWarn;
    view.destroy();
  }
}

console.log("Guard: gameplay, lazy load/fallback, cleanup, phase playback/direction and published art passed.");
