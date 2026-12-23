import assert from "node:assert/strict";
import { findFreePlace } from "../src/systems/guidance/free-place.ts";

const screen = { width: 836, height: 470 };
const label = { width: 108, height: 34 };
const badges = [
  { x: 0, y: 78, width: 130, height: 48 },
  { x: 0, y: 137, width: 130, height: 46 },
];
const overlaps = (centre, box) =>
  centre.x + label.width / 2 > box.x &&
  centre.x - label.width / 2 < box.x + box.width &&
  centre.y + label.height / 2 > box.y &&
  centre.y - label.height / 2 < box.y + box.height;

assert.deepEqual(
  findFreePlace({ x: 400, y: 300 }, label, screen, badges, 4),
  { x: 400, y: 300 },
  "a free place is kept",
);
assert.deepEqual(
  findFreePlace({ x: -50, y: 900 }, label, screen, [], 4),
  { x: 58, y: 449 },
  "an item outside the screen comes back whole",
);
for (let y = 0; y <= screen.height; y += 5) {
  const place = findFreePlace({ x: 48, y }, label, screen, badges, 4);
  assert.ok(!badges.some((box) => overlaps(place, box)), `clear of the badges from y=${y}`);
}
const covered = { x: 0, y: 0, ...screen };
assert.deepEqual(
  findFreePlace({ x: 400, y: 300 }, label, screen, [covered], 4),
  { x: 400, y: 300 },
  "with no free place it stays where it was wanted",
);
console.log("free place: ok");
