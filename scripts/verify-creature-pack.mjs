import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeCreatureData } from "../src/systems/creatures/creature-data.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === "./creature-data" ? "./creature-data.ts" : specifier, context);
  },
});
const { decodePackedCreature, packCreatureAnimation } = await import("../src/systems/creatures/creature-pack.ts");

function checkFloatBits(actual, expected) {
  if (expected instanceof Float32Array) {
    const bytes = (array) => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    assert.ok(bytes(actual).equals(bytes(expected)), "Float32Array differs at the byte level");
  } else if (expected && typeof expected === "object" && !ArrayBuffer.isView(expected)) {
    for (const key of Object.keys(expected)) checkFloatBits(actual[key], expected[key]);
  }
}

function roundTrip(document) {
  const expected = decodeCreatureData(document);
  const packed = packCreatureAnimation(document);
  const actual = decodePackedCreature(packed);
  assert.deepEqual(actual, expected);
  checkFloatBits(actual, expected);
  return packed;
}

const root = fileURLToPath(new URL("../public/assets/creatures", import.meta.url));
const files = readdirSync(root, { recursive: true }).filter((file) => file.endsWith(".anim.json"));
assert.ok(files.length > 0);
let sample;
let fractional;
for (const file of files) {
  const document = JSON.parse(readFileSync(join(root, file), "utf8"));
  try {
    const packed = roundTrip(document);
    sample ??= packed;
    if (!fractional && document.parts.some(({ type }) => type === "mesh")) fractional = document;
  } catch (error) {
    throw new Error(`Animation round trip failed: ${file}`, { cause: error });
  }
}

const mesh = fractional.parts.find(({ type }) => type === "mesh");
mesh.uv[0] = -0;
mesh.uv[1] = 0.125;
roundTrip(fractional);

assert.throws(() => decodePackedCreature(sample.subarray(0, 4)), /truncated header/);
assert.throws(() => decodePackedCreature(sample.subarray(0, -1)), /truncated/);
const wrongVersion = sample.slice();
wrongVersion[4] = 255;
assert.throws(() => decodePackedCreature(wrongVersion), /unsupported version/);
const trailing = new Uint8Array(sample.length + 1);
trailing.set(sample);
assert.throws(() => decodePackedCreature(trailing), /extra bytes/);
console.log(`Creature pack: ${files.length} animations identical, fractional fallback and malformed files checked.`);
