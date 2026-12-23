import { Container, Graphics } from "pixi.js";
import { GUARD_CRAB_DIRECTORY } from "../../assets";
import { GUARD } from "../../config/guard";
import type { Point } from "../../game/types";
import { createCreatureShadow } from "../creatures/animated-creature";
import { CreatureView, loadCreatureResource, type CreatureResource } from "../creatures/creature-view";
import { drawGuardCrab, type GuardArtState } from "./guard-art";
import type { GuardPhase } from "./guard-system";

const MOTION = {
  blendSeconds: 0.1,
  maxTurnPerSecond: 4 * Math.PI,
  walkSpeed: 78,
  chaseSpeed: 200,
} as const;

const PHASE_MOTION = {
  patrol: "walk",
  warn: "warn",
  chase: "chase",
  return: "walk",
} as const;

type GuardFrame = {
  phase: GuardPhase;
  closeRemaining: number;
  facing: number;
  time: number;
  movement: Point;
  toPlayer: Point;
};

function shortestTurn(from: number, to: number): number {
  const delta = to - from;
  return Math.atan2(Math.sin(delta), Math.cos(delta));
}

function getMotion(clip: GuardArtState, frame: GuardFrame, dt: number, rotation: number) {
  const { movement, toPlayer } = frame;
  const distance = Math.hypot(movement.x, movement.y);
  const speed = dt > 0 ? distance / dt : 0;
  if (clip === "walk") {
    if (distance === 0) return { delta: 0, rhythm: 0 };
    // The shell faces -y, but the forward walk cycle travels along local +x.
    const heading = Math.atan2(movement.y, movement.x);
    const forward = shortestTurn(rotation, heading);
    const reverse = shortestTurn(rotation, heading + Math.PI);
    return Math.abs(forward) <= Math.abs(reverse)
      ? { delta: forward, rhythm: speed / MOTION.walkSpeed }
      : { delta: reverse, rhythm: -speed / MOTION.walkSpeed };
  }
  const delta = (toPlayer.x === 0 && toPlayer.y === 0)
    ? 0 : shortestTurn(rotation, Math.atan2(toPlayer.y, toPlayer.x) + Math.PI / 2);
  return { delta, rhythm: clip === "chase" ? speed / MOTION.chaseSpeed : 1 };
}

const loadCrab = () => loadCreatureResource(GUARD_CRAB_DIRECTORY, 1);

export function createGuardViewFactory(load = loadCrab) {
  let resource: Promise<CreatureResource | undefined> | undefined;

  return function createGuardView() {
    const container = new Container();
    const fallback = new Graphics();
    fallback.scale.set(GUARD.artSize / 140);
    container.addChild(fallback);
    let animation: CreatureView | undefined;
    let shadow: ReturnType<typeof createCreatureShadow> | undefined;
    let disposed = false;
    let initialized = false;

    resource ??= load().catch((error: unknown) => {
      console.warn("Guard crab art could not be loaded", error);
      return undefined;
    });
    resource.then((loaded) => {
      if (disposed || !loaded) return;
      animation = new CreatureView(loaded);
      animation.container.scale.set(GUARD.artSize / loaded.data.size);
      animation.container.visible = false;
      container.addChild(animation.container);
      shadow = createCreatureShadow(animation.container);
    }).catch((error: unknown) => console.warn("Guard crab art could not be created", error));

    function update(dt: number, frame: GuardFrame): void {
      const clip = frame.closeRemaining > 0 ? "close" : PHASE_MOTION[frame.phase];
      if (!animation) {
        drawGuardCrab(fallback, clip, frame.facing, frame.time);
        return;
      }
      const node = animation.container;
      const { delta, rhythm } = getMotion(clip, frame, dt, node.rotation);
      const limit = MOTION.maxTurnPerSecond * dt;
      node.rotation += initialized ? Math.max(-limit, Math.min(limit, delta)) : delta;
      animation.play(dt, clip, { rhythm, blendSeconds: MOTION.blendSeconds });
      shadow?.sync();
      initialized = true;
      node.visible = true;
      fallback.visible = false;
    }

    function destroy(): void {
      disposed = true;
      shadow?.destroy();
      animation?.destroy();
      container.destroy({ children: true });
    }

    return { container, update, getShadow: (drop: number) => shadow?.getCaster(drop), destroy };
  };
}
