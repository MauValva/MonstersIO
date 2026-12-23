import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import {
  CAMPAIGN_WORLDS, RIVAL_STAGE_EVOLUTIONS, WORLD_CREATURES,
} from "../src/config/world-creatures.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === "../../config/world-creatures" ? `${specifier}.ts` : specifier, context);
  },
});
const { getRivalCast } = await import("../src/systems/creatures/rival-cast.ts");

const cases = {
  "grass-world": { enemy: "caranguejo", picks: [
    ["abelha", "leao", "rinoceronte"],
    ["leao", "abelha", "rinoceronte"],
    ["rinoceronte", "abelha", "leao"],
  ] },
  "water-world": { enemy: "morcego", picks: [
    ["polvo", "axolote", "abelha"],
    ["axolote", "polvo", "abelha"],
  ] },
  "desert-world": { enemy: "rinoceronte", picks: [
    ["escorpiao", "aguia", "polvo"],
    ["aguia", "escorpiao", "polvo"],
  ] },
  "ice-world": { enemy: "vulcao", picks: [
    ["urso-gelo", "morcego", "escorpiao"],
    ["morcego", "urso-gelo", "escorpiao"],
  ] },
  "lava-world": { enemy: "polvo", picks: [
    ["vulcao", "sapo-dragao", "urso-gelo"],
    ["sapo-dragao", "vulcao", "urso-gelo"],
  ] },
};

assert.deepEqual(CAMPAIGN_WORLDS, Object.keys(cases));
assert.deepEqual(RIVAL_STAGE_EVOLUTIONS, { hatchling: 2, adult: 5, boss: 8, king: 9 });

let assetCount = 0;
for (const world of CAMPAIGN_WORLDS) {
  const { enemy, picks } = cases[world];
  assert.deepEqual(WORLD_CREATURES[world], picks.map(([player]) => player));
  assert.deepEqual(getRivalCast(world), picks[0].slice(1), `${world} default`);
  for (const [player, ...expected] of picks) {
    const rivals = getRivalCast(world, player);
    assert.deepEqual(rivals, expected, `${world}: ${player}`);
    assert.equal(new Set(rivals).size, 2);
    assert.ok(!rivals.includes(player));
    assert.ok(!rivals.includes(enemy));

    for (const evolution of Object.values(RIVAL_STAGE_EVOLUTIONS)) {
      for (const extension of ["anim.json", "json", "png"]) {
        const asset = new URL(`../public/assets/creatures/${player}/evo${evolution}.${extension}`, import.meta.url);
        assert.ok(statSync(asset).size > 0, asset.pathname);
        assetCount += 1;
      }
    }
  }
}

assert.throws(() => getRivalCast("grass-world", "polvo"), /polvo.*does not belong to.*grass-world/);
assert.throws(() => getRivalCast("unknown"), /Unknown world/);
console.log(`Rival cast checks passed (5 worlds, 11 player choices, ${assetCount} asset files)`);
