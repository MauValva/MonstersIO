import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Container, Graphics, Text, Texture } from "pixi.js";

// Match Vite's extensionless resolution for every relative import.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(
      /^\.\.?\//.test(specifier) && !specifier.endsWith(".ts")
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
const { createEggSystem } = await import("../src/systems/eggs/egg-system.ts");
const { createGuardSystem } = await import("../src/systems/enemies/guard-system.ts");
const { drawGuardCrab } = await import("../src/systems/enemies/guard-art.ts");
const { createEnemySystem } = await import("../src/systems/enemies/enemy-system.ts");
hooks.deregister();

const designFor = (worldId) =>
  worldId === "water-world" ? WATER_LEVEL_DESIGN : GRASS_LEVEL_DESIGN;
const hideoutsFor = (worldId) =>
  worldId === "water-world"
    ? (WATER_LEVEL_DESIGN.hideouts ?? [])
    : PLANT_POSITIONS;
const minePositions = () => [GOLD_MINE_CONFIG.center, ...GOLD_MINE_CONFIG.spawnLocations];
const probeLabel = (content, size, color) =>
  new Text({ text: content, style: { fontSize: size ?? 18, fill: color ?? 0xffffff } });

function createFixture({ world = "grass-world", evolution = 4 } = {}) {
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
  });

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

  const water = createFixture({ world: "water-world", evolution: 3 });
  water.advance(0.016);
  assert.equal(water.guards.length, 0, "no guard in water at evolution 3");
  for (const [evolution, expected] of [[4, 1], [6, 1], [10, 1]]) {
    water.setEvolution(evolution);
    assert.equal(water.guards.length, expected, `water evolution ${evolution}`);
  }
}

// 2. Post placement, ring eggs and map-goal exclusion.
for (const [world, evolution, expected] of [
  ["grass-world", 4, 1],
  ["grass-world", 6, 2],
  ["water-world", 4, 1],
  ["water-world", 6, 1],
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
for (const world of ["grass-world", "water-world"]) {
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
{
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

  fixture.setWorld("water-world");
  fixture.setEvolution(6);
  fixture.guardSystem.resetForScene();
  assert.equal(fixture.guards.length, 0, "resetForScene clears immediately");
  fixture.advance(0.016);
  assert.equal(fixture.guards.length, 1, "water evolution 6 has one guard");
  assertPostValid(fixture, fixture.guards[0], []);
  fixture.setEvolution(3);
  assert.equal(fixture.guards.length, 0, "below evolution 4 no guard in water");
  assert.equal(guardEggsInLayer(fixture).length, 0);
  fixture.setEvolution(4);
  assert.equal(fixture.guards.length, 1, "water evolution 4 has one guard");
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

console.log(
  "Guard: unlock by evolution/world, post placement and clearances, ring eggs, state cycle/durations, 350 limit, touch drops, protection/hide, single chaser, respawn and art passed.",
);
