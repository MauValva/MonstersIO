import type { Container } from "pixi.js";
import { DROPPED_EGGS } from "../../config/dropped-eggs";
import { PLAYABLE_BOUNDS } from "../../config/game-config";
import type { Point } from "../../game/types";

type Drop = { start: Point; landing: Point; elapsed: number };
const { left, right, top, bottom } = PLAYABLE_BOUNDS;

function clampToMap(point: Point): Point {
  return {
    x: Math.max(left, Math.min(right, point.x)),
    y: Math.max(top, Math.min(bottom, point.y)),
  };
}

function getLandingPoints(origin: Point, count: number) {
  const start = clampToMap(origin);
  const distance = DROPPED_EGGS.maxDistance - Math.hypot(start.x - origin.x, start.y - origin.y);
  if (!(distance > 0)) return [];

  // At a wall, spread inward instead of piling eggs up on the boundary.
  const inwardX = start.x - left < distance ? 1 : right - start.x < distance ? -1 : 0;
  const inwardY = start.y - top < distance ? 1 : bottom - start.y < distance ? -1 : 0;
  const center = inwardX || inwardY ? Math.atan2(inwardY, inwardX) : Math.random() * 2 * Math.PI;
  const arc = inwardX && inwardY ? Math.PI / 2 : inwardX || inwardY ? Math.PI : 2 * Math.PI;
  return Array.from({ length: count }, (_, index) => {
    const angle = center + arc * ((index + 0.5) / count - 0.5);
    return clampToMap({
      x: start.x + Math.cos(angle) * distance,
      y: start.y + Math.sin(angle) * distance,
    });
  });
}

function pulseAlpha(elapsed: number, period: number, minAlpha: number) {
  return 1 - (1 - minAlpha) * (1 - Math.cos(elapsed * 2 * Math.PI / period)) / 2;
}

export function createDroppedEggState(setPlayerAlpha?: (alpha: number) => void) {
  const drops = new Map<Container, Drop>();
  let protectionElapsed: number = DROPPED_EGGS.protectionDuration;
  const isPlayerProtected = () => protectionElapsed < DROPPED_EGGS.protectionDuration;

  function planDrop(count: number, capacity: number, origin: Point) {
    if (isPlayerProtected() || Number.isNaN(count) || count <= 0) return [];
    return getLandingPoints(origin, Math.min(Math.floor(count), capacity));
  }

  function startDrop(egg: Container, origin: Point, landing: Point) {
    const start = clampToMap(origin);
    drops.set(egg, { start, landing, elapsed: 0 });
    egg.position.set(start.x, start.y);
    egg.visible = true;
    egg.alpha = 1;
    egg.rotation = 0;
    egg.scale.set(1);
    const sprite = egg.children[0];
    if (sprite) {
      sprite.position.set(0);
      sprite.rotation = 0;
    }
    protectionElapsed = 0;
  }

  function forget(egg: Container) {
    if (drops.delete(egg)) egg.alpha = 1;
  }

  function clearProtection() {
    if (isPlayerProtected()) setPlayerAlpha?.(1);
    protectionElapsed = DROPPED_EGGS.protectionDuration;
  }

  function updateProtection(dt: number) {
    if (!isPlayerProtected()) return;
    protectionElapsed += dt;
    setPlayerAlpha?.(isPlayerProtected()
      ? pulseAlpha(protectionElapsed, DROPPED_EGGS.protectionBlinkPeriod, DROPPED_EGGS.protectionMinAlpha)
      : 1);
  }

  function update(dt: number, releaseEgg: (egg: Container) => void) {
    updateProtection(dt);
    for (const [egg, drop] of drops) {
      drop.elapsed += dt;
      const groundElapsed = drop.elapsed - DROPPED_EGGS.jumpDuration;
      const lifetime = DROPPED_EGGS.jumpDuration + DROPPED_EGGS.groundDuration;
      if (drop.elapsed >= lifetime) {
        releaseEgg(egg);
        continue;
      }
      const progress = Math.min(1, drop.elapsed / DROPPED_EGGS.jumpDuration);
      egg.position.set(
        drop.start.x + (drop.landing.x - drop.start.x) * progress,
        drop.start.y + (drop.landing.y - drop.start.y) * progress,
      );
      if (egg.children[0]) {
        egg.children[0].y = groundElapsed < 0 ? -Math.sin(progress * Math.PI) * DROPPED_EGGS.jumpHeight : 0;
      }
      const blinkElapsed = drop.elapsed - (lifetime - DROPPED_EGGS.blinkDuration);
      if (blinkElapsed >= 0) {
        egg.alpha = pulseAlpha(blinkElapsed, DROPPED_EGGS.blinkPeriod, DROPPED_EGGS.blinkMinAlpha);
      }
    }
  }

  function isAirborne(egg: Container) {
    const drop = drops.get(egg);
    return drop !== undefined && drop.elapsed < DROPPED_EGGS.jumpDuration;
  }

  return {
    planDrop, startDrop, forget, clearProtection, update, isAirborne, isPlayerProtected,
    isDroppedEgg: (egg: Container) => drops.has(egg),
  };
}
