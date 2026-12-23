import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Container, Texture } from "pixi.js";
import { DROPPED_EGGS as settings } from "../src/config/dropped-eggs.ts";
import { PLAYABLE_BOUNDS as bounds } from "../src/config/game-config.ts";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(/^\.\.?\//.test(specifier) && !specifier.endsWith(".ts")
      ? specifier + ".ts" : specifier, context);
  },
});
const { createEggSystem } = await import("../src/systems/eggs/egg-system.ts");
const { createEnemySystem } = await import("../src/systems/enemies/enemy-system.ts");
const { layRestoredTrail } = await import("../src/systems/eggs/restored-trail.ts");
hooks.deregister();

const origin = { x: bounds.left, y: bounds.bottom };
const normal = { type: "NORMAL", coinValue: 1, progressionValue: 1, source: "CLUSTER" };
const coin = { type: "COIN", coinValue: 25, progressionValue: 4, source: "GOLD_MINE" };

function createFixture(position = origin) {
  const world = new Container();
  const eggLayer = world.addChild(new Container());
  const player = world.addChild(new Container({ position }));
  let remaining = null;
  let time = 0;
  const eggs = createEggSystem({
    eggLayer,
    eggFrames: [Texture.EMPTY],
    coinTexture: Texture.WHITE,
    eggResolutionScale: 1,
    getStageIndex: () => 0,
    getPlayerPosition: () => player.position,
    getNestPosition: () => position,
    getCarriedEggScale: () => 0.7,
    getCarriedEggGap: () => 20,
    onCarriedEggsDropped: (count) => { remaining = count; },
    setDropProtectionAlpha: (alpha) => { player.alpha = alpha; },
  });
  function advance(dt) {
    time += dt;
    eggs.updateWorldEggMotion(dt, time);
  }
  function carry(data) {
    const egg = eggs.spawnEgg(position, 0, data);
    eggs.addCarriedEgg(world.addChild(egg));
    return egg;
  }
  return { eggs, world, eggLayer, player, advance, carry, time: () => time, remaining: () => remaining };
}

{
  const { eggs, player, advance, carry, remaining } = createFixture();
  assert.equal(eggs.dropCarriedEggs(2, origin), 0);
  assert.equal(eggs.isPlayerProtected(), false);
  assert.equal(remaining(), null);
  const plain = carry(normal);
  const gold = carry(coin);
  const wild = eggs.spawnEgg(origin, 0);
  assert.equal(eggs.dropCarriedEggs(99, origin), 2);
  assert.deepEqual(eggs.carriedEggs, []);
  assert.equal(remaining(), 0);
  assert.equal(eggs.canPlayerCollectEgg(plain), false);
  assert.equal(eggs.canPlayerCollectEgg(gold), false);
  advance(settings.jumpDuration / 2);
  assert.ok(gold.children[0].y < 0, "egg arcs upward before landing");
  assert.ok(player.alpha < 1, "protected player pulses");
  advance(settings.jumpDuration / 2);
  for (const egg of [plain, gold]) {
    assert.ok(egg.x >= bounds.left && egg.x <= bounds.right);
    assert.ok(egg.y >= bounds.top && egg.y <= bounds.bottom);
    assert.ok(Math.hypot(egg.x - origin.x, egg.y - origin.y) <= 200 + 1e-9);
    assert.equal(egg.children[0].y, 0);
    assert.equal(eggs.canPlayerCollectEgg(egg), true);
  }
  assert.ok(Math.hypot(plain.x - gold.x, plain.y - gold.y) > 0);
  assert.deepEqual(eggs.getActiveWorldEggs(), [wild]);
  assert.equal(eggs.countActiveWorldEggs(), 1);

  plain.removeFromParent();
  eggs.addCarriedEgg(plain);
  gold.removeFromParent();
  eggs.addCarriedEgg(gold);
  assert.equal(eggs.isDroppedEgg(gold), false);
  assert.deepEqual(eggs.getEggData(plain), normal);
  assert.deepEqual(eggs.getEggData(gold), coin);
  assert.equal(eggs.dropCarriedEggs(1, origin), 0);
  advance(1.49 - settings.jumpDuration);
  assert.equal(eggs.isPlayerProtected(), true);
  assert.equal(eggs.dropCarriedEggs(1, origin), 0);
  advance(0.011);
  assert.equal(eggs.isPlayerProtected(), false);
  assert.equal(player.alpha, 1);
  assert.equal(eggs.dropCarriedEggs(1, origin), 1);
  assert.deepEqual(eggs.carriedEggs, [plain], "only the tail drops");
  advance(settings.jumpDuration + 5 - 0.01);
  assert.equal(gold.alpha, 1, "only the final three ground seconds blink");
  advance(0.01 + settings.blinkPeriod / 2);
  assert.ok(gold.alpha < 1);
  assert.equal(eggs.canPlayerCollectEgg(gold), true, "blinking does not block pickup");
  advance(3 - settings.blinkPeriod / 2 - 0.001);
  assert.equal(eggs.isDroppedEgg(gold), true, "still on the ground at 7.999s");
  advance(0.002);
  assert.equal(gold.parent, null);
  assert.equal(eggs.isDroppedEgg(gold), false);
  assert.equal(eggs.eggs.includes(gold), false);
  assert.equal(eggs.spawnEgg(origin, 0).alpha, 1, "pool reuse clears blink");
  assert.equal(eggs.dropCarriedEggs(1, origin), 1);
  advance(settings.protectionBlinkPeriod / 2);
  eggs.clear();
  assert.equal(eggs.isPlayerProtected(), false);
  assert.equal(player.alpha, 1);
  assert.equal(eggs.isDroppedEgg(plain), false);
  assert.deepEqual(eggs.eggs, []);
  assert.deepEqual(eggs.carriedEggs, []);
}

{
  const position = { x: 3000, y: 0 };
  const { eggs, world, eggLayer, player, carry, advance, time } = createFixture(position);
  const carried = carry(normal);
  carried.x += 100;
  const dropped = carry(coin);
  const rivals = createEnemySystem({
    world, eggLayer, eggSystem: eggs,
    enemyFrames: [Texture.EMPTY], enemyNestFrames: [Texture.EMPTY],
    playerCloudTexture: Texture.EMPTY,
    getPlayerPosition: () => player.position, getTime: time,
    getCarriedEggScale: () => 0.7, getPlayerEvolution: () => 1,
    onPlayerCarriedCountChanged: () => {}, onPlayerRobbed: () => {},
    onRedIntroSteal: () => {}, onEnemyCollectedEgg: () => {},
    getRivalLayout: () => ({ bases: [{ x: 2700, y: 0 }], enemies: [position] }),
  });
  const [rival] = rivals.enemies;
  assert.equal(eggs.dropCarriedEggs(1, position), 1);
  rivals.resolveStealing();
  assert.deepEqual(eggs.carriedEggs, [carried], "protection prevents rival theft");
  advance(1.5);
  rival.container.position.copyFrom(dropped.position);
  rivals.updateAI(0, null);
  assert.equal(rival.target, null, "rivals do not target or collect landed eggs");
  assert.equal(dropped.parent, eggLayer);
  rival.container.position.copyFrom(player.position);
  rivals.resolveStealing();
  assert.deepEqual(rival.eggs, [carried], "normal stealing resumes when protection ends");
}

{
  const gap = { first: 60, next: 44 };
  const center = { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 };
  for (const player of [center, { x: bounds.left, y: bounds.top }, { x: bounds.right, y: bounds.bottom }]) {
    const trail = layRestoredTrail(player, 48, gap);
    assert.equal(trail.length, 48);
    trail.forEach((egg, index) => {
      assert.ok(egg.x >= bounds.left && egg.x <= bounds.right && egg.y >= bounds.top && egg.y <= bounds.bottom);
      const leader = index === 0 ? player : trail[index - 1];
      assert.ok(Math.abs(Math.hypot(egg.x - leader.x, egg.y - leader.y) - (index === 0 ? gap.first : gap.next)) < 1e-6,
        "restored eggs keep the trail gap instead of piling up");
    });
  }
}

console.log("Dropped eggs: queue, reachable landing, recovery, timeout, protection, rivals and cleanup passed.");
