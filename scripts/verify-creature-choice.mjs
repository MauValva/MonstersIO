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

const { CAMPAIGN_WORLDS, WORLD_CREATURES, WORLD_ENEMY_CANDIDATES } = await import("../src/config/world-creatures.ts");
const { WORLD_EVOLUTION_CONFIGS } = await import("../src/config/world-evolution-config.ts");
const { getCreatureCards, getInheritanceCandidates, shouldOpenCreatureChoice } =
  await import("../src/game/creature-choice.ts");
const { normalizeWorldSave, saveGameState, loadGameSave } = await import("../src/game/save-game.ts");
const { createCreatureSelection } = await import("../src/game/creature-selection.ts");
const { createProgressionSystem } = await import("../src/systems/progression/progression-system.ts");
const { getRivalCast } = await import("../src/systems/creatures/rival-cast.ts");

const [grass, water, desert, ice, lava] = CAMPAIGN_WORLDS;
const noDraw = () => assert.fail("unexpected draw");
const last = () => 0.99;
const grassCards = getCreatureCards(grass, undefined, noDraw);
assert.deepEqual(grassCards, ["abelha", "leao", "rinoceronte"]);
const seaCards = ["polvo", "axolote", "leao"];
assert.deepEqual(getInheritanceCandidates(water, grassCards, "abelha"), ["leao", "rinoceronte"]);
assert.deepEqual(getInheritanceCandidates(desert, seaCards, "polvo"), ["axolote", "leao"]);
assert.deepEqual(getInheritanceCandidates(desert, seaCards, "leao"), ["polvo", "axolote"]);
assert.deepEqual(getInheritanceCandidates(desert, ["polvo", "axolote", "rinoceronte"], "polvo"), ["axolote"]);
assert.deepEqual(getInheritanceCandidates(lava, ["urso-gelo", "morcego", "escorpiao"], "morcego"), ["urso-gelo"]);
assert.deepEqual(getCreatureCards(desert, { cards: seaCards, chosen: "polvo" }, last), ["escorpiao", "aguia", "leao"]);
assert.deepEqual(getCreatureCards(desert, undefined, noDraw), ["escorpiao", "aguia", "axolote"]);

// Every reachable set of cards leaves an inherited card, distinct from the world's own creatures and enemies.
let reachable = [grassCards];
for (const world of [water, desert, ice, lava]) {
  const following = new Map();
  for (const previousCards of reachable) {
    for (const chosen of previousCards) {
      for (const random of [() => 0, last]) {
        const cards = getCreatureCards(world, { cards: previousCards, chosen }, random);
        assert.equal(new Set(cards).size, 3);
        assert.ok(cards[2] !== chosen && previousCards.includes(cards[2]));
        assert.ok(!WORLD_ENEMY_CANDIDATES[world].includes(cards[2]));
        following.set(cards.join(), cards);
      }
    }
  }
  reachable = [...following.values()];
}

for (const [index, world] of CAMPAIGN_WORLDS.entries()) {
  const previous = CAMPAIGN_WORLDS[index - 1];
  const cards = getCreatureCards(world, undefined, last);
  const locals = WORLD_CREATURES[world];
  assert.deepEqual(cards, previous ? [...locals, WORLD_CREATURES[previous].at(-1)] : locals);
  assert.equal(new Set(cards).size, 3);
  for (const chosen of cards) {
    const rivals = getRivalCast(world, chosen, cards);
    assert.deepEqual(rivals, cards.filter((card) => card !== chosen));
    assert.ok(locals.includes(rivals[0]));
  }
  const config = WORLD_EVOLUTION_CONFIGS[world];
  assert.deepEqual({
    thresholds: config.stages.map((stage) => stage.threshold),
    portalEggRequirement: config.portalEggRequirement,
  }, {
    thresholds: previous ? [5, 10, 18, 28, 46, 68, 94, 124, 158, 194] : [5, 10, 18, 30, 48, 69, 94, 122, 153, 188],
    portalEggRequirement: 230,
  });
}

assert.equal(shouldOpenCreatureChoice(4), false);
assert.equal(shouldOpenCreatureChoice(5), true);
assert.equal(shouldOpenCreatureChoice(12), true);
assert.equal(shouldOpenCreatureChoice(18, "leao"), false);

const old = normalizeWorldSave({ player: {}, upgrades: {}, delivered: 3, globalDelivered: 233 });
const legacy = createCreatureSelection(noDraw);
assert.deepEqual(legacy.restore(grass, old), old);
assert.equal(legacy.player(grass), undefined);
assert.deepEqual(legacy.rivals(grass), []);
assert.equal(legacy.choose(grass, "polvo"), false);
const grassSave = legacy.restore(grass, { ...old, stageIndex: 1, delivered: 4 });
assert.equal(legacy.player(grass), "abelha");
assert.equal(grassSave.delivered, 10);
assert.equal(grassSave.globalDelivered, old.globalDelivered + 6);

for (const [random, inherited] of [[() => 0, "leao"], [last, "rinoceronte"]]) {
  const sea = createCreatureSelection(random);
  const input = { ...old, stageIndex: 2, delivered: 14 };
  assert.deepEqual(sea.restore(water, input), { ...input, delivered: 18, globalDelivered: 237 });
  assert.deepEqual(sea.ensureCards(water), ["polvo", "axolote", inherited]);
  assert.equal(sea.player(water), "polvo");
  assert.deepEqual(sea.rivals(water), ["axolote", inherited]);
}
for (const [stageIndex, delivered, expected] of [[1, 4, 10], [2, 19, 19], [9, 190, 194]]) {
  const input = { ...old, stageIndex, delivered };
  const sea = createCreatureSelection(last);
  const result = sea.restore(water, input);
  assert.deepEqual(result, { ...input, delivered: expected, globalDelivered: input.globalDelivered + expected - delivered });
  assert.deepEqual(sea.restore(water, result), result);
}

let raw;
globalThis.localStorage = { setItem: (_, value) => { raw = value; }, getItem: () => raw };
let draws = 0;
const selection = createCreatureSelection(() => { draws++; return last(); });
selection.ensureCards(grass);
assert.equal(selection.choose(grass, "leao"), true);
assert.equal(selection.choose(grass, "abelha"), false);
assert.deepEqual(selection.rivals(grass), ["abelha", "rinoceronte"]);
const cards = selection.ensureCards(water);
assert.deepEqual(cards, ["polvo", "axolote", "rinoceronte"]);
assert.deepEqual(selection.ensureCards(water), cards);
assert.equal(draws, 1);
const save = {
  version: 1, activeWorld: grass, completedWorlds: [], milestones: [],
  worlds: { [grass]: grassSave }, selections: selection.snapshot(),
};
saveGameState(save);
const loaded = loadGameSave();
assert.deepEqual(loaded, save);
const inherited = createCreatureSelection(() => 0, { [grass]: loaded.selections[grass] });
inherited.restore(water, old);
assert.deepEqual(inherited.ensureCards(water), ["polvo", "axolote", "abelha"]);
const next = createCreatureSelection(noDraw, loaded.selections);
assert.deepEqual(next.ensureCards(water), cards);
assert.deepEqual(next.rivals(water), []);
assert.equal(next.choose(water, "rinoceronte"), true);
assert.deepEqual(next.rivals(water), ["polvo", "axolote"]);
assert.equal(next.player(grass), "leao");
saveGameState({ ...save, activeWorld: water, worlds: { [water]: old }, selections: next.snapshot() });
assert.deepEqual(loadGameSave().selections, next.snapshot());

for (const invalid of [["polvo", "polvo", "leao"], ["polvo", "axolote", "unknown"], ["leao"]]) {
  saveGameState({ ...save, selections: { [water]: { cards: invalid, chosen: "leao" } } });
  assert.deepEqual(loadGameSave().selections, {});
}
saveGameState({ ...save, selections: { [water]: { cards, chosen: "abelha" } } });
assert.deepEqual(loadGameSave().selections, { [water]: { cards } });

for (const amount of [4, 5, 12]) {
  for (const restored of [false, true]) {
    const state = createCreatureSelection(noDraw);
    state.ensureCards(grass);
    const progression = createProgressionSystem(WORLD_EVOLUTION_CONFIGS[grass], { delivered: restored ? amount : 0 });
    const delivery = progression.recordDelivery(restored ? 0 : amount);
    if (restored) state.restore(grass, { ...old, delivered: amount });
    assert.equal(state.player(grass), undefined);
    assert.equal(shouldOpenCreatureChoice(delivery.delivered, state.player(grass)), amount >= 5);
    if (amount >= 5) assert.equal(state.choose(grass, "leao"), true);
    assert.equal(shouldOpenCreatureChoice(delivery.delivered, state.player(grass)), false);
    assert.equal(delivery.shouldEvolve, amount === 12);
    if (delivery.shouldEvolve) progression.completeEvolution(delivery.unlockedIndex);
    assert.equal(progression.stageIndex, amount === 12 ? 1 : 0);
    assert.equal(progression.delivered, amount);
  }
}
for (const world of CAMPAIGN_WORLDS) {
  for (const [eggs, form] of [[5, 1], [9, 1], [10, 2], [12, 2], [18, 3], [40, 4]]) {
    const progression = createProgressionSystem(WORLD_EVOLUTION_CONFIGS[world]);
    assert.equal(progression.recordDelivery(eggs).unlockedIndex + 1, form);
  }
}
const { BUILD_ASSET_PATHS } = await import("../vite.config.ts");
for (const extension of [".anim.bin", ".json", ".webp"]) {
  assert.ok(BUILD_ASSET_PATHS.includes(`./assets/creatures/slime/evo1${extension}`));
}
console.log("Creature choice checks passed (5 worlds, migration, storage and deliveries)");
