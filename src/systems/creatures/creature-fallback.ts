import { Rectangle, Texture } from "pixi.js";

const FALLBACK_SIZE = 54;

export function createCreatureFallback(pose: Texture) {
  const { width, height } = pose.frame;
  const scale = FALLBACK_SIZE / Math.max(width, height);
  return new Texture({
    source: pose.source,
    frame: pose.frame.clone(),
    orig: new Rectangle(0, 0, width * scale, height * scale),
  });
}
