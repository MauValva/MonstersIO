import { PLAYABLE_BOUNDS } from "../../config/game-config";
import type { Point } from "../../game/types";

const EGGS_PER_ROW = 10;

/**
 * Places for the eggs carried in a save, one behind the other. Eggs that start
 * on the same point have no direction to follow and stay piled up. Rows fold
 * back towards the map center, so a long trail stays near the player.
 */
export function layRestoredTrail(
  player: Point,
  count: number,
  gap: { first: number; next: number },
): Point[] {
  const { left, right, top, bottom } = PLAYABLE_BOUNDS;
  const sideX = player.x < (left + right) / 2 ? 1 : -1;
  const sideY = player.y < (top + bottom) / 2 ? 1 : -1;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / EGGS_PER_ROW);
    const step = index % EGGS_PER_ROW;
    const column = row % 2 === 0 ? step : EGGS_PER_ROW - 1 - step;
    return {
      x: player.x + sideX * (gap.first + column * gap.next),
      y: player.y + sideY * row * gap.next,
    };
  });
}
