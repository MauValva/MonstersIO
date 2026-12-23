import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { BASE_PLAYER_SPEED, OPENING_CHASE } from "../src/config/game-config.ts";
import { RIVAL_SETTINGS, RIVAL_STAGES } from "../src/config/rival-stages.ts";

// Match Vite's extensionless resolution for the stage rule's config import.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === "../../config/rival-stages" ? specifier + ".ts" : specifier, context);
  },
});
const { getRivalStage } = await import("../src/systems/enemies/rival-stages.ts");
hooks.deregister();

for (let evolution = 1; evolution <= 10; evolution += 1) {
  for (const eggs of [0, 11, 12, 13, 35, 36, 37]) {
    const expected =
      evolution >= 8 || (evolution === 7 && eggs >= 36) ? "boss" :
      evolution >= 5 || (evolution === 4 && eggs >= 12) ? "adult" : "hatchling";
    for (const canBecomeKing of [false, true]) {
      for (const current of canBecomeKing ? ["hatchling", "adult", "boss", "king"] : ["hatchling", "adult", "boss"]) {
        const result = current === "king" || (canBecomeKing && evolution === 10)
          ? "king"
          : current === "boss" || (current === "adult" && expected === "hatchling")
            ? current : expected;
        assert.equal(
          getRivalStage(current, evolution, eggs, canBecomeKing),
          result,
          JSON.stringify({ current, evolution, eggs, canBecomeKing }),
        );
      }
    }
  }
}

assert.deepEqual(Object.values(RIVAL_STAGES).map(({ speed, capacity, scale }) => [speed, capacity, scale]), [
  [155, 4, 0.8], [200, 8, 1], [240, 10, 1.2], [260, 12, 1.35],
]);
for (const stage of Object.values(RIVAL_STAGES)) assert.ok(stage.speed < BASE_PLAYER_SPEED);
assert.equal(OPENING_CHASE.speed, 240);
assert.ok(OPENING_CHASE.speed < BASE_PLAYER_SPEED);
assert.equal(RIVAL_SETTINGS.limitStolenEggsByStage, false);
console.log("rival stages: ok");
