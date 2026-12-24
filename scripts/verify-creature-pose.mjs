import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { Texture } from "pixi.js";
import { decodeCreatureData } from "../src/systems/creatures/creature-data.ts";

// Node needs the extension that the game's bundler infers.
registerHooks({
  resolve(specifier, context, nextResolve) {
    const extensionless = context.parentURL?.endsWith(".ts") && specifier.startsWith(".") && !extname(specifier);
    return nextResolve(extensionless ? `${specifier}.ts` : specifier, context);
  },
});
const {
  alignSpinForBlend, blendPose, buildMatrices, partAlpha, sampleChannels, sampleCurve, sampleVertices,
} = await import("../src/systems/creatures/creature-pose.ts");
const { CreatureView } = await import("../src/systems/creatures/creature-view.ts");

const document = {
  name: "fixture", evo: 1, size: 20, atlas: "fixture.png", atlasSize: [32, 16], fps: 24, unit: 0.5,
  parts: [
    {
      name: "child", parent: "root", pivot: [1, 0], type: "mesh",
      uv: [0, 0, 16, 0, 0, 8], tris: [0, 1, 2],
    },
    { name: "root", parent: null, pivot: [0, 0] },
  ],
  idle: {
    dur: 1,
    curves: { child: { x: [[0, 0], [0.5, 4], [1, 0]], alpha: [[0, 0], [0.5, 0.8], [1, 0]] }, root: { rot: [[0, 90]] } },
    spin: { child: 90 },
    mesh: { child: { xy: [[0, 0, 2, 0, 0, 2], [8, 0, 8, 0, 8, 0]], pose: [0, 1] } },
  },
  walk: {
    dur: 1, speed: null, rate: 1,
    curves: { child: { x: [[0, 9]] } },
    mesh: { child: { xy: [[20, 0, 22, 0, 20, 2]], pose: [0] } },
  },
  turn: { curves: { child: { y: 3, sy: 0.25 } }, mesh: { child: [2, 0, 2, 0, 2, 0] } },
};

const data = decodeCreatureData(document);
const channels = new Float64Array(12);
const matrices = new Float64Array(12);
const vertices = new Float32Array(6);

assert.deepEqual(data.matrixOrder, [1, 0]);
assert.deepEqual([...data.parts[0].uv], [0, 0, 0.5, 0, 0, 0.5]);
sampleChannels(data, "idle", 0, 1, channels);
buildMatrices(data, channels, matrices);
assert.ok(Math.abs(matrices[4] + 3) < 1e-12, "parent rotation transforms child translation");
assert.ok(Math.abs(matrices[5]) < 1e-12);
assert.equal(matrices[1], 1);
assert.equal(matrices[2], -1.25);

assert.equal(sampleCurve([[0.25, 2], [0.75, 4]], 0.5), 3);
assert.equal(sampleCurve([[0.25, 2], [0.75, 4]], 0), 2);
assert.equal(sampleCurve([[0.25, 2], [0.75, 4]], 1), 4);
sampleChannels(data, "idle", 2.25, -1, channels);
assert.deepEqual([...channels.slice(0, 5)], [2, -3, 202.5, 1, 0.75]);
sampleChannels(data, "idle", 0.25, 1, channels);
assert.deepEqual([...channels.slice(0, 5)], [2, 3, 22.5, 1, 1.25]);

sampleVertices(data, "idle", 0, 0.5, 0, vertices);
assert.deepEqual([...vertices], [4, 0, 5, 0, 4, 1], "the second shape adds its deltas");
sampleVertices(data, "idle", 0, 0.875, -1, vertices);
assert.deepEqual([...vertices], [0, 0, 1, 0, 0, 1], "last frame wraps to first, left turn");
sampleVertices(data, "idle", 0, 0.875, 1, vertices);
assert.deepEqual([...vertices], [2, 0, 3, 0, 2, 1], "right turn");
sampleVertices(data, "idle", 0, 1, 0, vertices);
assert.deepEqual([...vertices], [0, 0, 1, 0, 0, 1]);

sampleChannels(data, "idle", 1.25, 0, channels);
assert.equal(partAlpha(channels, 0), 0.4, "opacity follows its curve and wraps");
assert.equal(partAlpha(channels, 1), 1, "opacity does not pass to other parts");
sampleChannels(data, "idle", 0.25, 1, channels);

const walk = new Float64Array(12);
const blended = new Float64Array(12);
sampleChannels(data, "walk", 0, 1, walk);
blendPose(channels, walk, 0, blended);
assert.deepEqual(blended, channels);
blendPose(channels, walk, 1, blended);
assert.deepEqual(blended, walk);
blendPose(channels, walk, 0.5, blended);
assert.equal(blended[0], 5.5);
assert.equal(blended[2], 11.25);
assert.equal(partAlpha(blended, 0), 0.7, "opacity blends between clips");

sampleChannels(data, "idle", 19, 0, channels); // 1710° from accumulated spin
walk[8] = 450; // The root does not spin and must still interpolate linearly.
alignSpinForBlend(data, channels, walk);
blendPose(channels, walk, 0.5, blended);
assert.equal(blended[2], -45, "spinning child takes the shortest path to 0°");
assert.equal(blended[8], 270, "non-spinning root keeps the full rotation delta");
sampleChannels(data, "idle", 19, 0, channels);
alignSpinForBlend(data, walk, channels);
blendPose(walk, channels, 0.5, blended);
assert.equal(blended[2], 1755, "shortest path also works in reverse");
channels[2] = 0;
walk[2] = 179;
alignSpinForBlend(data, channels, walk);
walk[2] = 181;
blendPose(channels, walk, 0.5, blended);
assert.equal(blended[2], 90.5, "crossing 180° does not flip a transition already in progress");

assert.throws(
  () => decodeCreatureData({ ...document, idle: { ...document.idle, mesh: {} } }),
  /idle.mesh.child/,
);
assert.throws(
  () => decodeCreatureData({ ...document, unit: undefined }),
  /unit must be/,
);
assert.throws(
  () => decodeCreatureData({ ...document, parts: [document.parts[0], { ...document.parts[1], parent: "child" }] }),
  /parts.*parent must be acyclic/,
);

for (const [curves, message] of [
  [{ child: { alpha: [[0, 1.5]] } }, /child.alpha must be within/],
  [{ root: { alpha: [[0, 0.5]] } }, /root.alpha must be omitted/],
]) {
  assert.throws(() => decodeCreatureData({ ...document, idle: { ...document.idle, curves } }), message);
}

const warn = {
  ...document.idle,
  loop: false,
  curves: { child: { x: [[0, 0], [1, 8]] } },
};
const extended = decodeCreatureData({ ...document, warn });
assert.equal(extended.warn.loop, false);
assert.throws(() => decodeCreatureData({ ...document, warn: { ...warn, loop: 0 } }), /warn.loop.*boolean/);
assert.throws(() => decodeCreatureData({ ...document, warn: { ...warn, mesh: {} } }), /warn.mesh.child/);
for (const t of [1, 1.5, 10]) {
  sampleVertices(extended, "warn", 0, t, 0, vertices);
  assert.deepEqual([...vertices], [4, 0, 5, 0, 4, 1], "non-looping mesh holds its final shape");
  sampleChannels(extended, "warn", t, 0, channels);
  assert.equal(channels[0], 8, "non-looping curve holds its end key");
  assert.equal(channels[2], 90, "non-looping spin also stops at one cycle");
}
sampleVertices(extended, "warn", 0, 0.5, 0, vertices);
assert.deepEqual([...vertices], [2, 0, 3, 0, 2, 1], "non-looping mesh interpolates across count minus one");
const positions = (view) => [...view.container.children[0].geometry.positions];
const resourceFor = (creature) => ({ data: creature, atlas: Texture.WHITE, frames: new Map() });
const named = new CreatureView(resourceFor(extended));
named.play(0.5, "warn");
assert.deepEqual(positions(named), [2, 0, 3, 0, 2, 1]);
named.play(5, "warn");
assert.deepEqual(positions(named), [4, 0, 5, 0, 4, 1]);
named.play(0.5, "warn", { rhythm: -1 });
assert.deepEqual(positions(named), [2, 0, 3, 0, 2, 1], "reverse starts immediately from the held end");
assert.throws(() => named.play(0.1, "chase"), /fixture.*chase/);
named.destroy();

const legacy = new CreatureView(resourceFor(data));
const explicitLoop = decodeCreatureData({ ...document, idle: { ...document.idle, loop: true } });
const looping = new CreatureView(resourceFor(explicitLoop));
for (const [dt, speed, turn] of [[0.25, 0, 1], [1, 0, -1], [0.05, 20, 0], [0.1, 20, 0.5], [0.03, 0, 0]]) {
  legacy.update(dt, { speed, turn });
  looping.update(dt, { speed, turn });
  assert.deepEqual(positions(legacy), positions(looping));
  assert.equal(legacy.container.children[0].alpha, looping.container.children[0].alpha);
  assert.equal(legacy.container.children[0].rotation, looping.container.children[0].rotation);
}
assert.throws(() => sampleVertices(data, "close", 0, 0, 0, vertices), /fixture.*close/);
assert.throws(() => legacy.seek("warn", 0, 0), /fixture.*warn/);
legacy.destroy();
looping.destroy();

console.log("Creature pose checks passed (legacy loop, named playback, one-shot end and missing clip)");
