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
    return nextResolve(context.parentURL?.includes("/src/") && /^(\.\.\/)+[\w/-]+$|^\.\/[\w/-]+$/.test(specifier) ? `${specifier}.ts` : specifier, context);
  },
});

const { CAMPAIGN_WORLDS, WORLD_CREATURES } = await import("../src/config/world-creatures.ts");
const { CREATURE_CHOICE_PROGRESS } = await import("../src/config/world-evolution-config.ts");
const { getCreatureCards, getInheritanceCandidates, migrateWorldSave, shouldOpenCreatureChoice } =
  await import("../src/game/creature-choice.ts");
const { normalizeWorldSave, saveGameState, loadGameSave } = await import("../src/game/save-game.ts");
const { getRivalCast } = await import("../src/systems/creatures/rival-cast.ts");

const [grass, water, desert] = CAMPAIGN_WORLDS;
const noDraw = () => assert.fail("unexpected draw");
const last = () => 0.99;
const grassCards = getCreatureCards(grass, undefined, noDraw);
assert.deepEqual(grassCards, ["abelha", "leao", "rinoceronte"]);
assert.deepEqual(getInheritanceCandidates(grass, "abelha"), ["leao", "rinoceronte"]);
assert.deepEqual(getInheritanceCandidates(water, "polvo"), ["axolote"]);
assert.deepEqual(getInheritanceCandidates(water, "leao"), ["polvo", "axolote"]);
assert.deepEqual(getCreatureCards(desert, "polvo", noDraw), ["escorpiao", "aguia", "axolote"]);
assert.deepEqual(getCreatureCards(desert, "leao", () => 0), ["escorpiao", "aguia", "polvo"]);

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
  assert.deepEqual(CREATURE_CHOICE_PROGRESS[world], {
    thresholds: previous ? [5, 10, 18, 28, 46, 68, 94, 124, 158, 194] : [5, 10, 18, 30, 48, 69, 94, 122, 153, 188],
    portalEggRequirement: 230,
  });
}

assert.equal(shouldOpenCreatureChoice(4), false);
assert.equal(shouldOpenCreatureChoice(5), true);
assert.equal(shouldOpenCreatureChoice(18), true);
assert.equal(shouldOpenCreatureChoice(18, "leao"), false);

const old = normalizeWorldSave({ player: {}, upgrades: {}, delivered: 3, globalDelivered: 233 });
const slime = migrateWorldSave(water, old, undefined, last);
assert.deepEqual(slime, { ...old, cards: ["polvo", "axolote", "rinoceronte"] });
assert.deepEqual(migrateWorldSave(water, slime, undefined, noDraw), slime);
for (const [stageIndex, delivered, expected] of [[1, 4, 10], [2, 14, 18], [2, 19, 19], [9, 190, 194]]) {
  const input = { ...old, stageIndex, delivered };
  const result = migrateWorldSave(water, input, undefined, last);
  assert.deepEqual(result, {
    ...input, cards: slime.cards, chosen: "polvo", delivered: expected,
    globalDelivered: input.globalDelivered + expected - delivered,
  });
  assert.deepEqual(migrateWorldSave(water, result, undefined, noDraw), result);
}
const grassSave = migrateWorldSave(grass, { ...old, stageIndex: 1 }, undefined, noDraw);
assert.equal(grassSave.chosen, "abelha");
assert.equal(grassSave.delivered, 10);
for (const cards of [["polvo", "polvo", "leao"], ["polvo", "axolote", "unknown"], ["leao"]]) {
  assert.deepEqual(normalizeWorldSave({ ...old, cards, chosen: "leao" }), old);
}
assert.deepEqual(normalizeWorldSave({ ...slime, chosen: "abelha" }), slime);

let raw;
globalThis.localStorage = { setItem: (_, value) => { raw = value; }, getItem: () => raw };
const save = {
  version: 1, activeWorld: water, completedWorlds: [grass],
  worlds: { [grass]: grassSave, [water]: { ...slime, delivered: 5, chosen: "rinoceronte" } },
};
saveGameState(save);
const loaded = loadGameSave();
for (const world of [grass, water]) {
  assert.deepEqual(normalizeWorldSave(loaded.worlds[world]), save.worlds[world]);
}
console.log("Creature choice checks passed (5 worlds, migration and storage)");
