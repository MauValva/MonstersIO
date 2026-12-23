import { Container, type Text } from "pixi.js";
import { PLAYABLE_BOUNDS } from "../../config/game-config";
import { GUARD } from "../../config/guard";
import type { Point } from "../../game/types";
import type { EggSource } from "../eggs/egg-system";
import { findFreePlace } from "../guidance/free-place";
import { createGuardViewFactory } from "./guard-view";

export type GuardPhase = "patrol" | "warn" | "chase" | "return";

export type Guard = {
  container: Container;
  view: ReturnType<ReturnType<typeof createGuardViewFactory>>;
  alert: Text;
  post: Point;
  phase: GuardPhase;
  orbitAngle: number;
  facing: number;
  warnElapsed: number;
  closeRemaining: number;
  eggs: (Container | null)[];
  respawnElapsed: number[];
};

export type GuardEggApi = {
  eggs: Container[];
  spawnEgg: (
    position: Point,
    stageIndex: number,
    data?: { type?: "NORMAL" | "COIN"; source?: EggSource },
  ) => Container;
  releaseEgg: (egg: Container) => void;
  dropCarriedEggs: (quantity: number, origin: Point) => number;
  isPlayerProtected: () => boolean;
};

export type GuardSystemDependencies = {
  world: Container;
  eggLayer: Container;
  eggSystem: GuardEggApi;
  getPlayerPosition: () => Point;
  getPlayerVisible: () => boolean;
  getPlayerEvolution: () => number;
  getWorldId: () => string;
  getPlayerNest: () => Point;
  getRivalNests: () => readonly Point[];
  getHideouts: () => readonly Point[];
  getMinePositions: () => readonly Point[];
  getStageIndex: () => number;
  getTime: () => number;
  label: (content: string, size: number, color: number) => Text;
};

type ForbiddenZone = { position: Point; radius: number };

const { left, right, top, bottom } = PLAYABLE_BOUNDS;
const mapWidth = right - left;
const mapHeight = bottom - top;
const edgeInset = GUARD.chaseRadius + GUARD.waterClearance;

function collectForbidden(
  deps: GuardSystemDependencies,
  otherPosts: readonly Point[],
): ForbiddenZone[] {
  const reach = (extra: number) => GUARD.chaseRadius + extra;
  return [
    { position: deps.getPlayerNest(), radius: reach(GUARD.clearances.playerNest) },
    ...deps.getRivalNests().map((position) => ({
      position,
      radius: reach(GUARD.clearances.rivalNest),
    })),
    ...deps.getMinePositions().map((position) => ({
      position,
      radius: reach(GUARD.clearances.mine),
    })),
    ...deps.getHideouts().map((position) => ({
      position,
      radius: reach(GUARD.clearances.hideout),
    })),
    ...otherPosts.map((position) => ({
      position,
      radius: reach(GUARD.clearances.otherPost),
    })),
  ];
}

function isPostFree(post: Point, forbidden: readonly ForbiddenZone[]) {
  if (
    post.x < left + edgeInset ||
    post.x > right - edgeInset ||
    post.y < top + edgeInset ||
    post.y > bottom - edgeInset
  ) {
    return false;
  }
  return forbidden.every(
    (zone) =>
      Math.hypot(post.x - zone.position.x, post.y - zone.position.y) > zone.radius,
  );
}

function findPost(
  deps: GuardSystemDependencies,
  otherPosts: readonly Point[],
): Point | null {
  const forbidden = collectForbidden(deps, otherPosts);
  // findFreePlace keeps the point at `gap` from the screen edges and from each
  // box. The map is shifted so the playable rectangle starts at zero.
  const gap = edgeInset;
  const boxes = forbidden
    .filter((zone) => zone.radius > gap)
    .map((zone) => {
      const half = zone.radius - gap + 1;
      return {
        x: zone.position.x - left - half,
        y: zone.position.y - top - half,
        width: half * 2,
        height: half * 2,
      };
    });
  const screen = { width: mapWidth, height: mapHeight };
  const size = { width: 0, height: 0 };
  for (let attempt = 0; attempt < GUARD.postPlacementAttempts; attempt += 1) {
    const desired = {
      x: gap + Math.random() * (mapWidth - gap * 2),
      y: gap + Math.random() * (mapHeight - gap * 2),
    };
    const place = findFreePlace(desired, size, screen, boxes, gap);
    const post = { x: place.x + left, y: place.y + top };
    if (isPostFree(post, forbidden)) return post;
  }
  return null;
}

export function createGuardSystem(
  deps: GuardSystemDependencies,
  createView = createGuardViewFactory(),
) {
  const guards: Guard[] = [];
  let retryAt: number | null = null;

  function desiredCount() {
    const evolution = deps.getPlayerEvolution();
    if (evolution < GUARD.unlockEvolution) return 0;
    const hasSecond =
      deps.getWorldId() === GUARD.secondGuardWorld &&
      evolution >= GUARD.secondGuardEvolution;
    return Math.min(GUARD.maxCount, hasSecond ? 2 : 1);
  }

  function eggPosition(post: Point, index: number): Point {
    const angle = -Math.PI / 2 + (index / GUARD.postEggCount) * Math.PI * 2;
    return {
      x: post.x + Math.cos(angle) * GUARD.postEggRingRadius,
      y: post.y + Math.sin(angle) * GUARD.postEggRingRadius,
    };
  }

  function spawnPostEgg(guard: Guard, index: number) {
    guard.eggs[index] = deps.eggSystem.spawnEgg(
      eggPosition(guard.post, index),
      deps.getStageIndex(),
      { type: "NORMAL", source: "GUARD_POST" },
    );
    guard.respawnElapsed[index] = 0;
  }

  function placeOnOrbit(guard: Guard) {
    guard.container.position.set(
      guard.post.x + Math.cos(guard.orbitAngle) * GUARD.patrolRadius,
      guard.post.y + Math.sin(guard.orbitAngle) * GUARD.patrolRadius,
    );
  }

  function createGuard(post: Point): Guard {
    const container = new Container();
    const view = createView();
    const alert = deps.label("!", GUARD.alert.size, GUARD.alert.color);
    alert.style.fontWeight = GUARD.alert.weight;
    alert.anchor.set(0.5);
    alert.position.set(0, GUARD.alert.offsetY);
    alert.visible = false;
    container.addChild(view.container, alert);
    deps.world.addChild(container);
    const guard: Guard = {
      container,
      view,
      alert,
      post: { ...post },
      phase: "patrol",
      orbitAngle: 0,
      facing: 0,
      warnElapsed: 0,
      closeRemaining: 0,
      eggs: Array<Container | null>(GUARD.postEggCount).fill(null),
      respawnElapsed: Array<number>(GUARD.postEggCount).fill(0),
    };
    placeOnOrbit(guard);
    for (let index = 0; index < GUARD.postEggCount; index += 1) {
      spawnPostEgg(guard, index);
    }
    return guard;
  }

  function releasePostEggs(guard: Guard) {
    for (let index = 0; index < guard.eggs.length; index += 1) {
      const egg = guard.eggs[index];
      if (egg && egg.parent === deps.eggLayer) deps.eggSystem.releaseEgg(egg);
      guard.eggs[index] = null;
    }
  }

  function removeGuard(guard: Guard) {
    releasePostEggs(guard);
    guard.view.destroy();
    guard.container.removeFromParent();
    guard.container.destroy({ children: true });
  }

  function facePlayer(guard: Guard, player: Point) {
    guard.facing = Math.atan2(
      player.y - guard.container.y,
      player.x - guard.container.x,
    );
  }

  function playerWithinArea(player: Point, post: Point) {
    return Math.hypot(player.x - post.x, player.y - post.y) <= GUARD.chaseRadius;
  }

  function canNotice(guard: Guard, player: Point, rivalChasing: boolean) {
    if (rivalChasing || isEngaged() || !deps.getPlayerVisible()) return false;
    if (!playerWithinArea(player, guard.post)) return false;
    return (
      Math.hypot(
        player.x - guard.container.x,
        player.y - guard.container.y,
      ) <= GUARD.perceptionRadius
    );
  }

  function startReturn(guard: Guard) {
    guard.alert.visible = false;
    guard.phase = "return";
  }

  function resumePatrol(guard: Guard) {
    guard.alert.visible = false;
    guard.phase = "patrol";
    guard.orbitAngle = Math.atan2(
      guard.container.y - guard.post.y,
      guard.container.x - guard.post.x,
    );
  }

  function updatePatrol(
    guard: Guard,
    dt: number,
    player: Point,
    rivalChasing: boolean,
  ) {
    guard.orbitAngle += (GUARD.patrolSpeed / GUARD.patrolRadius) * dt;
    placeOnOrbit(guard);
    guard.facing = guard.orbitAngle + Math.PI / 2;
    if (canNotice(guard, player, rivalChasing)) {
      guard.phase = "warn";
      guard.warnElapsed = 0;
      guard.alert.visible = true;
      facePlayer(guard, player);
    }
  }

  function updateWarn(
    guard: Guard,
    dt: number,
    player: Point,
    rivalChasing: boolean,
  ) {
    facePlayer(guard, player);
    const keepsAlert =
      !rivalChasing &&
      deps.getPlayerVisible() &&
      playerWithinArea(player, guard.post) &&
      Math.hypot(
        player.x - guard.container.x,
        player.y - guard.container.y,
      ) <= GUARD.perceptionRadius;
    if (!keepsAlert) {
      resumePatrol(guard);
      return;
    }
    guard.warnElapsed += dt;
    if (guard.warnElapsed >= GUARD.warnDuration) {
      guard.alert.visible = false;
      guard.phase = "chase";
    }
  }

  function clampToChaseArea(guard: Guard) {
    const dx = guard.container.x - guard.post.x;
    const dy = guard.container.y - guard.post.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= GUARD.chaseRadius) return false;
    const ratio = GUARD.chaseRadius / distance;
    guard.container.position.set(
      guard.post.x + dx * ratio,
      guard.post.y + dy * ratio,
    );
    return true;
  }

  function updateChase(guard: Guard, dt: number, player: Point) {
    if (!deps.getPlayerVisible() || deps.eggSystem.isPlayerProtected()) {
      startReturn(guard);
      return;
    }
    facePlayer(guard, player);
    const dx = player.x - guard.container.x;
    const dy = player.y - guard.container.y;
    const distance = Math.hypot(dx, dy);
    const step = GUARD.chaseSpeed * dt;
    if (distance <= step) {
      guard.container.position.set(player.x, player.y);
    } else {
      guard.container.position.set(
        guard.container.x + (dx / distance) * step,
        guard.container.y + (dy / distance) * step,
      );
    }
    const hitLimit = clampToChaseArea(guard);
    const touching =
      Math.hypot(
        player.x - guard.container.x,
        player.y - guard.container.y,
      ) <= GUARD.touchDistance;
    if (touching) {
      deps.eggSystem.dropCarriedEggs(GUARD.touchEggs, {
        x: player.x,
        y: player.y,
      });
      guard.closeRemaining = GUARD.closeDuration;
      startReturn(guard);
      return;
    }
    if (hitLimit) startReturn(guard);
  }

  function updateReturn(guard: Guard, dt: number) {
    if (guard.closeRemaining > 0) {
      guard.closeRemaining = Math.max(0, guard.closeRemaining - dt);
      return;
    }
    const fromPostX = guard.container.x - guard.post.x;
    const fromPostY = guard.container.y - guard.post.y;
    const distance = Math.hypot(fromPostX, fromPostY);
    const radialX = distance > 1e-6 ? fromPostX / distance : Math.cos(guard.orbitAngle);
    const radialY = distance > 1e-6 ? fromPostY / distance : Math.sin(guard.orbitAngle);
    const targetX = guard.post.x + radialX * GUARD.patrolRadius;
    const targetY = guard.post.y + radialY * GUARD.patrolRadius;
    const dx = targetX - guard.container.x;
    const dy = targetY - guard.container.y;
    const gap = Math.hypot(dx, dy);
    const step = GUARD.patrolSpeed * dt;
    if (gap <= step || gap <= 0.001) {
      guard.container.position.set(targetX, targetY);
      resumePatrol(guard);
      return;
    }
    guard.container.position.set(
      guard.container.x + (dx / gap) * step,
      guard.container.y + (dy / gap) * step,
    );
    guard.facing = Math.atan2(dy, dx);
  }

  function updateGuard(
    guard: Guard,
    dt: number,
    player: Point,
    rivalChasing: boolean,
  ) {
    switch (guard.phase) {
      case "patrol":
        updatePatrol(guard, dt, player, rivalChasing);
        break;
      case "warn":
        updateWarn(guard, dt, player, rivalChasing);
        break;
      case "chase":
        updateChase(guard, dt, player);
        break;
      case "return":
        updateReturn(guard, dt);
        break;
    }
  }

  function updatePostEggs(guard: Guard, dt: number, player: Point) {
    const playerFar =
      Math.hypot(player.x - guard.post.x, player.y - guard.post.y) >=
      GUARD.postEggRespawnMinPlayerDistance;
    for (let index = 0; index < guard.eggs.length; index += 1) {
      const egg = guard.eggs[index];
      if (egg && egg.parent === deps.eggLayer) {
        guard.respawnElapsed[index] = 0;
        continue;
      }
      guard.eggs[index] = null;
      if (!playerFar) continue;
      guard.respawnElapsed[index] += dt;
      if (guard.respawnElapsed[index] >= GUARD.postEggRespawnTime) {
        spawnPostEgg(guard, index);
      }
    }
  }

  function update(dt: number, rivalChasing = false) {
    const desired = desiredCount();
    const time = deps.getTime();
    if (guards.length < desired && (retryAt === null || time >= retryAt)) {
      while (guards.length < desired) {
        const post = findPost(deps, guards.map((guard) => guard.post));
        if (!post) break;
        guards.push(createGuard(post));
      }
      retryAt = guards.length < desired ? time + GUARD.spawnRetryInterval : null;
    }
    while (guards.length > desired) {
      const removed = guards.pop();
      if (removed) removeGuard(removed);
    }
    const player = deps.getPlayerPosition();
    for (const guard of guards) {
      const { x, y } = guard.container.position;
      updateGuard(guard, dt, player, rivalChasing);
      updatePostEggs(guard, dt, player);
      guard.view.update(dt, {
        phase: guard.phase,
        closeRemaining: guard.closeRemaining,
        facing: guard.facing,
        time,
        movement: { x: guard.container.x - x, y: guard.container.y - y },
        toPlayer: { x: player.x - guard.container.x, y: player.y - guard.container.y },
      });
    }
  }

  function isEngaged() {
    return guards.some(
      (guard) => guard.phase === "warn" || guard.phase === "chase",
    );
  }

  function clear() {
    for (const guard of guards.splice(0)) removeGuard(guard);
    retryAt = null;
  }

  function resetForScene() {
    clear();
  }

  function getPosedShadows(drop: number) {
    return guards.flatMap((guard) => guard.view.getShadow(drop) ?? []);
  }

  return { guards, update, isEngaged, getPosedShadows, clear, resetForScene };
}
