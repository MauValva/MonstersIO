import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { CAMPAIGN_WORLDS, WORLD_CREATURES, RIVAL_STAGE_EVOLUTIONS } from "../src/config/world-creatures.ts";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const local = context.parentURL?.includes("/src/") && specifier.startsWith(".");
    return nextResolve(local ? specifier + ".ts" : specifier, context);
  },
});
const { createChoicePreload } = await import("../src/systems/creatures/choice-preload.ts");
const { getRivalArtDirectory } = await import("../src/assets.ts");
hooks.deregister();

assert.ok(!Object.values(RIVAL_STAGE_EVOLUTIONS).includes(1));
const loads = [];
const forgotten = [];
const preload = createChoicePreload({
  async load(directory, evolution) {
    loads.push([directory, evolution]);
    return undefined;
  },
  forget(directory, evolution) {
    forgotten.push([directory, evolution]);
  },
});

const [first, next] = CAMPAIGN_WORLDS;
const cards = WORLD_CREATURES[first].slice(0, 3);
const nextCards = WORLD_CREATURES[next].slice(0, 3);
const keys = creatures => creatures.map(card => [getRivalArtDirectory(card), 1]);
preload.release(cards[1]);
assert.deepEqual(forgotten, []);
preload.preload(first, cards);
await Promise.resolve();
preload.preload(first, cards);
assert.deepEqual(loads, keys(cards));
preload.release(cards[1]);
preload.release(cards[1]);
assert.deepEqual(forgotten, keys([cards[0], cards[2]]));
preload.preload(first, cards);
preload.preload(next, nextCards);
assert.deepEqual(loads, keys([...cards, ...nextCards]));
console.log("Choice preload OK");
