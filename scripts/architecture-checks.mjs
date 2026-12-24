import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import ts from "typescript";

function loadTypeScriptModule(relativePath) {
  const source = readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      strict: true,
    },
    fileName: relativePath,
  }).outputText;
  const module = { exports: {} };
  new Function("exports", "module", output)(module.exports, module);
  return module.exports;
}

const { CampaignManager } = loadTypeScriptModule("src/campaign/campaign-manager.ts");
const progression = loadTypeScriptModule("src/systems/progression/progression-system.ts");
const runtime = loadTypeScriptModule("src/levels/scene-runtime.ts");
const manager = loadTypeScriptModule("src/levels/level-manager.ts");
const guide = loadTypeScriptModule("src/systems/guidance/guide-target.ts");
const milestones = loadTypeScriptModule("src/game/milestones.ts");

function assert(condition, message) {
  if (!condition) throw new Error(`Architecture check failed: ${message}`);
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(context.parentURL?.endsWith(".ts") && specifier.startsWith(".") && !extname(specifier)
      ? specifier + ".ts" : specifier, context);
  },
});
const { CAMPAIGN_CONFIG, WORLD_LEVELS } = await import("../src/config/campaign-config.ts");
const { REGISTERED_WORLD_IDS: worldIds } = await import("../src/levels/level-types.ts");
const { getWorldEvolutionConfig } = await import("../src/config/world-evolution-config.ts");
hooks.deregister();
const campaignSession = { campaign: { activeWorld: null, completedWorlds: new Set() } };
const registeredCampaign = new CampaignManager(campaignSession, CAMPAIGN_CONFIG, worldIds);
for (const [current, next] of [
  ["grass-world", "water-world"],
  ["water-world", "desert-world"],
  ["desert-world", "ice-world"],
  ["ice-world", "lava-world"],
  ["lava-world", "grass-world"],
]) {
  campaignSession.campaign.activeWorld = current;
  assert(WORLD_LEVELS[current].data.manifest.sceneId === current, "each campaign world loads its own manifest");
  assert(registeredCampaign.getNextWorldId() === next, current + " leads to " + next);
  registeredCampaign.completeCurrentWorld();
  assert(registeredCampaign.isCampaignCompleted() === (current === "lava-world"),
    "the campaign only completes after the lava world");
}
const { data: waterData } = WORLD_LEVELS["water-world"];
const { data: desert } = WORLD_LEVELS["desert-world"];
assert(waterData.portal.nestPreviewWidth > 0 && waterData.sign !== null, "water previews the portal and unlocks the sign");
const { data: ice } = WORLD_LEVELS["ice-world"];
assert(desert.portal.nestPreviewWidth === waterData.portal.nestPreviewWidth && desert.sign !== null && !desert.tutorial.enabled,
  "desert previews the portal and unlocks the sign");
const { data: lava } = WORLD_LEVELS["lava-world"];
assert(ice.portal.nestPreviewWidth === waterData.portal.nestPreviewWidth && ice.sign !== null && !ice.tutorial.enabled,
  "ice previews the portal and unlocks the sign");
assert(lava.portal.nestPreviewWidth === undefined && lava.sign === null && !lava.tutorial.enabled,
  "lava has no sign or portal preview and follows the last-world tutorial rules");
const waterEvolution = getWorldEvolutionConfig("water-world");
const desertEvolution = getWorldEvolutionConfig("desert-world");
assert(desertEvolution.portalEggRequirement === 230 && desertEvolution.stages.length === 10,
  "desert has ten forms and its portal requires 230 delivered eggs");
assert(desertEvolution.stages.every(({ name, threshold, scale }, index) => {
  const waterStage = waterEvolution.stages[index];
  return name !== waterStage.name && threshold === waterStage.threshold && scale === waterStage.scale;
}), "desert uses water thresholds and scales with its own stage names");
const iceEvolution = getWorldEvolutionConfig("ice-world");
assert(iceEvolution.portalEggRequirement === 230 && iceEvolution.stages.length === 10,
  "ice has ten forms and its portal requires 230 delivered eggs");
assert(iceEvolution.stages.every(({ name, threshold, scale }, index) => {
  const waterStage = waterEvolution.stages[index];
  return name !== waterStage.name && threshold === waterStage.threshold && scale === waterStage.scale;
}), "ice uses water thresholds and scales with its own stage names");
const lavaEvolution = getWorldEvolutionConfig("lava-world");
assert(lavaEvolution.portalEggRequirement === 230 && lavaEvolution.stages.length === 10,
  "lava has ten forms and its portal requires 230 delivered eggs");
assert(lavaEvolution.stages.every(({ name, threshold, scale }, index) => {
  const waterStage = waterEvolution.stages[index];
  return name !== waterStage.name && threshold === waterStage.threshold && scale === waterStage.scale;
}), "lava uses water thresholds and scales with its own stage names");
const session = {
  campaign: { activeWorld: null, completedWorlds: new Set(), data: {} },
  coins: 0,
  upgrades: { speed: 0, pickupRadius: 0 },
};
const campaign = new CampaignManager(session, { worldOrder: ["water-world", "grass-world"] }, worldIds);
assert(campaign.getInitialWorldId() === "water-world", "reversed campaign resolves Water first");
assert(campaign.getNextWorldId() === "grass-world", "reversed campaign resolves Grass next");
const singleWorldCampaign = new CampaignManager(
  { campaign: { activeWorld: null, completedWorlds: new Set(), data: {} }, coins: 0, upgrades: {} },
  { worldOrder: ["water-world"] },
  worldIds,
);
assert(singleWorldCampaign.getNextWorldId() === "water-world", "single-world campaign wraps to its first scene");

const progressionSystem = progression.createProgressionSystem({
  worldId: "grass-world",
  stages: [
    { name: "one", threshold: 0, color: 0, scale: 1 },
    { name: "two", threshold: 2, color: 0, scale: 1 },
  ],
  portalEggRequirement: 4,
  portalScale: 1,
});
const firstDelivery = progressionSystem.recordDelivery(2);
assert(firstDelivery.shouldEvolve, "local progression unlocks the next stage");
progressionSystem.completeEvolution(firstDelivery.unlockedIndex);
const portalDelivery = progressionSystem.recordDelivery(1);
assert(!portalDelivery.portalReady, "last evolution does not complete the portal");
assert(progressionSystem.state === "PORTAL_ACTIVE", "portal becomes active after the last local evolution");
const finalDelivery = progressionSystem.recordDelivery(1);
assert(finalDelivery.portalReady, "portal requires the configured additional delivery");
assert(progressionSystem.completePortal(), "portal completes exactly once");
assert(progressionSystem.beginTransition(), "portal completion starts transition");

progressionSystem.prepareForNewWorld({
  worldId: "water-world",
  stages: [{ name: "one", threshold: 0, color: 0, scale: 1 }],
  portalEggRequirement: null,
  portalScale: 1,
});
assert(progressionSystem.delivered === 0, "new world resets local delivered progress");
assert(progressionSystem.stageIndex === 0, "new world starts at local evolution one");
assert(progressionSystem.state === "TRANSITIONING", "portal transition remains active while next world is prepared");
assert(progressionSystem.globalDelivered === 4, "new world reset preserves campaign delivery history");
progressionSystem.enterActiveWorld();
assert(progressionSystem.state === "EVOLVING", "prepared world enters active local progression once transition ends");

const mainSource = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
assert(!mainSource.includes("getGlobalEvolutionLevel"), "HUD no longer uses global evolution numbering");

const waterProgression = progression.createProgressionSystem({
  worldId: "water-world",
  stages: [{ name: "one", threshold: 0, color: 0, scale: 1 }],
  portalEggRequirement: 230,
  portalScale: 1,
});
const waterDelivery = waterProgression.recordDelivery(100);
waterProgression.completeEvolution(waterDelivery.unlockedIndex);
assert(!waterDelivery.portalReady, "Water portal requires the configured 230 delivered eggs");
assert(!waterProgression.completePortal(), "Water portal cannot complete before its requirement");

const context = { session, layers: {}, services: {}, events: {}, resources: {} };
const sceneRuntime = runtime.createSceneRuntime({
  sceneId: "water-world",
  context,
  design: { worldId: "water-world" },
  evolution: { worldId: "water-world" },
});
assert(sceneRuntime.state === "CREATED", "runtime starts in CREATED");
sceneRuntime.initialize();
sceneRuntime.enter();
assert(sceneRuntime.state === "ACTIVE", "runtime enters ACTIVE");
sceneRuntime.pause();
assert(sceneRuntime.state === "PAUSED", "runtime pauses");
sceneRuntime.resume();
sceneRuntime.exit();
assert(sceneRuntime.state === "EXITED", "runtime exits");
sceneRuntime.enter();
assert(sceneRuntime.state === "ACTIVE", "runtime can be re-entered");
sceneRuntime.dispose();
assert(sceneRuntime.state === "DISPOSED", "runtime disposes");

const calls = [];
const fakeLevel = (id) => ({
  id,
  root: {},
  design: { worldId: id },
  assetManifest: { sceneId: id, assets: [] },
  enter: () => calls.push(`${id}:enter`),
  exit: () => calls.push(`${id}:exit`),
  update: () => calls.push(`${id}:update`),
  destroy: () => {},
  context,
});
const grass = fakeLevel("grass-world");
const water = fakeLevel("water-world");
const levelManager = manager.createLevelManager([grass, water], "water-world");
assert(levelManager.activeId === "water-world", "LevelManager activates the configured initial world");
levelManager.activate("grass-world");
assert(levelManager.activeId === "grass-world", "LevelManager activates only one current world");
levelManager.pause();
levelManager.resume();
levelManager.update(1 / 60);
assert(calls.includes("grass-world:update"), "active level receives updates after resume");

const guideOrder = ["BUSH", "ENEMY", "NEST", "UPGRADE", "FUGITIVE", "GOLD_MINE", "EGG"];
const guideCandidates = Object.fromEntries(guideOrder.map((type, x) => [type, { x, y: 0 }]));
for (const [x, type] of guideOrder.entries()) {
  const target = guide.chooseGuideTarget(guideCandidates);
  assert(target.type === type && target.position.x === x, `guide points at ${type} once nothing more urgent is left`);
  guideCandidates[type] = null;
}
assert(guide.chooseGuideTarget(guideCandidates) === null, "guide stays off without any target");

const measured = [];
const recordMeasure = (...event) => measured.push(event.join(" "));
const tracker = milestones.createMilestoneTracker([], recordMeasure);
tracker.reach("tutorial:first-egg");
tracker.reach("tutorial:first-egg");
tracker.reach("evolution:grass-world-2");
assert(
  measured.join() === "tutorial first-egg complete,evolution grass-world-2 complete",
  "each milestone is measured once",
);
milestones.createMilestoneTracker(tracker.reached, recordMeasure).reach("tutorial:first-egg");
assert(measured.length === 2, "a reload does not measure a reached milestone again");
const oldSave = {
  delivered: 20, stageIndex: 2, carried: 0, playerCollected: 20,
  upgrades: { speed: 280, pickupRadius: 92 },
};
const inferred = milestones.inferMilestones("grass-world", oldSave, []);
assert(inferred.includes("evolution:grass-world-3"), "an old save counts its evolutions as reached");
assert(!inferred.includes("evolution:grass-world-4"), "an old save leaves later evolutions open");
assert(!inferred.includes("tutorial:first-purchase"), "an old save without upgrades leaves the purchase open");

console.log("Architecture checks passed");
