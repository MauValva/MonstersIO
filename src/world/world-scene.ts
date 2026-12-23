import { Container, Sprite, Texture } from "pixi.js";
import type { Point } from "../game/types";

export type Bush = {
  /** Parts that turn transparent while something hides inside. */
  sprites: readonly Sprite[];
  shadow?: Sprite;
  x: number;
  y: number;
  width: number;
  height: number;
  flipX: number;
};

const BUSH_SIZE_MULTIPLIER = 1.15;

export function createBushes(
  obstacles: Container,
  plantTexture: Texture,
  positions: readonly Point[],
  preserveAspectRatio = false,
) {
  const bushes: Bush[] = [];
  for (const position of positions) {
    const plant = new Sprite(plantTexture);
    const sizeVariation = 0.82 + Math.random() * 0.36;
    plant.anchor.set(0.5, 0.88);
    plant.position.set(position.x, position.y);
    const baseWidth = (150 + Math.random() * 45) * sizeVariation * BUSH_SIZE_MULTIPLIER;
    const baseHeight = (140 + Math.random() * 55) * sizeVariation * BUSH_SIZE_MULTIPLIER;
    const flipX = Math.random() < 0.5 ? 1 : -1;
    if (preserveAspectRatio) {
      const fitScale = Math.min(
        baseWidth / Math.max(1, plantTexture.width),
        baseHeight / Math.max(1, plantTexture.height),
      );
      plant.scale.set(fitScale);
    } else {
      plant.width = baseWidth;
      plant.height = baseHeight;
    }
    plant.scale.x *= flipX;
    obstacles.addChild(plant);
    bushes.push({ sprites: [plant], x: position.x, y: position.y, width: plant.width, height: plant.height, flipX });
  }
  return bushes;
}
