import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function loadTypeScriptModule(relativePath, dependencies = {}) {
  const source = readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    fileName: relativePath,
  });
  const module = { exports: {} };
  function requireDependency(name) {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  }
  new Function("exports", "module", "require", outputText)(module.exports, module, requireDependency);
  return module.exports;
}

const guide = loadTypeScriptModule("src/systems/guidance/guide-target.ts");
const { WORLD_GUIDANCE_CONFIG } = loadTypeScriptModule("src/config/world-guidance-config.ts", {
  "../systems/guidance/guide-target": guide,
});
const gameConfig = loadTypeScriptModule("src/config/game-config.ts");
const { CREATURE_CHOICE_EGGS, WORLD_EVOLUTION_CONFIGS } = loadTypeScriptModule("src/config/world-evolution-config.ts", {
  "./game-config": gameConfig,
});
const levelProgress = loadTypeScriptModule("src/systems/progression/level-progress.ts");
const { getLevelProgress, getNextProgressThreshold, shouldGuideNest } = levelProgress;
const { createLevelProgressAnimation, createLevelProgressPlacement } =
  loadTypeScriptModule("src/systems/progression/level-progress-indicator.ts", {
    "pixi.js": {},
    "./level-progress": levelProgress,
  });
const grass = WORLD_EVOLUTION_CONFIGS["grass-world"];
const water = WORLD_EVOLUTION_CONFIGS["water-world"];

assert.deepEqual(getLevelProgress(grass, 1, 0), { gained: 0, fraction: 0 });
assert.deepEqual(getLevelProgress(grass, 1, 2), { gained: 0, fraction: 0.5 });
assert.deepEqual(getLevelProgress(grass, 1, 4), { gained: 1, fraction: 0 });
assert.deepEqual(getLevelProgress(grass, 1, 13), { gained: 2, fraction: 0.5 });
assert.deepEqual(getLevelProgress(grass, 1, -1), { gained: 0, fraction: 0 });
assert.equal(shouldGuideNest(grass, 1, 4), true);
assert.equal(shouldGuideNest(grass, 1, 3), false);

for (const rules of Object.values(WORLD_EVOLUTION_CONFIGS)) {
  assert.equal(getNextProgressThreshold(rules, 0), CREATURE_CHOICE_EGGS, "the slime's bar fills at the choice");
  assert.equal(shouldGuideNest(rules, 0, CREATURE_CHOICE_EGGS - 1), false);
  assert.equal(shouldGuideNest(rules, 0, CREATURE_CHOICE_EGGS), true);
}

for (const [rules, evolutionTen] of [[grass, 188], [water, 194]]) {
  assert.equal(getNextProgressThreshold(rules, evolutionTen - 1), evolutionTen);
  assert.equal(getNextProgressThreshold(rules, evolutionTen), 230);
  assert.deepEqual(getLevelProgress(rules, evolutionTen - 1, 231 - evolutionTen), {
    gained: 2, fraction: 0,
  });
  assert.equal(shouldGuideNest(rules, evolutionTen, 229 - evolutionTen), false);
  assert.equal(shouldGuideNest(rules, evolutionTen, 230 - evolutionTen), true);
  assert.deepEqual(getLevelProgress(rules, evolutionTen, 230 - evolutionTen), {
    gained: 1, fraction: 0,
  });
  assert.equal(getNextProgressThreshold(rules, 230), null);
  assert.equal(shouldGuideNest(rules, 230, 20), false);
  assert.deepEqual(getLevelProgress(rules, 230, 20), { gained: 0, fraction: 0 });
}
assert.equal(getNextProgressThreshold({ ...grass, portalEggRequirement: null }, 188), null);

const priority = ["BUSH", "ENEMY", "NEST", "UPGRADE", "FUGITIVE", "GOLD_MINE", "EGG"];
const candidates = Object.fromEntries(priority.map((type, x) => [type, { x, y: 0 }]));
const grassGuide = WORLD_GUIDANCE_CONFIG["grass-world"];
const waterGuide = WORLD_GUIDANCE_CONFIG["water-world"];
for (const world of Object.keys(WORLD_EVOLUTION_CONFIGS)) {
  if (world !== "grass-world") assert.deepEqual(WORLD_GUIDANCE_CONFIG[world].guideTargets, ["NEST"]);
}
assert.equal(guide.chooseGuideTarget(candidates, waterGuide.guideTargets)?.type, "NEST");
assert.equal(guide.chooseGuideTarget({ ...candidates, NEST: null }, waterGuide.guideTargets), null);
for (const type of priority) {
  assert.deepEqual(guide.chooseGuideTarget(candidates, grassGuide.guideTargets), {
    type, position: candidates[type],
  });
  candidates[type] = null;
}
assert.equal(guide.chooseGuideTarget(candidates, grassGuide.guideTargets), null);

const multiCarry = 13;
for (const rules of [grass, water]) {
  const indicator = createLevelProgressAnimation(rules);
  assert.deepEqual(indicator.update(1, 2, 0), { visible: true, fill: 0.5, shine: 0, bonus: 0 });
  const filling = indicator.update(1, 4, 0.06);
  assert.ok(filling.fill > 0.5 && filling.fill < 1);
  assert.equal(filling.bonus, 0);
  const first = indicator.update(1, 4, 0.08);
  assert.equal(first.fill, 1);
  assert.equal(first.bonus, 1);
  assert.ok(first.shine > 0);
  assert.equal(indicator.update(1, 4, 0.3).fill, 0);

  indicator.update(1, 0, 0);
  assert.equal(indicator.update(1, multiCarry, 0.14).bonus, 1);
  const secondFill = indicator.update(1, multiCarry, 0.3);
  assert.ok(secondFill.fill > 0 && secondFill.fill < 1);
  assert.equal(secondFill.bonus, 0);
  const second = indicator.update(1, multiCarry, 0.12);
  assert.equal(second.bonus, 2);
  assert.ok(second.shine > 0);
  assert.equal(indicator.update(1, multiCarry, 0.4).fill, 0.5);

  indicator.update(1, 0, 0);
  assert.equal(indicator.update(1, multiCarry, 0.56).bonus, 2);
  assert.deepEqual(indicator.update(1, 2, 0.01), { visible: true, fill: 0.5, shine: 0, bonus: 0 });
  assert.deepEqual(indicator.update(3, 0, 0), { visible: false, fill: 0, shine: 0, bonus: 0 });
}

console.log("Guide targets, level progress and indicator sequence verified in both worlds.");

const step = 1 / 60;
const maxSlide = 6;
const playerX = 195;
const playerY = 422;
const ringHeight = 104;
const eggHalfHeight = 18;
const placement = createLevelProgressPlacement();
const empty = [];
const sample = (orbit, obstacles = empty) =>
  placement.update(playerX, playerY, 50, orbit, 390, 844, step, obstacles);
const still = { ...sample(ringHeight) };
assert.equal(still.x, playerX);
for (let frame = 0; frame < 300; frame += 1) {
  const position = sample(ringHeight);
  assert.deepEqual(position, still);
  for (let egg = 0; egg < 44; egg += 1) {
    const angle = frame * step * 3 + egg * Math.PI * 2 / 44;
    const eggTop = playerY + Math.sin(angle) * ringHeight - eggHalfHeight;
    assert.ok(position.y + 10 < eggTop, "bar stays above all 44 eggs");
  }
}

let previous = still;
let movingFrames = 0;
const arrow = [0, 0, 0, 0];
for (let frame = 0; frame < 300; frame += 1) {
  const angle = frame * step * 2.7;
  const x = playerX + Math.cos(angle) * 150;
  const y = playerY + Math.sin(angle) * 150;
  arrow[0] = x - 28;
  arrow[1] = y - 28;
  arrow[2] = x + 28;
  arrow[3] = y + 28;
  const next = sample(ringHeight, arrow);
  const jump = Math.hypot(next.x - previous.x, next.y - previous.y);
  assert.ok(jump <= maxSlide + 1e-9, `arrow caused a ${jump}px jump`);
  if (jump > 0) movingFrames += 1;
  previous = { ...next };
}
assert.ok(movingFrames > 0, "rotating arrow actually causes avoidance");

for (let frame = 0; frame < 60; frame += 1) sample(ringHeight);
assert.deepEqual(sample(ringHeight), still);
const smallerOrbit = ringHeight - 34;
const afterRemoval = sample(smallerOrbit);
assert.ok(afterRemoval.y > still.y && afterRemoval.y - still.y <= maxSlide);
for (let frame = 0; frame < 60; frame += 1) sample(smallerOrbit);
assert.ok(sample(smallerOrbit).y > still.y + maxSlide);

const sticky = createLevelProgressPlacement();
const blocked = [180, 0, 215, 844];
const nearCenter = [239, 0, 260, 844];
const dodge = (obstacles) =>
  sticky.update(playerX, playerY, 50, ringHeight, 390, 844, step, obstacles).x;
const left = dodge(blocked);
assert.ok(left < playerX);
for (let frame = 0; frame < 60; frame += 1) {
  assert.equal(dodge(nearCenter), left, "barely clear is not enough to return");
}
for (let frame = 0; frame < 6; frame += 1) {
  assert.equal(dodge(empty), left, "brief clearing does not release the detour");
}
for (let frame = 0; frame < 60; frame += 1) dodge(empty);
assert.equal(dodge(empty), playerX);

const narrow = createLevelProgressPlacement();
const bounds = [0, 0, 390, 844];
const fallback = narrow.update(2, 4, 50, ringHeight, 390, 844, step, bounds);
assert.ok(fallback.x - 36 >= 0 && fallback.x + 36 <= 390);
assert.ok(fallback.y - 21 >= 0 && fallback.y + 10 <= 844);
console.log("Placement: 44 rotating eggs stable (300 frames); avoidance and orbit changes slide at most 6 px/frame.");
