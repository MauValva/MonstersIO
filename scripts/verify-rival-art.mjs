import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import sharp from "sharp";
import { extname } from "node:path";
import { Container, DOMAdapter, Graphics, Sprite, Texture } from "pixi.js";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith(".ts") && specifier.startsWith(".") && !extname(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});
const { createPlayerCreature } = await import("../src/systems/player/player-creature.ts");
const { createPlayerCreaturePoses } = await import("../src/systems/player/player-creature-pose.ts");
const { createCreatureSelection } = await import("../src/game/creature-selection.ts");
const { createRivalView } = await import("../src/systems/enemies/rival-view.ts");
const { CREATURE_ANIMATION_EXTENSION, PLAYER_CREATURE_ASSETS, RIVAL_ART_ASSETS } = await import("../src/assets.ts");
const { DESERT_WORLD } = await import("../src/levels/desert/desert-level.ts");
const { ICE_WORLD } = await import("../src/levels/ice/ice-level.ts");
const { LAVA_WORLD } = await import("../src/levels/lava/lava-level.ts");
const { default: viteConfig, BUILD_ASSET_PATHS } = await import("../vite.config.ts");
const { decodeCreatureData } = await import("../src/systems/creatures/creature-data.ts");
const { createActorShadows } = await import("../src/world/actor-shadows.ts");
// Exercise shadow ownership without a renderer or a browser.
DOMAdapter.set({ ...DOMAdapter.get(), createCanvas: () => ({ getContext: () => null }) });

const grass = "grass-world";
const water = "water-world";
const desert = "desert-world";
const ice = "ice-world";
const lava = "lava-world";
const inactive = "unregistered-world";
const selection = createCreatureSelection(() => 0, {
  [grass]: { cards: ["abelha", "leao", "rinoceronte"], chosen: "abelha" },
  [water]: { cards: ["polvo", "axolote", "abelha"], chosen: "polvo" },
  [desert]: { cards: ["escorpiao", "aguia", "polvo"], chosen: "escorpiao" },
  [ice]: { cards: ["urso-gelo", "morcego", "escorpiao"], chosen: "urso-gelo" },
  [lava]: { cards: ["vulcao", "sapo-dragao", "urso-gelo"], chosen: "vulcao" },
});
const getPlayerCreature = selection.player;
const expected = [["hatchling", 2], ["adult", 5], ["boss", 8], ["king", 9]];
const world = new Container();

function makeRival(index) {
  const container = world.addChild(new Container());
  const art = new Sprite();
  const cloud = new Sprite();
  const crown = new Graphics();
  container.addChild(art, cloud, crown);
  container.scale.set(1.35);
  const requests = [];
  const cache = new Map();
  const view = createRivalView({ container, art, cloud, crown }, index, selection.rivals, {
    load(directory, evolution) {
      const key = `${directory}/evo${evolution}`;
      if (cache.has(key)) return cache.get(key);
      const result = Promise.withResolvers();
      requests.push({ directory, evolution, resolve: result.resolve });
      cache.set(key, result.promise);
      return result.promise;
    },
    forget(directory, evolution) {
      cache.delete(`${directory}/evo${evolution}`);
    },
  });
  return { view, art, cloud, crown, container, requests, cache };
}

async function complete(request, succeeds = true) {
  if (!succeeds) {
    request.resolve(undefined);
    return;
  }
  const name = request.directory.split("/").at(-1);
  const raw = readFileSync(
    new URL(`../public/assets/creatures/${name}/evo${request.evolution}.anim.json`, import.meta.url),
    "utf8",
  );
  const data = decodeCreatureData(JSON.parse(raw));
  const frames = new Map(data.parts.filter(({ type }) => type === "rigid").map(({ frame }) => [frame, Texture.WHITE]));
  request.resolve({ data, frames, atlas: Texture.WHITE });
}

function assertLegacy(rival) {
  assert.equal(rival.art.visible, true);
  assert.equal(rival.cloud.visible, true);
  assert.equal(rival.view.getShadow(0, 1), undefined);
  assert.equal(rival.container.children.length, 3);
}

const lion = makeRival(0);
lion.view.refresh(undefined, "hatchling");
assert.equal(lion.requests.length, 0);
for (let i = 0; i < expected.length; i += 1) {
  const [stage, evolution] = expected[i];
  lion.view.refresh(grass, stage);
  assertLegacy(lion);
  assert.deepEqual(lion.requests.map(({ evolution }) => evolution), expected.slice(0, i + 2).map(([, evo]) => evo));
  assert.equal(lion.requests[i].directory, "./assets/creatures/leao");
  await complete(lion.requests[i]);
  const posed = lion.view.getShadow(0, 9);
  assert.equal(posed.drop, evolution - 1);
  assert.equal(lion.art.visible, false);
  assert.equal(lion.cloud.visible, false);
  assert.equal(lion.crown.visible, stage === "king");
  assert.equal(posed.source.scale.x * lion.container.scale.x, stage === "king" ? 1.1 : 1);
}
lion.view.update(0.1, 24, 0);
assert.notEqual(lion.view.getShadow(0, 1).source.rotation, 0, "the view turns toward movement");
assert.equal(lion.crown.rotation, 0, "the crown stays upright");

const rhino = makeRival(1);
rhino.view.setLegacyCloudVisible(false);
rhino.view.refresh(inactive, "boss");
assert.equal(rhino.requests.length, 0);
assert.equal(rhino.cloud.visible, false);
for (const [stage] of expected.slice(0, -1)) rhino.view.refresh(grass, stage);
assert.deepEqual(rhino.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8].map((evolution) => ["./assets/creatures/rinoceronte", evolution]));
await complete(rhino.requests.at(-1));
const axolotl = makeRival(0);
const bee = makeRival(1);
for (const [stage] of expected) {
  axolotl.view.refresh(water, stage);
  bee.view.refresh(water, stage);
}
assert.deepEqual(axolotl.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8, 9].map((evolution) => ["./assets/creatures/axolote", evolution]));
assert.deepEqual(bee.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8].map((evolution) => ["./assets/creatures/abelha", evolution]));
const eagle = makeRival(0);
const octopus = makeRival(1);
for (const [stage] of expected) {
  eagle.view.refresh(desert, stage);
  octopus.view.refresh(desert, stage);
}
assert.deepEqual(eagle.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8, 9].map((evolution) => ["./assets/creatures/aguia", evolution]));
assert.deepEqual(octopus.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8].map((evolution) => ["./assets/creatures/polvo", evolution]));
const bat = makeRival(0);
const scorpion = makeRival(1);
for (const [stage] of expected) {
  bat.view.refresh(ice, stage);
  scorpion.view.refresh(ice, stage);
}
assert.deepEqual(bat.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8, 9].map((evolution) => ["./assets/creatures/morcego", evolution]));
assert.deepEqual(scorpion.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8].map((evolution) => ["./assets/creatures/escorpiao", evolution]));
const dragon = makeRival(0);
const bear = makeRival(1);
for (const [stage] of expected) {
  dragon.view.refresh(lava, stage);
  bear.view.refresh(lava, stage);
}
assert.deepEqual(dragon.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8, 9].map((evolution) => ["./assets/creatures/sapo-dragao", evolution]));
assert.deepEqual(bear.requests.map(({ directory, evolution }) => [directory, evolution]),
  [2, 5, 8].map((evolution) => ["./assets/creatures/urso-gelo", evolution]));
const requestedFiles = [...lion.requests, ...rhino.requests, ...axolotl.requests, ...bee.requests, ...eagle.requests, ...octopus.requests, ...bat.requests, ...scorpion.requests, ...dragon.requests, ...bear.requests].flatMap(({ directory, evolution }) =>
  [CREATURE_ANIMATION_EXTENSION, ".json", ".webp"].map((ext) => `${directory}/evo${evolution}${ext}`));
const fallbackById = new Map(DESERT_WORLD.manifest.assets.map(({ id, path }) => [id, path]));
const rivalFallbacks = DESERT_WORLD.rivalVisuals.enemyFrames.map((id) => fallbackById.get(id));
assert.deepEqual(rivalFallbacks, [
  "./assets/creatures/aguia/evo2-idle.webp",
  "./assets/creatures/polvo/evo1-idle.webp",
]);
assert.equal(fallbackById.get(DESERT_WORLD.playerFallback), "./assets/creatures/escorpiao/evo1-idle.webp");
assert.equal(DESERT_WORLD.rivalVisuals.hideCloud, true);
assert.equal(DESERT_WORLD.rivalVisuals.cloudTextures, undefined);
const eagleStill = readFileSync(new URL("../public/" + rivalFallbacks[0], import.meta.url));
assert.ok(eagleStill.includes(Buffer.from("VP8L")), "eagle fallback uses lossless WebP");
assert.equal((await sharp(eagleStill).metadata()).hasAlpha, true);
const iceById = new Map(ICE_WORLD.manifest.assets.map(({ id, path }) => [id, path]));
const iceFallbacks = ICE_WORLD.rivalVisuals.enemyFrames.map((id) => iceById.get(id));
assert.deepEqual(iceFallbacks, [
  "./assets/creatures/morcego/evo2-idle.webp",
  "./assets/creatures/escorpiao/evo1-idle.webp",
]);
assert.equal(iceById.get(ICE_WORLD.playerFallback), "./assets/creatures/urso-gelo/evo1-idle.webp");
assert.equal(ICE_WORLD.rivalVisuals.hideCloud, true);
assert.equal(ICE_WORLD.rivalVisuals.cloudTextures, undefined);
const batStill = readFileSync(new URL("../public/" + iceFallbacks[0], import.meta.url));
assert.ok(batStill.includes(Buffer.from("VP8L")), "bat fallback uses lossless WebP");
assert.equal((await sharp(batStill).metadata()).hasAlpha, true);
const lavaById = new Map(LAVA_WORLD.manifest.assets.map(({ id, path }) => [id, path]));
const lavaFallbacks = LAVA_WORLD.rivalVisuals.enemyFrames.map((id) => lavaById.get(id));
assert.equal(LAVA_WORLD.rivalVisuals.hideCloud, true);
assert.equal(LAVA_WORLD.rivalVisuals.cloudTextures, undefined);
assert.deepEqual(lavaFallbacks, [
  "./assets/creatures/sapo-dragao/evo2-idle.webp",
  "./assets/creatures/urso-gelo/evo1-idle.webp",
]);
assert.equal(lavaById.get(LAVA_WORLD.playerFallback), "./assets/creatures/vulcao/evo1-idle.webp");
const dragonStill = readFileSync(new URL("../public/" + lavaFallbacks[0], import.meta.url));
assert.ok(dragonStill.includes(Buffer.from("VP8L")), "dragon fallback uses lossless WebP");
assert.equal((await sharp(dragonStill).metadata()).hasAlpha, true);
assert.deepEqual([...RIVAL_ART_ASSETS].sort(),
  [...requestedFiles, ...rivalFallbacks, ...iceFallbacks, ...lavaFallbacks].filter((file) => !PLAYER_CREATURE_ASSETS.includes(file)).sort());
for (const file of requestedFiles) {
  const source = file.endsWith(CREATURE_ANIMATION_EXTENSION)
    ? file.slice(0, -CREATURE_ANIMATION_EXTENSION.length) + ".anim.json"
    : file;
  assert.ok(statSync(new URL(`../public/${source}`, import.meta.url)).size > 0, source);
}
const published = new Set();
viteConfig.plugins.find(({ name }) => name === "game-assets-only").generateBundle.call({
  emitFile({ fileName }) {
    assert.ok(!published.has(fileName), `duplicate publication: ${fileName}`);
    published.add(fileName);
  },
});
for (const file of [...requestedFiles, ...PLAYER_CREATURE_ASSETS]) assert.ok(published.has(file.slice(2)), file);
assert.equal(published.size, BUILD_ASSET_PATHS.length);
assert.ok([...published].every((path) => !path.endsWith(".anim.json")));
assert.ok(published.has("assets/creatures/polvo/evo1-idle.webp"));
assert.ok(published.has("assets/creatures/escorpiao/evo1-idle.webp"));
assert.ok(published.has("assets/creatures/urso-gelo/evo1-idle.webp"));
assert.ok(published.has("assets/creatures/morcego/evo2-idle.webp"));
assert.ok(published.has("assets/creatures/aguia/evo2-idle.webp"));
assert.ok([...published].every((path) => !path.includes("WaterWorld_Evolution_")));
const shadows = createActorShadows(world);
const lionShadow = lion.view.getShadow(0, 9);
const rhinoShadow = rhino.view.getShadow(0, 9);
shadows.update([], [lionShadow, rhinoShadow]);
assert.ok(lionShadow.shadow.parent);
assert.equal(rhinoShadow.shadow.parent, lionShadow.shadow.parent);
rhino.view.refresh(inactive, "boss");
assert.equal(rhinoShadow.shadow.parent, null, "leaving the world detaches the posed shadow");
assert.equal(rhinoShadow.source.parent, null);
assert.equal(rhino.art.visible, true);
assert.equal(rhino.cloud.visible, false);
shadows.update([]);
assert.equal(lionShadow.shadow.parent, null, "omitting a caster detaches without destroying it");

const delayed = makeRival(0);
delayed.view.refresh(grass, "hatchling");
delayed.view.refresh(grass, "adult");
await complete(delayed.requests[0]);
assertLegacy(delayed);
await complete(delayed.requests[1], false);
assertLegacy(delayed);
delayed.view.refresh(grass, "adult");
assert.equal(delayed.requests.length, 3, "a failed stage does not retry each frame");
delayed.view.refresh(grass, "boss");
delayed.view.refresh(inactive, "boss");
await complete(delayed.requests[2]);
assertLegacy(delayed);
delayed.view.refresh(grass, "boss");
delayed.view.reset();
delayed.view.refresh(grass, "boss");
await complete(delayed.requests[4]);
assertLegacy(delayed);
await complete(delayed.requests[6]);
assert.ok(delayed.view.getShadow(0, 1), "only the request from the new run can mount");

const crossing = makeRival(0);
crossing.view.refresh(grass, "adult");
await complete(crossing.requests[0]);
const oldShadow = crossing.view.getShadow(0, 9);
shadows.update([], [oldShadow]);
crossing.view.setLegacyCloudVisible(false);
assert.equal(crossing.cloud.visible, false, "updating fallback visuals does not reveal the legacy cloud");
crossing.view.refresh(water, "adult");
assert.equal(oldShadow.shadow.parent, null);
assert.equal(crossing.art.visible, true);
assert.equal(crossing.cloud.visible, false, "fallback uses the current world's cloud setting");
assert.deepEqual([...crossing.cache.keys()], ["./assets/creatures/axolote/evo5", "./assets/creatures/axolote/evo8"]);
await complete(crossing.requests[2]);
assert.ok(crossing.view.getShadow(0, 9), "the same stage mounts the new world's art");

const pendingCrossing = makeRival(0);
pendingCrossing.view.refresh(grass, "adult");
pendingCrossing.view.refresh(water, "adult");
await complete(pendingCrossing.requests[0]);
assertLegacy(pendingCrossing);
await complete(pendingCrossing.requests[2], false);
assertLegacy(pendingCrossing);
console.log("Rival art: grass, water and desert casts, fallback, cache, stale responses, publication, crown and shadows passed");


assert.equal(getPlayerCreature(grass), "abelha");
assert.equal(getPlayerCreature(water), "polvo");
assert.equal(getPlayerCreature(desert), "escorpiao");
assert.equal(getPlayerCreature(ice), "urso-gelo");
assert.equal(getPlayerCreature(lava), "vulcao");

const playerContainer = new Container();
const playerRequests = [];
const playerCache = new Map();
let playerWorld = grass;
const player = createPlayerCreature(playerContainer, () => playerWorld, getPlayerCreature, () => 0, () => {}, {
  load(directory, evolution) {
    const key = `${directory}/evo${evolution}`;
    if (!playerCache.has(key)) {
      const pending = Promise.withResolvers();
      playerCache.set(key, pending.promise);
      playerRequests.push({ directory, evolution, resolve: pending.resolve });
    }
    return playerCache.get(key);
  },
  forget(directory, evolution) {
    playerCache.delete(`${directory}/evo${evolution}`);
  },
});
const poses = createPlayerCreaturePoses({
  render() {},
  extract: { pixels: () => ({ pixels: [0, 0, 0, 255], width: 1, height: 1 }) },
}, player.getResources, () => {});

player.refresh();
poses.retain(getPlayerCreature(grass), 1);
const waitingForBee = player.whenReady();
assert.deepEqual(playerRequests.map(({ directory }) => directory.split("/").at(-1)), ["abelha", "abelha"]);
player.preload(water);
assert.equal(playerRequests.length, 3, "the portal only preloads water evolution 1");
playerWorld = water;
player.refresh();
poses.retain(getPlayerCreature(water), 1);
assert.deepEqual([...playerCache.keys()], ["./assets/creatures/polvo/evo1", "./assets/creatures/polvo/evo2"]);
assert.equal(playerRequests.length, 4, "entering water reuses the preloaded evolution");
await complete(playerRequests[0]);
await waitingForBee;
assert.equal(playerContainer.children.length, 0, "a late bee cannot mount at the same stage in water");
assert.equal(poses.get("abelha", 1), undefined, "a late bee cannot restore its idle pose");
await complete(playerRequests[2]);
await player.whenReady();
assert.equal(playerContainer.children.length, 1);
assert.ok(player.getShadow(1));
assert.ok(poses.get("polvo", 1));
player.preload(lava);
assert.deepEqual(playerRequests.slice(4).map(({ directory, evolution }) => [directory, evolution]),
  [["./assets/creatures/vulcao", 1]]);
console.log("Player art: world selection, portal preload, stale view and pose, and publication passed");
