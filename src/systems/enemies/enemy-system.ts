import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { OPENING_CHASE, PLAYABLE_BOUNDS, FOLLOW_DISTANCE } from "../../config/game-config";
import { canRivalBecomeKing, RIVAL_SETTINGS, RIVAL_STAGES, type RivalStage } from "../../config/rival-stages";
import type { CampaignWorld, Creature } from "../../config/world-creatures";
import type { Point } from "../../game/types";
import type { WorldRivalLayout } from "../../levels/world-level-design";
import { getRivalStage } from "./rival-stages";
import { createRivalView } from "./rival-view";

const CLOUD_SIZE_MULTIPLIER = 1.15;
const ENEMY_ART_SIZE_MULTIPLIER = 1.25;
const NEST_ART_SIZE_MULTIPLIER = 1.15;
const ENEMY_CLOUD_Y = 6;
const ENEMY_WITH_CLOUD_Y = -36;
const ENEMY_WITHOUT_CLOUD_Y = -12;

export type Enemy = {
  container: Container;
  body: Graphics;
  eyes: Graphics;
  art: Sprite;
  crown: Graphics;
  cloud: Sprite;
  view: ReturnType<typeof createRivalView>;
  eggs: Container[];
  target: Container | null;
  interestTarget: Point | null;
  stage: RivalStage;
  growthGlow: Graphics;
  growthElapsed: number | null;
  homeBase: Container;
  dazedUntil: number;
  collected: number;
  depositing: boolean;
};

type EnemyDepositAnimation = { enemy: Enemy; eggs: Container[]; elapsed: number };

export type EnemyEggApi = {
  eggs: Container[];
  carriedEggs: Container[];
  isDroppedEgg: (egg: Container) => boolean;
  isPlayerProtected: () => boolean;
  spawnEgg: (position: Point, stageIndex: number) => Container;
  getEggData: (egg: Container) => {
    type: "NORMAL" | "COIN";
    source: "WORLD" | "CLUSTER" | "FUGITIVE" | "FUGITIVE_JACKPOT" | "GOLD_MINE" | "GUARD_POST";
  };
  addCarriedEgg: (egg: Container) => void;
  takeCarriedEggs: (predicate: (egg: Container) => boolean) => Container[];
  takeAllCarriedEggs: () => Container[];
  releaseEgg: (egg: Container) => void;
  setEggWorldSpriteScale: (egg: Container) => void;
};

export type EnemySystemDependencies = {
  world: Container;
  eggLayer: Container;
  eggSystem: EnemyEggApi;
  enemyFrames: Texture[];
  enemyNestFrames: Texture[];
  playerCloudTexture: Texture;
  label: (content: string, size?: number, color?: number) => import("pixi.js").Text;
  getPlayerPosition: () => Point;
  getTime: () => number;
  getCarriedEggScale: () => number;
  getPlayerEvolution: () => number;
  getRivalWorld: () => CampaignWorld | undefined;
  getRivals: (world: CampaignWorld) => readonly Creature[];
  onRivalGrowth: (position: Point) => void;
  getWorldInterest?: (enemyPosition: Point) => {
    position: Point;
    strength: number;
    radius: number;
    type: string;
  } | null;
  onRedIntroSteal: () => void;
  onPlayerRobbed: (thief: Enemy) => void;
  onEnemyCollectedEgg: () => void;
  onPlayerCarriedCountChanged: (count: number) => void;
  isGuardEngaged?: () => boolean;
  getRivalLayout?: () => WorldRivalLayout;
  getRivalVisuals?: () => EnemyVisualSet;
};

export type EnemyVisualSet = {
  enemyFrames: Texture[];
  enemyNestFrames: Texture[];
  preserveAspectRatio?: boolean;
  nestSize?: number;
  hideCloud?: boolean;
  cloudTextures?: readonly (Texture | null)[];
};

export function createEnemySystem(deps: EnemySystemDependencies) {
  const isEnemyCollectibleEgg = (egg: Container) => {
    if (deps.eggSystem.isDroppedEgg(egg)) return false;
    const data = deps.eggSystem.getEggData(egg);
    // Only the regular egg layer is eligible for rivals. The explicit
    // source guard keeps the fugitive/event payout and guard post paths isolated.
    return (data.type === "NORMAL" || data.type === "COIN") &&
      data.source !== "FUGITIVE" && data.source !== "GUARD_POST";
  };

  const legacyNestArtSize = 887 * 0.26 * NEST_ART_SIZE_MULTIPLIER;

  function setNestArtSize(nestArt: Sprite, nestSize?: number) {
    if (nestSize !== undefined) {
      nestArt.setSize(nestSize, nestSize);
      return;
    }
    const maxSize = legacyNestArtSize;
    const scale = Math.min(maxSize / Math.max(1, nestArt.texture.width), maxSize / Math.max(1, nestArt.texture.height));
    nestArt.scale.set(scale);
  }

  function setEnemyArtSize(art: Sprite, preserveAspectRatio: boolean) {
    if (!preserveAspectRatio) {
      art.width = 112 * ENEMY_ART_SIZE_MULTIPLIER;
      art.height = 112 * ENEMY_ART_SIZE_MULTIPLIER;
      return;
    }
    const maxSize = 112 * ENEMY_ART_SIZE_MULTIPLIER;
    const scale = Math.min(maxSize / Math.max(1, art.texture.width), maxSize / Math.max(1, art.texture.height));
    art.scale.set(scale);
  }

  function createEnemyBase(position: Point, artTexture: Texture, nestSize?: number) {
    const enemyBase = new Container();
    enemyBase.position.set(position.x, position.y);
    enemyBase.visible = false;
    const nestArt = new Sprite(artTexture);
    nestArt.anchor.set(0.5);
    setNestArtSize(nestArt, nestSize);
    enemyBase.addChild(nestArt);
    deps.world.addChild(enemyBase);
    return { node: enemyBase, sprite: nestArt };
  }

  function createEnemy(position: Point, index: number, homeBase: Container, artTexture: Texture, preserveAspectRatio: boolean, hideCloud: boolean, cloudTexture: Texture): Enemy {
    const container = new Container();
    container.position.set(position.x, position.y);
    const color = index === 0 ? 0xff6f78 : 0x9c7dff;
    const body = new Graphics()
      .circle(0, 0, 42)
      .fill(color)
      .circle(0, 0, 29)
      .fill({ color: 0xffffff, alpha: 0.14 });
    const eyes = new Graphics()
      .ellipse(-13, -7, 6, 10)
      .fill(0x18263b)
      .ellipse(13, -7, 6, 10)
      .fill(0x18263b);
    const cloud = new Sprite(cloudTexture);
    cloud.anchor.set(0.5);
    cloud.position.set(0, ENEMY_CLOUD_Y);
    cloud.width = 124 * CLOUD_SIZE_MULTIPLIER;
    cloud.height = 62 * CLOUD_SIZE_MULTIPLIER;
    cloud.tint = color === 0xff6f78 ? 0xff9c9c : 0xd7b8ff;
    cloud.visible = !hideCloud;
    const art = new Sprite(artTexture);
    art.anchor.set(0.5);
    art.position.set(0, cloud.visible ? ENEMY_WITH_CLOUD_Y : ENEMY_WITHOUT_CLOUD_Y);
    setEnemyArtSize(art, preserveAspectRatio);
    body.visible = false;
    eyes.visible = false;
    const growthGlow = new Graphics()
      .circle(0, -26, 94).fill({ color: 0xffe88a, alpha: 0.26 })
      .circle(0, -26, 78).stroke({ color: 0xfff4b4, width: 5 });
    growthGlow.alpha = 0;
    const crown = new Graphics()
      .poly([-25, -22, -12, -12, 0, -29, 12, -12, 25, -22, 19, 0, -19, 0])
      .fill(0xffd54a)
      .stroke({ color: 0x75400e, width: 3 });
    crown.visible = false;
    container.addChild(growthGlow, cloud, art, body, eyes, crown);
    deps.world.addChild(container);
    container.visible = false;
    return {
      container, body, eyes, art, crown, cloud, eggs: [], target: null, interestTarget: null,
      view: createRivalView({ container, art, cloud, crown }, index, deps.getRivals),
      stage: getRivalStage("hatchling", deps.getPlayerEvolution(), 0),
      growthGlow, growthElapsed: null, homeBase, dazedUntil: 0, collected: 0, depositing: false,
    };
  }

  const rivalLayout = deps.getRivalLayout?.() ?? {
    bases: [{ x: 2200, y: 850 }, { x: 4700, y: -1500 }],
    enemies: [{ x: 2200, y: 850 }, { x: 4400, y: -1200 }],
  };
  const initialVisuals: EnemyVisualSet = deps.getRivalVisuals?.() ?? {
    enemyFrames: deps.enemyFrames,
    enemyNestFrames: deps.enemyNestFrames,
    nestSize: legacyNestArtSize,
  };
  const nests = rivalLayout.bases.map((position, index) =>
    createEnemyBase(
      position,
      initialVisuals.enemyNestFrames[index % initialVisuals.enemyNestFrames.length],
      initialVisuals.nestSize,
    ),
  );
  const enemyBases = nests.map(({ node }) => node);
  const nestSprites = nests.map(({ sprite }) => sprite);
  const enemies: Enemy[] = rivalLayout.enemies.map((position, index) =>
    createEnemy(
      position,
      index,
      enemyBases[Math.min(index, enemyBases.length - 1)],
      initialVisuals.enemyFrames[index % initialVisuals.enemyFrames.length],
      Boolean(initialVisuals.preserveAspectRatio),
      initialVisuals.cloudTextures
        ? Boolean(initialVisuals.cloudTextures[index])
        : !Boolean(initialVisuals.hideCloud),
      initialVisuals.cloudTextures?.[index] ?? deps.playerCloudTexture,
    ),
  );
  const enemyDepositAnimations: EnemyDepositAnimation[] = [];
  let baseVisualScale = 1;

  function applyVisualScale(enemy: Enemy) {
    enemy.container.scale.set(baseVisualScale * RIVAL_STAGES[enemy.stage].scale);
    enemy.view.syncScale(enemy.stage);
  }

  function updateVisuals(visuals: EnemyVisualSet) {
    const preserveAspectRatio = Boolean(visuals.preserveAspectRatio);
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      enemy.art.texture = visuals.enemyFrames[i % visuals.enemyFrames.length];
      setEnemyArtSize(enemy.art, preserveAspectRatio);
      if (visuals.cloudTextures) {
        const cloudTexture = visuals.cloudTextures[i] ?? deps.playerCloudTexture;
        enemy.cloud.texture = cloudTexture;
      } else {
        enemy.cloud.texture = deps.playerCloudTexture;
      }
      enemy.cloud.y = ENEMY_CLOUD_Y;
      const showCloud = visuals.cloudTextures ? Boolean(visuals.cloudTextures[i]) : !visuals.hideCloud;
      enemy.art.y = showCloud ? ENEMY_WITH_CLOUD_Y : ENEMY_WITHOUT_CLOUD_Y;
      enemy.view.setLegacyCloudVisible(showCloud);
      const nestArt = nestSprites[i];
      if (nestArt) {
        nestArt.texture = visuals.enemyNestFrames[i % visuals.enemyNestFrames.length];
        setNestArtSize(nestArt, visuals.nestSize);
      }
    }
  }

  function updateVisibility(rivalsActive: boolean) {
    const worldId = rivalsActive ? deps.getRivalWorld() : undefined;
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      enemy.container.visible = rivalsActive;
      enemy.view.refresh(worldId, enemy.stage);
      enemyBases[i].visible = rivalsActive;
    }
  }

  function getNextStage(enemy: Enemy) {
    return getRivalStage(enemy.stage, deps.getPlayerEvolution(), enemy.collected, canRivalBecomeKing(enemies.indexOf(enemy)));
  }

  function isReturningToBecomeKing(enemy: Enemy) {
    return enemy.stage !== "king" && getNextStage(enemy) === "king";
  }

  function canChase(enemy: Enemy) {
    return !enemy.depositing && deps.getTime() >= enemy.dazedUntil &&
      !isReturningToBecomeKing(enemy) && !deps.isGuardEngaged?.();
  }

  function moveToward(enemy: Enemy, destination: Point, step: number) {
    const dx = destination.x - enemy.container.x;
    const dy = destination.y - enemy.container.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= step) {
      enemy.container.position.copyFrom(destination);
      return true;
    }
    enemy.container.x += dx * step / distance;
    enemy.container.y += dy * step / distance;
    return false;
  }

  function patrolDestination(enemy: Enemy) {
    const { x, y } = enemy.homeBase.position;
    const angle = Math.atan2(enemy.container.y - y, enemy.container.x - x) + RIVAL_SETTINGS.kingPatrolLookahead;
    const radius = RIVAL_SETTINGS.kingPatrolRadius;
    return {
      x: Math.max(PLAYABLE_BOUNDS.left, Math.min(PLAYABLE_BOUNDS.right, x + radius * Math.cos(angle))),
      y: Math.max(PLAYABLE_BOUNDS.top, Math.min(PLAYABLE_BOUNDS.bottom, y + radius * Math.sin(angle))),
    };
  }

  function beginDelivery(enemy: Enemy) {
    enemy.depositing = true;
    if (enemy.eggs.length === 0) {
      finishDelivery(enemy, 0);
      return;
    }
    enemyDepositAnimations.push({ enemy, eggs: enemy.eggs.splice(0), elapsed: 0 });
  }

  function updateEnemy(
    enemy: Enemy,
    dt: number,
    chasingPlayer: boolean,
    openingChase: boolean,
  ) {
    if (enemy.depositing) return;
    const { capacity, speed } = RIVAL_STAGES[enemy.stage];
    if (isReturningToBecomeKing(enemy)) {
      enemy.target = null;
      enemy.interestTarget = null;
      if (moveToward(enemy, enemy.homeBase.position, speed * dt)) beginDelivery(enemy);
      else updateEggQueue(enemy, dt);
      return;
    }
    if (enemy.stage === "king") {
      moveToward(enemy, chasingPlayer ? deps.getPlayerPosition() : patrolDestination(enemy), speed * dt);
      updateEggQueue(enemy, dt);
      return;
    }
    // A hidden player immediately cancels the chase. Do not keep an old egg
    // target selected while pursuing, otherwise the rival can continue along
    // the direction where the player disappeared.
    if (chasingPlayer) enemy.target = null;
    if (chasingPlayer) enemy.interestTarget = null;
    if (!chasingPlayer) enemy.interestTarget = null;
    if (enemy.eggs.length >= capacity) enemy.target = null;
    if (!chasingPlayer && enemy.eggs.length < capacity) {
      let nearestDistance = enemy.target &&
        enemy.target.visible &&
        enemy.target.parent === deps.eggLayer &&
        isEnemyCollectibleEgg(enemy.target)
        ? Math.hypot(enemy.container.x - enemy.target.x, enemy.container.y - enemy.target.y)
        : Infinity;
      if (nearestDistance === Infinity) enemy.target = null;
      if (!enemy.target) {
        let closestEgg: Container | null = null;

        for (const egg of deps.eggSystem.eggs) {
          if (!egg.visible || egg.parent !== deps.eggLayer) continue;
          // Rivals can still collect regular and coin eggs, but never the
          // fugitive/event egg. Special power-ups live in another layer.
          if (!isEnemyCollectibleEgg(egg)) continue;
          const candidateDistance = Math.hypot(enemy.container.x - egg.x, enemy.container.y - egg.y);
          if (candidateDistance < nearestDistance) {
            nearestDistance = candidateDistance;
            closestEgg = egg;
          }
        }
        enemy.target = closestEgg;
      }
      const interest = deps.getWorldInterest?.({
        x: enemy.container.x,
        y: enemy.container.y,
      });
      if (
        interest &&
        Math.hypot(
          interest.position.x - enemy.container.x,
          interest.position.y - enemy.container.y,
        ) <= interest.radius
      ) {
        const interestPriority = interest.strength * 700;
        if (!enemy.target || nearestDistance > interestPriority) {
          enemy.target = null;
          enemy.interestTarget = { ...interest.position };
        } else {
          enemy.interestTarget = null;
        }
      } else {
        enemy.interestTarget = null;
      }
    }
    const destination = chasingPlayer
      ? deps.getPlayerPosition()
      : enemy.eggs.length >= capacity
        ? enemy.homeBase.position
        : enemy.target?.position ?? enemy.interestTarget;
    if (destination) {
      const dx = destination.x - enemy.container.x;
      const dy = destination.y - enemy.container.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      // The opening chase is faster than the regular rival speed, so it reads
      // as a threat. Once it ends, the enemy returns to its regular speed.
      const movementSpeed = openingChase ? OPENING_CHASE.speed : speed;
      enemy.container.x += (dx / d) * movementSpeed * dt;
      enemy.container.y += (dy / d) * movementSpeed * dt;
    }
    enemy.container.x = Math.max(PLAYABLE_BOUNDS.left, Math.min(PLAYABLE_BOUNDS.right, enemy.container.x));
    enemy.container.y = Math.max(PLAYABLE_BOUNDS.top, Math.min(PLAYABLE_BOUNDS.bottom, enemy.container.y));
    if (
      enemy.target &&
      enemy.target.parent === deps.eggLayer &&
      isEnemyCollectibleEgg(enemy.target) &&
      Math.hypot(enemy.container.x - enemy.target.x, enemy.target.y - enemy.container.y) < 72
    ) {
      const egg = enemy.target;
      deps.eggLayer.removeChild(egg);
      egg.scale.set(deps.getCarriedEggScale() * 0.84);
      enemy.eggs.push(egg);
      deps.onEnemyCollectedEgg();
      enemy.target = null;
      deps.world.addChildAt(egg, deps.world.getChildIndex(enemy.container));
    }
    if (enemy.eggs.length > 0 && Math.hypot(enemy.container.x - enemy.homeBase.x, enemy.container.y - enemy.homeBase.y) < 125) {
      beginDelivery(enemy);
    }
    updateEggQueue(enemy, dt);
  }

  function updateEggQueue(enemy: Enemy, dt: number) {
    for (let i = 0; i < enemy.eggs.length; i += 1) {
      const egg = enemy.eggs[i];
      const leader = i === 0 ? enemy.container : enemy.eggs[i - 1];
      const dx = leader.x - egg.x;
      const dy = leader.y - egg.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      if (d > FOLLOW_DISTANCE) {
        const ratio = (d - FOLLOW_DISTANCE) / d;
        egg.x += dx * ratio * Math.min(1, dt * 10);
        egg.y += dy * ratio * Math.min(1, dt * 10);
      }
    }
  }

  function updateAI(
    dt: number,
    activeChaser: Enemy | null,
    openingChaser: Enemy | null = null,
  ) {
    for (const enemy of enemies) {
      const { x, y } = enemy.container.position;
      const stage = enemy.stage;
      updateEnemy(
        enemy,
        dt,
        enemy === activeChaser,
        enemy === openingChaser,
      );
      const walking = !enemy.depositing && enemy.stage === stage && deps.getTime() >= enemy.dazedUntil;
      enemy.view.update(dt, walking ? enemy.container.x - x : 0, walking ? enemy.container.y - y : 0);
    }
  }

  function takeStolenEggs(enemy: Enemy) {
    if (enemy.stage === "king" || !RIVAL_SETTINGS.limitStolenEggsByStage) {
      return deps.eggSystem.takeCarriedEggs(isEnemyCollectibleEgg);
    }
    const room = RIVAL_STAGES[enemy.stage].capacity - enemy.eggs.length;
    if (room <= 0) return [];
    const tail = new Set(deps.eggSystem.carriedEggs.filter(isEnemyCollectibleEgg).slice(-room));
    return deps.eggSystem.takeCarriedEggs((egg) => tail.has(egg));
  }

  function resolveStealing() {
    let playerRecoveredEgg = false;
    const playerProtected = deps.eggSystem.isPlayerProtected();
    for (const enemy of enemies) {
      if (!playerProtected && enemy.growthElapsed === null && deps.getTime() >= enemy.dazedUntil && !isReturningToBecomeKing(enemy)) {
        const enemyNearPlayer =
          Math.hypot(
            enemy.container.x - deps.getPlayerPosition().x,
            enemy.container.y - deps.getPlayerPosition().y,
          ) < 72;
        const playerQueueEgg = deps.eggSystem.carriedEggs.find(
          (egg) =>
            isEnemyCollectibleEgg(egg) &&
            (enemyNearPlayer ||
              Math.hypot(enemy.container.x - egg.x, enemy.container.y - egg.y) < RIVAL_SETTINGS.eggRecoveryDistance)
        );
        const stolen = playerQueueEgg ? takeStolenEggs(enemy) : [];
        if (stolen.length > 0) {
          enemy.eggs.push(...stolen);
          deps.onPlayerCarriedCountChanged(deps.eggSystem.carriedEggs.length);
          deps.onPlayerRobbed(enemy);
          if (enemy === enemies[0]) deps.onRedIntroSteal();
        }
      }
      for (let i = enemy.eggs.length - 1; i >= 0; i -= 1) {
        if (Math.hypot(deps.getPlayerPosition().x - enemy.eggs[i].x, deps.getPlayerPosition().y - enemy.eggs[i].y) < RIVAL_SETTINGS.eggRecoveryDistance) {
          deps.eggSystem.addCarriedEgg(enemy.eggs.splice(i, 1)[0]);
          deps.onPlayerCarriedCountChanged(deps.eggSystem.carriedEggs.length);
          enemy.dazedUntil = deps.getTime() + RIVAL_SETTINGS.eggRecoveryDazeDuration;
          playerRecoveredEgg = true;
          break;
        }
      }
    }
    return playerRecoveredEgg;
  }

  function finishDelivery(enemy: Enemy, deliveredEggs: number) {
    enemy.collected += deliveredEggs;
    const nextStage = getNextStage(enemy);
    if (nextStage === enemy.stage) {
      enemy.depositing = false;
      return;
    }
    enemy.stage = nextStage;
    enemy.container.position.copyFrom(enemy.homeBase.position);
    enemy.growthElapsed = 0;
    applyVisualScale(enemy);
    enemy.view.refresh(enemy.container.visible ? deps.getRivalWorld() : undefined, nextStage);
    if (nextStage === "king") seedKingQueue(enemy);
    deps.onRivalGrowth(enemy.container.position);
  }

  function seedKingQueue(enemy: Enemy) {
    const { x, y } = enemy.container.position;
    const direction = x - PLAYABLE_BOUNDS.left > PLAYABLE_BOUNDS.right - x ? -1 : 1;
    for (let index = 1; index <= RIVAL_STAGES.king.capacity; index += 1) {
      const egg = deps.eggSystem.spawnEgg({ x: x + direction * index * FOLLOW_DISTANCE, y }, deps.getPlayerEvolution() - 1);
      egg.scale.set(deps.getCarriedEggScale() * 0.84);
      deps.world.addChildAt(egg, deps.world.getChildIndex(enemy.container));
      enemy.eggs.push(egg);
    }
  }

  function updateGrowth(enemy: Enemy, dt: number) {
    if (enemy.growthElapsed === null) return;
    enemy.growthElapsed += dt;
    const progress = Math.min(1, enemy.growthElapsed / RIVAL_SETTINGS.growthDuration);
    const jump = Math.sin(progress * Math.PI);
    enemy.container.pivot.y = jump * RIVAL_SETTINGS.growthJumpHeight;
    enemy.growthGlow.alpha = jump;
    if (progress === 1) {
      clearGrowth(enemy);
      enemy.depositing = false;
    }
  }

  function clearGrowth(enemy: Enemy) {
    enemy.growthElapsed = null;
    enemy.container.pivot.y = 0;
    enemy.growthGlow.alpha = 0;
  }

  function updateDeposits(dt: number) {
    for (const enemy of enemies) updateGrowth(enemy, dt);
    for (let i = enemyDepositAnimations.length - 1; i >= 0; i -= 1) {
      const animation = enemyDepositAnimations[i];
      animation.elapsed += dt;
      const depositDuration = 0.52;
      for (let eggIndex = 0; eggIndex < animation.eggs.length; eggIndex += 1) {
        const egg = animation.eggs[eggIndex];
        const progress = Math.max(0, Math.min(1, (animation.elapsed - eggIndex * 0.055) / depositDuration));
        const eased = 1 - (1 - progress) ** 3;
        egg.x += (animation.enemy.homeBase.x - egg.x) * Math.min(1, dt * 18) * eased;
        egg.y += (animation.enemy.homeBase.y - egg.y) * Math.min(1, dt * 18) * eased;
        egg.scale.set(0.67 * (1 - eased * 0.35));
      }
      if (animation.elapsed >= depositDuration + Math.max(0, animation.eggs.length - 1) * 0.055) {
        for (const egg of animation.eggs) deps.eggSystem.releaseEgg(egg);
        finishDelivery(animation.enemy, animation.eggs.length);
        enemyDepositAnimations.splice(i, 1);
      }
    }
  }

  function refreshVisualScales(progressionScale: number) {
    baseVisualScale = Math.min(1.16, 1 + (progressionScale - 1) * 0.3);
    for (const enemy of enemies) {
      applyVisualScale(enemy);
      for (const egg of enemy.eggs) {
        deps.eggSystem.setEggWorldSpriteScale(egg);
        egg.scale.set(deps.getCarriedEggScale() * 0.84);
      }
    }
  }

  function clear() {
    const pendingEggs = new Set<Container>();
    for (const enemy of enemies) {
      for (const egg of enemy.eggs) pendingEggs.add(egg);
      enemy.eggs.length = 0;
      enemy.target = null;
      enemy.interestTarget = null;
      enemy.depositing = false;
      clearGrowth(enemy);
      enemy.container.visible = false;
      enemy.view.reset();
    }
    for (const animation of enemyDepositAnimations) {
      for (const egg of animation.eggs) pendingEggs.add(egg);
    }
    enemyDepositAnimations.length = 0;
    for (const egg of pendingEggs) deps.eggSystem.releaseEgg(egg);
    for (const base of enemyBases) base.visible = false;
  }

  function resetForScene(layout = deps.getRivalLayout?.() ?? rivalLayout) {
    clear();
    updateVisuals(deps.getRivalVisuals?.() ?? {
      enemyFrames: deps.enemyFrames,
      enemyNestFrames: deps.enemyNestFrames,
      nestSize: legacyNestArtSize,
    });
    for (let i = 0; i < enemyBases.length; i += 1) {
      const position = layout.bases[i] ?? layout.bases[layout.bases.length - 1];
      if (!position) continue;
      enemyBases[i].position.set(position.x, position.y);
    }
    for (let i = 0; i < enemies.length; i += 1) {
      const position = layout.enemies[i] ?? layout.enemies[layout.enemies.length - 1];
      if (!position) continue;
      enemies[i].container.position.set(position.x, position.y);
      enemies[i].homeBase = enemyBases[Math.min(i, enemyBases.length - 1)];
      enemies[i].dazedUntil = 0;
      enemies[i].collected = 0;
      const enemy = enemies[i];
      enemy.stage = getRivalStage("hatchling", deps.getPlayerEvolution(), 0, canRivalBecomeKing(i));
      applyVisualScale(enemy);
      if (enemy.stage === "king") {
        enemy.container.position.copyFrom(enemy.homeBase.position);
        seedKingQueue(enemy);
      }
    }
  }

  return {
    enemies,
    enemyBases,
    nestSprites,
    updateVisibility,
    updateAI,
    canChase,
    resolveStealing,
    updateDeposits,
    getPosedShadows: (first: number, last: number) => enemies.flatMap((enemy) => {
      const shadow = enemy.view.getShadow(first, last);
      return shadow ? [shadow] : [];
    }),
    refreshVisualScales,
    clear,
    resetForScene,
  };
}
