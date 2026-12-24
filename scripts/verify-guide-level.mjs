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
const { WORLD_EVOLUTION_CONFIGS } = loadTypeScriptModule("src/config/world-evolution-config.ts", {
  "./game-config": gameConfig,
});
const { getLevelProgress, getNextProgressThreshold, shouldGuideNest } =
  loadTypeScriptModule("src/systems/progression/level-progress.ts");
const grass = WORLD_EVOLUTION_CONFIGS["grass-world"];
const water = WORLD_EVOLUTION_CONFIGS["water-world"];

assert.deepEqual(getLevelProgress(grass, 2, 0), { gained: 0, fraction: 0 });
assert.deepEqual(getLevelProgress(grass, 2, 1), { gained: 0, fraction: 0.5 });
assert.deepEqual(getLevelProgress(grass, 2, 2), { gained: 1, fraction: 0 });
assert.deepEqual(getLevelProgress(grass, 2, 21), { gained: 2, fraction: 0.5 });
assert.deepEqual(getLevelProgress(grass, 2, -1), { gained: 0, fraction: 0 });
assert.equal(shouldGuideNest(grass, 2, 2), true);
assert.equal(shouldGuideNest(grass, 2, 1), false);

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
assert.equal(grassGuide.upgradeTutorial, true);
assert.equal(waterGuide.upgradeTutorial, false);
assert.equal(guide.chooseGuideTarget(candidates, waterGuide.guideTargets)?.type, "NEST");
assert.equal(guide.chooseGuideTarget({ ...candidates, NEST: null }, waterGuide.guideTargets), null);
for (const type of priority) {
  assert.deepEqual(guide.chooseGuideTarget(candidates, grassGuide.guideTargets), {
    type, position: candidates[type],
  });
  candidates[type] = null;
}
assert.equal(guide.chooseGuideTarget(candidates, grassGuide.guideTargets), null);

console.log("Guide targets and level progress verified in both worlds.");
