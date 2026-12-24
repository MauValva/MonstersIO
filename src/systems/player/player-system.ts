import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { BASE_PLAYER_SPEED, PLAYABLE_BOUNDS, STAGES } from "../../config/game-config";
import type { CampaignWorld, Creature } from "../../config/world-creatures";
import { createPlayerCreature } from "./player-creature";

export type PlayerUpgrades = { speed: number; pickupRadius: number };

const CLOUD_SIZE_MULTIPLIER = 1.15;
const PLAYER_CLOUD_Y = 20;
const LOWERED_EVOLUTION_INDICES = new Set([3, 4, 5]);
const LOWERED_EVOLUTION_OFFSET = 12;

const INITIAL_PLAYER_UPGRADES: Readonly<PlayerUpgrades> = {
  speed: BASE_PLAYER_SPEED,
  pickupRadius: 92,
};

export type PlayerSystemDependencies = {
  world: Container;
  getFallbackTexture: () => Texture;
  cloudTexture: Texture;
  getStageIndex: () => number;
  getVisualScale?: () => number;
  getPlayerCreature: (world: CampaignWorld | null) => Creature | undefined,
  getWorld: () => CampaignWorld | null;
  getSpeedMultiplier?: () => number;
  getPickupRangeMultiplier?: () => number;
};

export function createPlayerSystem(deps: PlayerSystemDependencies) {
  const player = new Container();
  player.position.set(3000, 3300);
  const playerCloud = new Sprite(deps.cloudTexture);
  playerCloud.anchor.set(0.5);
  const playerEvolution = new Sprite(deps.getFallbackTexture());
  playerEvolution.anchor.set(0.5);
  const pickupIndicator = new Graphics();
  player.addChild(pickupIndicator, playerCloud, playerEvolution);
  deps.world.addChild(player);
  let legacyCloudVisible = false;
  const creature = createPlayerCreature(player, deps.getWorld, deps.getPlayerCreature, deps.getStageIndex, (active) => {
    playerEvolution.visible = !active;
    playerCloud.visible = !active && legacyCloudVisible;
    if (active) player.rotation = 0;
  });

  function getVisualGroundGlobalPosition() {
    return player.toGlobal(
      deps.getWorld() === "grass-world" && !creature.isVisible() ? playerCloud.position : { x: 0, y: 0 },
    );
  }

  const upgrades: PlayerUpgrades = { ...INITIAL_PLAYER_UPGRADES };
  const getSpeedMultiplier = () => deps.getSpeedMultiplier?.() ?? 1;
  const getPickupRangeMultiplier = () => deps.getPickupRangeMultiplier?.() ?? 1;
  let displayedPickupRange = upgrades.pickupRadius * getPickupRangeMultiplier();
  let pickupRangeTarget = displayedPickupRange;
  let pickupRangeTransitionElapsed = 1;
  let pickupRangeTransitionDuration = 0.26;
  let pickupRangeTransitionFrom = displayedPickupRange;
  let pickupRangePulse = 0;

  function getFinalPickupRange() {
    return upgrades.pickupRadius * getPickupRangeMultiplier();
  }

  function drawPickupIndicator(pickupRange: number) {
    pickupIndicator.clear();
    const rangeActive = getPickupRangeMultiplier() > 1.01;
    if (rangeActive) {
      pickupIndicator.circle(0, 0, pickupRange).stroke({
        color: 0xffffff,
        alpha: Math.min(1, 0.86 + pickupRangePulse * 0.14),
        width: 4.5,
      });
      pickupIndicator.alpha = 1;
      return;
    }
    const segments = 36;
    for (let i = 0; i < segments; i += 2) {
      const start = (i / segments) * Math.PI * 2;
      const end = ((i + 1) / segments) * Math.PI * 2;
      pickupIndicator.moveTo(
        Math.cos(start) * pickupRange,
        Math.sin(start) * pickupRange,
      );
      pickupIndicator.arc(0, 0, pickupRange, start, end).stroke({
        color: 0xffffd2,
        alpha: Math.min(1, 0.72 + pickupRangePulse * 0.28),
        width: 3.5,
      });
    }
    pickupIndicator.alpha = 1;
  }

  function beginPickupRangeTransition(duration = 0.26) {
    const target = getFinalPickupRange();
    if (Math.abs(target - pickupRangeTarget) < 0.01) return;
    pickupRangeTransitionFrom = displayedPickupRange;
    pickupRangeTarget = target;
    pickupRangeTransitionElapsed = 0;
    pickupRangeTransitionDuration = duration;
  }

  function redraw() {
    const stageIndex = deps.getStageIndex();
    const stageScale = getStageScale(stageIndex);
    playerEvolution.texture = deps.getFallbackTexture();
    playerEvolution.scale.set(1);
    legacyCloudVisible = deps.getWorld() === "grass-world" && stageIndex !== 3 && stageIndex < 7;
    playerCloud.visible = legacyCloudVisible && !creature.isVisible();
    playerCloud.width = 118 * CLOUD_SIZE_MULTIPLIER * stageScale;
    playerCloud.height = 59 * CLOUD_SIZE_MULTIPLIER * stageScale;
    playerCloud.y = getGrassCloudY(stageIndex, stageScale);
    player.scale.set(1);
    beginPickupRangeTransition();
    drawPickupIndicator(displayedPickupRange);
    creature.refresh();
  }

  function updatePickupRangeIndicator(dt: number) {
    const target = getFinalPickupRange();
    if (Math.abs(target - pickupRangeTarget) >= 0.01) {
      pickupRangeTransitionFrom = displayedPickupRange;
      pickupRangeTarget = target;
      pickupRangeTransitionElapsed = 0;
      pickupRangeTransitionDuration =
        target > displayedPickupRange ? 0.26 : 0.3;
    }
    if (pickupRangeTransitionElapsed < 1) {
      pickupRangeTransitionElapsed = Math.min(
        1,
        pickupRangeTransitionElapsed + dt / pickupRangeTransitionDuration,
      );
      const progress = pickupRangeTransitionElapsed;
      const eased = 1 - (1 - progress) ** 3;
      displayedPickupRange =
        pickupRangeTransitionFrom +
        (pickupRangeTarget - pickupRangeTransitionFrom) * eased;
    }
    pickupRangePulse = Math.max(0, pickupRangePulse - dt * 4.5);
    drawPickupIndicator(displayedPickupRange);
  }

  function pulsePickupRangeIndicator() {
    pickupRangePulse = 1;
  }

  function resetForNewWorld() {
    upgrades.speed = INITIAL_PLAYER_UPGRADES.speed;
    upgrades.pickupRadius = INITIAL_PLAYER_UPGRADES.pickupRadius;
    displayedPickupRange = getFinalPickupRange();
    pickupRangeTarget = displayedPickupRange;
    pickupRangeTransitionFrom = displayedPickupRange;
    pickupRangeTransitionElapsed = 1;
    pickupRangePulse = 0;
    player.rotation = 0;
  }

  function move(inputX: number, inputY: number, dt: number, blocked: boolean) {
    const startX = player.x;
    const startY = player.y;
    if (!blocked) {
      player.x += inputX * upgrades.speed * getSpeedMultiplier() * dt;
      player.y += inputY * upgrades.speed * getSpeedMultiplier() * dt;
    }
    player.x = Math.max(
      PLAYABLE_BOUNDS.left,
      Math.min(PLAYABLE_BOUNDS.right, player.x),
    );
    player.y = Math.max(
      PLAYABLE_BOUNDS.top,
      Math.min(PLAYABLE_BOUNDS.bottom, player.y),
    );
    creature.update(dt, blocked ? 0 : player.x - startX, blocked ? 0 : player.y - startY);
  }

  function getStageScale(stageIndex: number) {
    return deps.getVisualScale?.() ?? STAGES[Math.min(stageIndex, STAGES.length - 1)].scale;
  }

  function getGrassCloudY(stageIndex: number, stageScale: number) {
    const offset = LOWERED_EVOLUTION_INDICES.has(stageIndex) ? LOWERED_EVOLUTION_OFFSET : 0;
    return (legacyCloudVisible ? PLAYER_CLOUD_Y : 52) * stageScale + offset;
  }

  function updateIdleVisual(time: number, moving: boolean, evolving: boolean, inputMagnitude: number) {
    if (creature.isVisible() || deps.getWorld() !== "grass-world") return;
    const stageIndex = deps.getStageIndex();
    const idleFloat = !moving && !evolving ? Math.sin(time * 3.2) * 5 : 0;
    playerCloud.y = getGrassCloudY(stageIndex, getStageScale(stageIndex)) + idleFloat * 0.35;
    player.rotation = Math.sin(time * 8) * 0.035 * Math.min(1, inputMagnitude);
  }

  return {
    player,
    playerEvolution,
    playerCloud,
    pickupIndicator,
    upgrades,
    redraw,
    move,
    updateIdleVisual,
    getVisualGroundGlobalPosition,
    getPosedShadow: creature.getShadow,
    getCreatureResources: creature.getResources,
    preloadCreature: creature.preload,
    whenCreatureReady: creature.whenReady,
    updatePickupRangeIndicator,
    pulsePickupRangeIndicator,
    resetForNewWorld,
    getFinalPickupRange,
  };
}
