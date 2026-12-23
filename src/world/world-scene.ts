import type { Sprite } from "pixi.js";

export type Bush = {
  /** Parts that turn transparent while something hides inside. */
  sprites: readonly Sprite[];
  shadow?: Sprite;
  x: number;
  y: number;
  width: number;
  height: number;
  flipX: number;
  visualSize?: { width: number; height: number };
};
