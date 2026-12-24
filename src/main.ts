import "./style.css";
import { poki } from "./platform/poki";
import { GAME_ASSETS, PLAYER_CREATURE_EVOLUTIONS, SLIME_DIRECTORY } from "./assets";
import { createSceneAssetRegistry } from "./assets/scene-asset-registry";
import type { Creature } from "./config/world-creatures";
import { createCreatureFallback } from "./systems/creatures/creature-fallback";
import { creaturePoseId, SHARED_ASSET_MANIFEST } from "./assets/shared-assets";
import { gridTextures } from "./art-textures";
import { createUpgradeAssetLoader } from "./upgrade-assets";
import { createLevelManager } from "./levels/level-manager";
import { shouldOpenCreatureChoice, CREATURE_MENU_DELAY, CREATURE_MENU_RETRY_MS } from "./game/creature-choice";
import { openCreatureMenu, preloadCreatureMenu } from "./ui/creature-menu";
import { createChoicePreload } from "./systems/creatures/choice-preload";
import { loadAnimatedCreature } from "./systems/creatures/animated-creature";
import { createCreatureSelection } from "./game/creature-selection";
import { REGISTERED_WORLD_IDS, type LevelId } from "./levels/level-types";
import { createSceneRuntime } from "./levels/scene-runtime";
import { createGameSession } from "./game/game-session";
import { createSceneEventBus, type SceneContext } from "./game/scene-context";
import { loadGameSave, normalizeWorldSave, saveGameState } from "./game/save-game";
import { createMilestoneTracker, inferMilestones } from "./game/milestones";
import {
  CAMPAIGN_CONFIG,
  DEFAULT_ASSET_WORLD,
  DEFAULT_PLAYER_CLOUD,
  TEST_INITIAL_WORLD,
  WORLD_LEVELS,
} from "./config/campaign-config";
import { CampaignManager } from "./campaign/campaign-manager";
import {
  CREATURE_CHOICE_EGGS,
  getWorldEvolutionConfig,
} from "./config/world-evolution-config";
import { createEggSystem } from "./systems/eggs/egg-system";
import { layRestoredTrail } from "./systems/eggs/restored-trail";
import { createStackVisualController } from "./systems/eggs/stack-visual-controller";
import { createSessionTelemetry } from "./systems/pacing/session-telemetry";
import { createEnemySystem } from "./systems/enemies/enemy-system";
import { createGuardSystem } from "./systems/enemies/guard-system";
import {
  createPlayerSystem,
  type PlayerUpgrades,
} from "./systems/player/player-system";
import { createPlayerCreaturePoses, renderPose } from "./systems/player/player-creature-pose";
import { createProgressionSystem } from "./systems/progression/progression-system";
import {
  createPacingDirector,
  type PacingDecision,
  type PacingState,
} from "./systems/pacing/pacing-director";
import type { Point } from "./game/types";
import {
  BASE_PLAYER_SPEED,
  CAMERA_ZOOM,
  DEPOSIT_FEEDBACK,
  DEBUG_OPEN_UPGRADE_MENU,
  EGG_SPAWN_CONFIG,
  EGG_PICKUP_FEEDBACK,
  GOLD_MINE_CONFIG,
  PLAYER_CREATURE_LOAD_TIMEOUT_MS,
  FUGITIVE_EGG_CONFIG,
  FUGITIVE_RAINBOW_COLORS,
  NEAR_LEVEL_UP_OPPORTUNITY,
  PACING_DIRECTOR_CONFIG,
  PLAYABLE_BOUNDS,
  POST_EVOLUTION_OPPORTUNITY,
  OPENING_CHASE,
  GUIDANCE_CONFIG,
  SESSION_PACING_CONFIG,
  SPECIAL_EGG_CONFIG,
  UPGRADE_CONFIG,
  WORLD,
} from "./config/game-config";
import { RIVAL_SETTINGS, RIVAL_STAGES } from "./config/rival-stages";
import {
  createZoneRuntime,
  getAvailableZones,
  reserveZone,
  weightedPick,
} from "./systems/pacing/opportunity-spawn-zones";
import {
  createPowerUpManager,
  SpecialEggType,
} from "./systems/powerups/power-up-system";
import { createSpecialEggSystem } from "./systems/powerups/special-egg-system";
import { createFugitiveEggSystem } from "./systems/events/fugitive-egg-system";
import {
  chooseGuideTarget,
  type GuideCandidates,
  type GuideTargetType,
} from "./systems/guidance/guide-target";
import { WORLD_GUIDANCE_CONFIG } from "./config/world-guidance-config";
import { shouldGuideNest } from "./systems/progression/level-progress";
import { createLevelProgressIndicator } from "./systems/progression/level-progress-indicator";
import { findFreePlace } from "./systems/guidance/free-place";
import { DirectionalArrowTrail } from "./systems/guidance/directional-arrow-trail";
import type { TutorialTarget } from "./config/scene-tutorial-config";
import { createActorShadows } from "./world/actor-shadows";
import {
  createMineWarning,
  createUpgradeBase,
  createWorldObjects,
  createWorldSign,
} from "./world/world-objects";
import { IMAGE_SCALE, SHADOW_DROP } from "./world/world-scenery";
import { createTutorialSystem } from "./systems/tutorial/tutorial-system";
import {
  createGoldMineSystem,
  type GoldMinePayout,
  type GoldMineInterest,
} from "./systems/events/gold-mine-system";
import {
  getLogicalRegion,
  getLogicalRegionBounds,
  isAllowedLogicalRegion,
} from "./config/level-design-config";
import {
  Application,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  TextStyle,
  Texture,
  TextureSource,
} from "pixi.js";

const app = new Application();
async function bootstrap() {
  const pokiReady = poki.init();
  // Poki restores the cloud gamesave through localStorage during init.
  // Wait before reading our save so a stale local value cannot win a race
  // against the platform restore.
  await pokiReady;
  await app.init({
    resizeTo: window,
    background: 0x122338,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio, 2),
  });
  document.querySelector("#game")!.appendChild(app.canvas);

  const world = new Container();
  const camera = new Container();
  const levelLayers = new Container();
  levelLayers.label = "level-layers";
  camera.addChild(world);
  app.stage.addChild(camera);

  const drawRounded = (
    color: number,
    width: number,
    height: number,
    radius = 18,
  ) => {
    const g = new Graphics();
    g.roundRect(-width / 2, -height / 2, width, height, radius).fill(color);
    return g;
  };

  function label(content: string, size = 18, color = 0xffffff) {
    return new Text({
      text: content,
      style: new TextStyle({
        fontFamily: "Arial",
        fontSize: size,
        fontWeight: "700",
        fill: color,
      }),
    });
  }

  /** A label drawn over the ground, outlined so it reads on light art too. */
  function worldLabel(content: string, size: number, color: number) {
    const text = label(content, size, color);
    text.style.stroke = { color: 0x1c2440, width: Math.max(3, size / 6), join: "round" };
    return text;
  }

  const savedGame = loadGameSave();
  const assetRegistry = createSceneAssetRegistry();
  const worldManifestLoads = new Map<LevelId, { pending: boolean; retryAfter: number }>();
  const defaultWorld = WORLD_LEVELS[DEFAULT_ASSET_WORLD].data;
  const initialWorldId = savedGame?.activeWorld ?? TEST_INITIAL_WORLD ?? CAMPAIGN_CONFIG.worldOrder[0];
  const initialWorld = WORLD_LEVELS[initialWorldId].data;
  await assetRegistry.loadManifests([
    SHARED_ASSET_MANIFEST,
    defaultWorld.manifest,
    ...(initialWorldId === DEFAULT_ASSET_WORLD ? [] : [initialWorld.manifest]),
  ]);
  const playerCloudTexture = assetRegistry.get(DEFAULT_PLAYER_CLOUD);
  const creatureFallbacks = new Map<Creature, Texture>();
  function getCreatureFallback(creature: Creature) {
    let texture = creatureFallbacks.get(creature);
    if (!texture) {
      texture = createCreatureFallback(assetRegistry.get(creaturePoseId(creature)));
      creatureFallbacks.set(creature, texture);
    }
    return texture;
  }

  function getPlayerFallback() {
    const creature = selection.player(levelManager.activeId);
    return creature ? getCreatureFallback(creature) : slimePose ?? Texture.EMPTY;
  }

  const eggTexture = assetRegistry.get("eggTexture");
  const hudTexture = assetRegistry.get("hudTexture");
  const featuresTexture = assetRegistry.get("featuresTexture");
  const evolutionUiTexture = assetRegistry.get("evolutionUiTexture");
  const selection = createCreatureSelection(Math.random, savedGame?.selections);
  selection.ensureCards(initialWorldId);
  const savedWorld = savedGame ? normalizeWorldSave(savedGame.worlds[initialWorldId]) : null;
  const restoredWorld = savedWorld ? selection.restore(initialWorldId, savedWorld) : null;
  const choicePreload = createChoicePreload();
  let menuResources: {
    worldId: LevelId;
    resources: Awaited<ReturnType<typeof preloadCreatureMenu>>;
  } | undefined;
  let menuLoading = false;
  let menuRetryAfter = 0;
  let slimePose: Texture | undefined;
  let choiceDelay: number | null = null;
  let choosing = false;
  let transformingSlime = false;

  function preloadMenu(worldId: LevelId) {
    if (selection.player(worldId) || menuLoading || menuResources?.worldId === worldId || performance.now() < menuRetryAfter) return;
    menuLoading = true;
    const cards = selection.ensureCards(worldId);
    const menu = preloadCreatureMenu(cards).then((resources) => {
      menuResources = { worldId, resources };
    }).catch((error: unknown) => {
      console.error("Creature menu preload failed; will retry", error);
      menuRetryAfter = performance.now() + CREATURE_MENU_RETRY_MS;
    });
    const slime = loadAnimatedCreature(SLIME_DIRECTORY, 1).then((resource) => {
      if (resource && !slimePose) slimePose = renderPose(app.renderer, resource);
    }).catch(console.error);
    Promise.all([menu, slime]).then(() => {
      if (!selection.player(worldId)) choicePreload.preload(worldId, cards);
    }).catch(console.error).finally(() => { menuLoading = false; });
  }
  preloadMenu(initialWorldId);
  const milestones = createMilestoneTracker(
    savedGame?.milestones ??
      (savedGame && restoredWorld
        ? inferMilestones(savedGame.activeWorld, restoredWorld, savedGame.completedWorlds)
        : []),
    poki.measure,
  );
  const session = createGameSession({
    campaign: {
      activeWorld: savedGame?.activeWorld ?? null,
      completedWorlds: new Set(savedGame?.completedWorlds ?? []),
      data: {},
    },
  });
  const sceneContext: SceneContext = {
    session,
    layers: { world, scenes: levelLayers },
    services: { camera },
    events: createSceneEventBus(),
    resources: {
      assets: assetRegistry,
      textures: {
        eggTexture,
        hudTexture,
        featuresTexture,
        evolutionUiTexture,
      },
    },
  };
  const levels = new Map(REGISTERED_WORLD_IDS.map((id) =>
    [id, WORLD_LEVELS[id].createLevel(sceneContext, assetRegistry)] as const));
  function getLevel(id: LevelId) {
    const level = levels.get(id);
    if (!level) throw new Error(`World not registered: ${id}`);
    return level;
  }
  const defaultLevel = getLevel(DEFAULT_ASSET_WORLD);
  // These markers sit halfway along the route from the player's Nest toward
  // the rival Nests. They are introduced together with the upgrade station.
  const eggMineMarkers = new Container();
  const eggMineMarkerRuntimes: Array<{
    sprite: Container;
    art: ReturnType<typeof createMineWarning>;
    baseY: number;
    phase: number;
  }> = [];
  const eggMineMarkerPositions = [
    { x: 1400, y: 1800 },
    { x: 3100, y: 1800 },
    { x: 4800, y: 1800 },
  ];
  for (const position of eggMineMarkerPositions) {
    const eggMineMarker = createMineWarning(position);
    eggMineMarkers.addChild(eggMineMarker.node);
    eggMineMarkerRuntimes.push({
      sprite: eggMineMarker.node,
      art: eggMineMarker,
      baseY: position.y,
      phase: eggMineMarkerRuntimes.length * 0.8,
    });
  }
  eggMineMarkers.visible = false;
  const initialForm = selection.player(initialWorldId) ? (restoredWorld?.stageIndex ?? 0) + 1 : 0;
  const worldSignCounter = new Text({
    text: initialWorld.sign ? `${initialForm}/${initialWorld.sign.evolutionCount}` : "",
    style: new TextStyle({
      fontFamily: "Arial",
      fontSize: 19,
      fontWeight: "900",
      fill: 0x050505,
    }),
  });
  worldSignCounter.anchor.set(0.5);
  const worldSign = createWorldSign(worldSignCounter, { x: 3100, y: 4085 });
  const campaignManager = new CampaignManager(session, CAMPAIGN_CONFIG, REGISTERED_WORLD_IDS);
  const levelManager = createLevelManager([...levels.values()], initialWorldId);
  const hasCreature = () => Boolean(selection.player(levelManager.activeId));
  await levelManager.active?.loadScenery?.().catch((error: unknown) =>
    console.error("Initial scenery failed to load", error));
  const getActiveLevel = () => getLevel(levelManager.activeId ?? DEFAULT_ASSET_WORLD);
  const getActiveLevelDesign = () => getActiveLevel().design;
  const getActiveWorld = () => WORLD_LEVELS[getActiveLevel().id].data;
  const getActiveBushes = () => getActiveLevel().bushes;
  const getActiveWorldGuidance = () => WORLD_GUIDANCE_CONFIG[getActiveLevel().id];
  world.addChild(levelLayers, worldSign.node, eggMineMarkers);
  // Geometry-only source: no bitmap download/upload. The whole panel stays
  // hidden until every frame and the station art have been bound atomically.
  const upgradeUiPlaceholder = new TextureSource({ width: 1983, height: 793 });
  const upgradeUiFrames: Texture[] = [];
  const upgradeUiFrame = (
    x: number,
    y: number,
    width: number,
    height: number,
  ) => {
    const texture = new Texture({
      source: upgradeUiPlaceholder,
      frame: new Rectangle(x, y, width, height),
      dynamic: true,
    });
    upgradeUiFrames.push(texture);
    return texture;
  };
  const upgradePanelFrame = upgradeUiFrame(14, 68, 594, 602);
  const upgradeCardFrame = upgradeUiFrame(620, 101, 278, 692);
  const upgradeIconFrames = {
    speed: upgradeUiFrame(930, 176, 290, 245),
    pickupRadius: upgradeUiFrame(1210, 176, 310, 260),
    capacity: upgradeUiFrame(1512, 174, 340, 275),
  };
  const upgradeButtonFrames = {
    enabled: upgradeUiFrame(913, 500, 337, 150),
    disabled: upgradeUiFrame(1278, 501, 352, 139),
  };
  const hudFrame = (x: number, y: number, width: number, height: number) =>
    new Texture({
      source: hudTexture.source,
      frame: new Rectangle(x, y, width, height),
    });
  const hudFrames = {
    // Tight crop for the top currency plate; the next plate starts below it.
    currency: hudFrame(75, 35, 172, 62),
    // Dedicated egg/progression plate. Keep this crop tight so the atlas
    // arrow and neighboring HUD elements never bleed into the counter.
    progress: hudFrame(75, 95, 172, 58),
    ranking: hudFrame(349, 15, 278, 170),
    // A seta ocupa a área acima do rótulo NEST. O recorte anterior
    // invadia o rótulo e cortava a ponta direita da seta.
    nestArrow: hudFrame(26, 160, 137, 112),
    nestLabel: hudFrame(25, 272, 112, 35),
    full: hudFrame(265, 213, 296, 84),
    // Hand pointer used by the upgrade tutorial.
    tutorialHand: hudFrame(258, 180, 95, 115),
  };
  // UI_Evolution.webp is an atlas containing the banner, the central VFX and
  // the level plate. Keep the crops here so the overlay can compose them
  // independently around the monster while preserving the supplied artwork.
  const evolutionUiFrame = (
    x: number,
    y: number,
    width: number,
    height: number,
  ) =>
    new Texture({
      source: evolutionUiTexture.source,
      frame: new Rectangle(x, y, width, height),
    });
  const evolutionUiFrames = {
    banner: evolutionUiFrame(44, 0, 630, 286),
    // Start below the ribbon's lower edge so no banner artwork bleeds into
    // the decorative VFX layer.
    vfx: evolutionUiFrame(0, 300, 717, 602),
    levelPlate: evolutionUiFrame(177, 910, 365, 108),
  };
  const eggColumns = 5;
  const eggRows = 3;
  const eggFrames = gridTextures(
    eggTexture,
    GAME_ASSETS.eggs,
    eggColumns,
    eggRows,
  );
  // Features.webp is a compact art sheet for the special eggs, the Egg Mine
  // indicator and the gold-egg upgrade object.
  // Keep each crop in one place so gameplay systems only receive the visual
  // that belongs to their placeholder.
  const featureTexture = (
    x: number,
    y: number,
    width: number,
    height: number,
  ) =>
    new Texture({
      source: featuresTexture.source,
      frame: new Rectangle(x, y, width, height),
    });
  const featureTextures = {
    // Use inset, artwork-specific frames. The source sheet has transparent
    // bleed around the nominal columns, so equal 205px slices clip details
    // and sample pixels from neighboring eggs.
    range: featureTexture(20, 8, 220, 238),
    magnet: featureTexture(250, 8, 205, 238),
    orbit: featureTexture(445, 8, 180, 238),
    coin: featureTexture(635, 8, 205, 238),
    fugitive: featureTexture(850, 12, 165, 220),
    speed: featureTexture(20, 285, 230, 227),
  };
  // Keep the original 354.8 x 295.666... logical cell at every progression scale.
  const eggResolutionScale = 1774 / eggColumns / eggFrames[0].width;
  const base = new Container();
  // The nest is the safe home at the southern edge of the world. Exploration
  // naturally opens upward from here through the upgrade station.
  base.position.copyFrom(getActiveLevelDesign().nest.position);
  const nestSprite = new Sprite(assetRegistry.get(defaultWorld.nest.texture));
  nestSprite.anchor.set(0.5);
  nestSprite.position.set(0, 0);
  nestSprite.scale.set(1 / IMAGE_SCALE);
  const basePreview = new Container();
  basePreview.position.set(0, -22);
  const portalActivationFx = new Container();
  const portalActivationGlow = new Graphics();
  const portalActivationRing = new Graphics();
  const portalActivationSparks = new Graphics();
  portalActivationFx.addChild(
    portalActivationGlow,
    portalActivationSparks,
    portalActivationRing,
  );
  portalActivationFx.position.set(0, -164);
  portalActivationFx.visible = false;
  const basePreviewBody = new Graphics();
  const basePreviewEyes = new Graphics();
  const basePreviewEvolution = new Sprite(Texture.EMPTY);
  const basePreviewEvolutionColor = new Sprite(Texture.EMPTY);
  const basePreviewFillMask = new Graphics();
  const questionMark = label("?", 52);
  questionMark.anchor.set(0.5);
  const portalProgressText = new Text({
    text: "",
    style: new TextStyle({
      fontFamily: "Arial",
      fontSize: 17,
      fontWeight: "900",
      fill: 0xffffff,
      stroke: { color: 0x000000, width: 5 },
    }),
  });
  basePreviewEvolution.anchor.set(0.5);
  basePreviewEvolutionColor.anchor.set(0.5);
  portalProgressText.anchor.set(0.5);
  portalProgressText.visible = false;
  basePreviewEvolution.position.set(15, -150);
  basePreviewEvolutionColor.position.copyFrom(basePreviewEvolution.position);
  basePreviewEvolution.width = 88;
  basePreviewEvolution.height = 113;
  basePreviewEvolutionColor.width = 88;
  basePreviewEvolutionColor.height = 113;
  basePreviewEvolution.tint = 0x05070b;
  basePreviewEvolution.alpha = 0.95;
  basePreviewEvolutionColor.mask = basePreviewFillMask;
  basePreviewBody.visible = false;
  basePreviewEyes.visible = false;
  basePreview.addChild(
    basePreviewEvolution,
    basePreviewEvolutionColor,
    basePreviewFillMask,
    basePreviewBody,
    basePreviewEyes,
    portalProgressText,
    questionMark,
  );
  const nestInteractionIndicator = new Graphics();
  base.addChild(
    nestInteractionIndicator,
    portalActivationFx,
    nestSprite,
    basePreview,
  );
  world.addChild(base);

  const upgradeStation = new Container();
  upgradeStation.position.set(3000, 3000);
  const upgradeStationShape = new Graphics()
    .circle(0, 0, 78)
    .fill({ color: 0x405b8c, alpha: 0.35 })
    .circle(0, 0, 56)
    .fill(0x344c7a)
    .circle(0, 0, 39)
    .stroke({ color: 0xb6c7ff, width: 5 });
  upgradeStationShape.visible = false;
  const upgradeStationCore = new Graphics();
  const upgradeStationText = worldLabel("UPGRADE", 28, 0xffffff);
  upgradeStationText.anchor.set(0.5);
  const upgradeAlert = worldLabel("!", 34, 0xfff2a6);
  upgradeAlert.anchor.set(0.5);
  upgradeAlert.visible = false;
  const upgradeBase = createUpgradeBase({ title: upgradeStationText, alert: upgradeAlert });
  upgradeStation.addChild(
    upgradeStationShape,
    upgradeBase.sprite,
    upgradeStationCore,
    upgradeStationText,
    upgradeAlert,
  );
  world.addChild(upgradeStation);
  upgradeStation.visible = false;

  const eggLayer = new Container();
  world.addChild(eggLayer);
  const specialEggLayer = new Container();
  world.addChild(specialEggLayer);
  const fugitiveLayer = new Container();
  world.addChild(fugitiveLayer);
  const goldMineLayer = new Container();
  world.addChild(goldMineLayer);
  const specialEggSystem = createSpecialEggSystem({
    layer: specialEggLayer,
    textures: {
      [SpecialEggType.Speed]: featureTextures.speed,
      [SpecialEggType.Range]: featureTextures.range,
      [SpecialEggType.Magnet]: featureTextures.magnet,
      [SpecialEggType.Orbit]: featureTextures.orbit,
    },
    getDefinition: (type) => powerUpManager.getDefinition(type),
  });
  const normalPowerUpEntities = new Map<
    SpecialEggType,
    (typeof specialEggSystem.entities)[number]
  >();
  const pendingNormalPowerUpRespawns = new Set<SpecialEggType>();
  let initialPowerUpsSpawned = false;
  let evolution3FugitiveTriggered = false;
  // When the first fugitive may run, once the upgrade station has opened.
  let firstFugitiveDueAt: number | null = null;
  let lateFugitiveBatchTriggered = false;
  let firstGoldMineSpawned = false;
  let eggMineMarkersRetired = false;
  let eggMineMarkersDismissed = false;
  let eggMineMarkerDismissElapsed = -1;
  let eggMineTutorialShown = false;
  let goldMineTargetRegion:
    | import("./config/level-design-config").LogicalRegion
    | null = null;
  let previousLogicalRegion = getLogicalRegion({ x: 3000, y: 3300 });
  const progression = createProgressionSystem(
    getWorldEvolutionConfig(campaignManager.getCurrentWorldId()),
    restoredWorld
      ? {
          delivered: restoredWorld.delivered,
          globalDelivered: restoredWorld.globalDelivered,
          stageIndex: restoredWorld.stageIndex,
          state: restoredWorld.progressionState,
        }
      : undefined,
  );
  let restoreSavedSession = Boolean(restoredWorld);
  const powerUpManager = createPowerUpManager();
  function refreshWorldSignCounter() {
    const { sign } = getActiveWorld();
    if (!sign) return;
    const { evolutionCount } = sign;
    const evolution = hasCreature()
      ? Math.min(evolutionCount, progression.localEvolutionLevel + 1)
      : 0;
    worldSignCounter.text = `${evolution}/${evolutionCount}`;
  }
  const playerSystem = createPlayerSystem({
    world,
    getFallbackTexture: getPlayerFallback,
    cloudTexture: playerCloudTexture,
    getStageIndex: () => progression.stageIndex,
    getVisualScale: () => progression.visualScale,
    getWorld: () => levelManager.activeId,
    getPlayerCreature: selection.player,
    getSpeedMultiplier: () => powerUpManager.getModifiers().speedMultiplier,
    getPickupRangeMultiplier: () =>
      powerUpManager.getModifiers().pickupRangeMultiplier,
  });
  const { player, pickupIndicator } =
    playerSystem;

  type SpeedParticle = {
    sprite: Graphics;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
  };
  const speedFx = new Container();
  world.addChildAt(speedFx, world.getChildIndex(player));
  const orbitFx = new Graphics();
  world.addChildAt(orbitFx, world.getChildIndex(player));
  const speedParticles: SpeedParticle[] = [];
  let speedTrailElapsed = 0;
  let speedBurstElapsed = 0;
  let speedBurstStrength = 0;
  let speedWasActive = false;
  let rangeWasActive = false;
  let orbitWasActive = false;
  let orbitTransitionRemaining = 0;
  let orbitFxStrength = 0;
  let orbitAngle = 0;
  const getOrbitCenterWorldPosition = (): Point =>
    world.toLocal(playerSystem.getVisualGroundGlobalPosition());
  let orbitCenter: Point = getOrbitCenterWorldPosition();
  const magnetizedEggs = new Map<Container, { delay: number; phase: number }>();

  function updateMagnetAttraction(dt: number, time: number) {
    const definition = SPECIAL_EGG_CONFIG.magnet;
    const magnetActive =
      powerUpManager.getActive(SpecialEggType.Magnet) !== undefined;
    const pickupRange =
      upgrades.pickupRadius *
      powerUpManager.getModifiers().pickupRangeMultiplier;
    const magnetRadius = pickupRange * definition.magnetRadiusMultiplier;
    const magnetRadiusSquared = magnetRadius * magnetRadius;
    const playerPosition = player.position;

    if (magnetActive && magnetizedEggs.size < definition.maxMagnetizedEggs) {
      for (const egg of eggSystem.getActiveWorldEggs()) {
        if (magnetizedEggs.has(egg)) continue;
        const dx = playerPosition.x - egg.x;
        const dy = playerPosition.y - egg.y;
        if (dx * dx + dy * dy <= magnetRadiusSquared) {
          magnetizedEggs.set(egg, {
            delay: Math.random() * 0.12,
            phase: Math.random() * Math.PI * 2,
          });
        }
      }
    }

    for (const [egg, state] of magnetizedEggs) {
      if (!egg.visible || egg.parent !== eggLayer) {
        magnetizedEggs.delete(egg);
        continue;
      }
      if (state.delay > 0) {
        state.delay = Math.max(0, state.delay - dt);
        continue;
      }
      const dx = playerPosition.x - egg.x;
      const dy = playerPosition.y - egg.y;
      const distance = Math.hypot(dx, dy);
      if (distance <= pickupRange || distance < 0.001) continue;
      const attractionFactor = Math.max(
        0,
        Math.min(1, 1 - distance / magnetRadius),
      );
      const attractionSpeed =
        definition.minAttractionSpeed +
        (definition.maxAttractionSpeed - definition.minAttractionSpeed) *
          attractionFactor;
      const step = Math.min(distance, attractionSpeed * dt);
      const wobble =
        Math.sin(time * 7 + state.phase) * Math.min(8, distance * 0.025);
      egg.x += (dx / distance) * step + (-dy / distance) * wobble * dt;
      egg.y += (dy / distance) * step + (dx / distance) * wobble * dt;
      egg.rotation += dt * 4;
    }
  }

  function spawnSpeedBurst(strength = 1) {
    speedBurstElapsed = 0;
    speedBurstStrength = Math.max(speedBurstStrength, strength);
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      const particle = new Graphics().star(0, 0, 4, 5, 1.8).fill(0xffe27a);
      particle.position.set(player.x, player.y);
      speedFx.addChild(particle);
      speedParticles.push({
        sprite: particle,
        vx: Math.cos(angle) * (55 + strength * 25),
        vy: Math.sin(angle) * (55 + strength * 25),
        life: 0.24,
        maxLife: 0.24,
      });
    }
  }

  function updateSpeedFeedback(dt: number, time: number) {
    const speed = powerUpManager.getActive(SpecialEggType.Speed);
    const warningTime = SPECIAL_EGG_CONFIG.speed.expirationWarningTime;
    const activeAlpha = speed
      ? speed.remaining <= warningTime
        ? 0.55 + Math.abs(Math.sin(time * 8)) * 0.35
        : 1
      : 0;
    speedFx.alpha = Math.max(0, activeAlpha);
    speedTrailElapsed += dt;
    const inputMagnitude = Math.hypot(input.x, input.y);
    const moving = inputMagnitude > 0.05;
    const trailInterval = moving ? 0.045 : 0.12;
    if (speed && speedTrailElapsed >= trailInterval) {
      speedTrailElapsed = 0;
      const particle = new Graphics()
        .circle(0, 0, 7 + Math.random() * 4)
        .fill({ color: 0xfffff2, alpha: 0.94 });
      const trailDirection = moving
        ? { x: input.x / inputMagnitude, y: input.y / inputMagnitude }
        : { x: 0, y: 1 };
      const groundPosition = speedFx.toLocal(playerSystem.getVisualGroundGlobalPosition());
      particle.position.set(
        groundPosition.x -
          trailDirection.x * 30 +
          (moving ? 0 : (Math.random() - 0.5) * 18),
        groundPosition.y -
          trailDirection.y * 30 +
          (moving ? 0 : (Math.random() - 0.5) * 18),
      );
      speedFx.addChild(particle);
      speedParticles.push({
        sprite: particle,
        vx: -trailDirection.x * (moving ? 34 : 8),
        vy: -trailDirection.y * (moving ? 34 : 8),
        life: moving ? 0.48 : 0.52,
        maxLife: moving ? 0.48 : 0.52,
      });
    }
    if (speedBurstStrength > 0) {
      speedBurstElapsed += dt;
      if (speedBurstElapsed >= 0.28) speedBurstStrength = 0;
    }
    for (let i = speedParticles.length - 1; i >= 0; i -= 1) {
      const particle = speedParticles[i];
      particle.life -= dt;
      particle.sprite.x += particle.vx * dt;
      particle.sprite.y += particle.vy * dt;
      particle.sprite.alpha = Math.max(0, particle.life / particle.maxLife);
      particle.sprite.scale.set(
        0.7 + (1 - particle.life / particle.maxLife) * 0.7,
      );
      if (particle.life <= 0) {
        particle.sprite.destroy();
        speedParticles.splice(i, 1);
      }
    }
  }

  type MagnetPulse = {
    ring: Graphics;
    elapsed: number;
    duration: number;
    startRadius: number;
    maxRadius: number;
    strength: number;
    active: boolean;
  };
  const magnetPulseLayer = new Container();
  world.addChildAt(magnetPulseLayer, world.getChildIndex(eggLayer));
  const magnetPulses: MagnetPulse[] = Array.from({ length: 4 }, () => {
    const ring = new Graphics().circle(0, 0, 1).stroke({
      color: SPECIAL_EGG_CONFIG.magnet.visual.color,
      alpha: 0.55,
      width: 2.5,
    });
    ring.visible = false;
    magnetPulseLayer.addChild(ring);
    return {
      ring,
      elapsed: 1,
      duration: SPECIAL_EGG_CONFIG.magnet.visual.pulseDuration,
      startRadius: 24,
      maxRadius: 1,
      strength: 1,
      active: false,
    };
  });
  let magnetPulseElapsed = 0;
  let magnetVfxWasActive = false;

  function emitMagnetPulse(activation = false) {
    const definition = SPECIAL_EGG_CONFIG.magnet;
    const pulseConfig = definition.visual;
    const target = magnetPulses.find((pulse) => !pulse.active);
    if (!target) return;
    const pickupRange =
      upgrades.pickupRadius *
      powerUpManager.getModifiers().pickupRangeMultiplier;
    target.elapsed = 0;
    target.duration = pulseConfig.pulseDuration;
    target.startRadius = pickupRange * definition.magnetRadiusMultiplier;
    target.maxRadius = pulseConfig.minRadius;
    target.strength = activation ? pulseConfig.activationPulseMultiplier : 1;
    target.active = true;
    target.ring.visible = true;
    const origin = magnetPulseLayer.toLocal(player.toGlobal({ x: 0, y: 0 }));
    target.ring.position.copyFrom(origin);
  }

  function updateMagnetPulseVfx(dt: number, time: number) {
    const definition = SPECIAL_EGG_CONFIG.magnet;
    const pulseConfig = definition.visual;
    const magnetActive =
      powerUpManager.getActive(SpecialEggType.Magnet) !== undefined;
    if (magnetActive && pulseConfig.pulseEnabled) {
      magnetPulseElapsed += dt;
      if (magnetPulseElapsed >= pulseConfig.pulseInterval) {
        magnetPulseElapsed -= pulseConfig.pulseInterval;
        emitMagnetPulse();
      }
    }
    if (magnetVfxWasActive && !magnetActive) {
      for (const pulse of magnetPulses) {
        if (pulse.active) pulse.duration = Math.max(pulse.elapsed + 0.3, 0.3);
      }
    }
    magnetVfxWasActive = magnetActive;
    for (const pulse of magnetPulses) {
      if (!pulse.active) continue;
      pulse.elapsed += dt;
      const progress = Math.min(1, pulse.elapsed / pulse.duration);
      const eased = 1 - (1 - progress) ** 3;
      const radius =
        pulse.startRadius + (pulse.maxRadius - pulse.startRadius) * eased;
      pulse.ring.position.copyFrom(
        magnetPulseLayer.toLocal(player.toGlobal({ x: 0, y: 0 })),
      );
      const alpha =
        pulseConfig.startAlpha * pulse.strength * (1 - progress) ** 0.9;
      pulse.ring.clear().circle(0, 0, radius).stroke({
        color: pulseConfig.color,
        alpha,
        width: 2.5,
      });
      if (progress >= 1) {
        pulse.active = false;
        pulse.ring.visible = false;
      }
    }
  }

  const getCameraTarget = (shakeX = 0, shakeY = 0) => ({
    x: Math.min(
      0,
      Math.max(
        window.innerWidth - WORLD.width * CAMERA_ZOOM,
        window.innerWidth / 2 - player.x * CAMERA_ZOOM + shakeX,
      ),
    ),
    y: Math.min(
      -WORLD.top * CAMERA_ZOOM,
      Math.max(
        window.innerHeight - WORLD.bottom * CAMERA_ZOOM,
        window.innerHeight / 2 - player.y * CAMERA_ZOOM + shakeY,
      ),
    ),
  });

  // Start centered on the player. The ticker smoothly follows the player
  // afterward, but must not animate from the world origin on the first frame.
  camera.scale.set(CAMERA_ZOOM);
  const initialCameraTarget = getCameraTarget();
  camera.position.set(initialCameraTarget.x, initialCameraTarget.y);

  const upgrades = playerSystem.upgrades;
  const upgradeLevels = { speed: 0, pickupRadius: 0 };
  let upgradePoints = 0;
  let carried = 0;
  let time = 0;
  let sessionPhase = "OPENING";
  let firstClusterDelivered = false;
  let firstPowerUpDelivered = false;
  let powerUpsDelivered = 0;
  let lastPowerUpDeliveredTime = -Infinity;
  let worldPopulationElapsed = 0;
  let visibleOpportunityElapsed = 0;
  let lastPopulationSpawnTime = -Infinity;
  let goldMineUnlockRequested = false;
  let goldMineFirstEligibleAt = Number.POSITIVE_INFINITY;
  let goldMineIntroduced = false;
  let magnetFormationDelivered = false;
  let rangeFormationDelivered = false;
  let contextualPowerUpPending: "FUGITIVE" | "GOLD_MINE" | null = null;
  let contextualPowerUpRequestedAt = -Infinity;
  const sessionTelemetry = createSessionTelemetry(
    SESSION_PACING_CONFIG.visibleOpportunityCheckInterval,
  );
  if (PACING_DIRECTOR_CONFIG.debug) {
    Object.defineProperty(window, "__monsterDebug", {
      configurable: true,
      value: {
        getPacingReport: () => sessionTelemetry.getReport(time),
        getPacingReportText: () => sessionTelemetry.formatReport(time),
      },
    });
  }
  let lastEggPickupTime = 0;
  let lastDepositTime = 0;
  let lastPurchaseTime = 0;
  let lastEvolutionTime = 0;
  let lastEnemyEncounterTime = 0;
  let highestRegionDiscovered = "Nest";
  let previousPlayerPosition: Point = { x: 3000, y: 3300 };
  let currency = 0;
  let playerCollected = 0;
  let pickupStreak: number = 0;
  let pickupStreakElapsed: number = EGG_PICKUP_FEEDBACK.streakTimeout;
  let pickupAudioContext: AudioContext | null = null;
  const SFX_VOLUME_MULTIPLIER = 2;
  function withAudioContext(play: (context: AudioContext) => void) {
    try {
      pickupAudioContext ??= new AudioContext();
      const context = pickupAudioContext;
      if (context.state === "suspended") {
        void context.resume().then(() => play(context)).catch(() => undefined);
        return;
      }
      play(context);
    } catch {
      // Audio is optional; browser policies and unsupported contexts must not
      // affect gameplay.
    }
  }
  let playerHidden = false;
  let pickupFlash = 0;
  let cameraShakeTime = 0;
  let cameraShakeDuration = 0;
  let cameraShakeStrength = 0;
  let cameraPunchTime = 0;
  let cameraPunchDuration = 0;
  let cameraPunchStrength = 0;
  let depositing = false;
  let depositElapsed = 0;
  let depositFlightDuration: number = DEPOSIT_FEEDBACK.maxDuration;
  let depositInterval: number = DEPOSIT_FEEDBACK.initialEggInterval;
  let pendingDelivery: {
    delivered: number;
    unlockedIndex: number;
    shouldEvolve: boolean;
  } | null = null;
  let evolutionDelayRemaining = 0;
  let pendingEvolutionIndex: number | null = null;
  let pendingPortalTransition = restoredWorld?.progressionState === "TRANSITIONING" ||
    restoredWorld?.progressionState === "PORTAL_COMPLETED";
  if (pendingPortalTransition) progression.beginTransition();
  let campaignWorldTransitionActivated = false;
  let depositingEggs: Container[] = [];
  let depositEggOrigins: Point[] = [];
  let depositArrivals: boolean[] = [];
  let baseVisualDelivered = progression.delivered;
  let evolving = false;
  let portalActivated = false;
  let portalActivationElapsed = 0;
  let nestPreviewJuiceElapsed = 0;
  let nestPreviewJuiceActive = false;
  let upgradeContactProgress = 0;
  let upgradeMenuOpen = false;
  let upgradeStationArmed = true;
  let upgradeStationUnlocked = false;
  let upgradeAssetsReady = false;
  let upgradeUnlockRequested = false;
  let upgradeFtueVisible = false;
  type UpgradeTutorialStep = 0 | 1 | 2 | 3;
  // Tutorial progress is scoped to the current game session only.
  let upgradeTutorialStep: UpgradeTutorialStep = 0;
  let upgradeTutorialElapsed = 0;
  let upgradeSpawnElapsed = 0;
  let firstUpgradeCompleted = false;
  let firstEnemySeen = false;
  let redIntroChaseCompleted = false;
  let redIntroChaseHadEggs = false;
  let enemyTutorialPending = false;
  let enemyTutorialShown = false;
  let firstDepositCompleted = false;
  let hideTutorialArmed = false;
  let hideTutorialCompleted = false;
  let magnetTutorialShown = false;
  let nestGuidanceActivationCount = 0;
  let nestGuidanceWasActive = false;
  let tutorialEgg: Container | null = null;
  let tutorialEggsCollected = 0;
  let guideEgg: Container | null = null;
  let hideTutorialBush: (typeof defaultLevel.bushes)[number] | null = null;
  let nestPulseElapsed = 0;
  let nestPulseStrength = 0;
  const getCurrentVisualScale = () => progression.visualScale;
  const getCurrentEggVisualScale = () =>
    getActiveWorld().eggVisualScale?.(progression.stageIndex) ?? getCurrentVisualScale();
  function getLateEggSpawn() {
    const lateSpawn = getActiveWorld().lateEggSpawn;
    return lateSpawn && progression.stageIndex >= lateSpawn.fromStageIndex ? lateSpawn : undefined;
  }
  const getActiveEggSpawnZones = () => {
    const zones = getActiveLevelDesign().eggs.spawnZones;
    const lateSpawn = getLateEggSpawn();
    if (!lateSpawn) return zones;
    return zones.map((zone) =>
      zone.name === lateSpawn.unchangedZone
        ? zone
        : { ...zone, target: zone.target + lateSpawn.extraPerZone },
    );
  };
  const getActiveEggTarget = () =>
    EGG_SPAWN_CONFIG.activeTarget + (getLateEggSpawn()?.extraEggs ?? 0);
  const getCarriedEggScale = () =>
    0.67 * Math.min(1.18, 1 + (getCurrentEggVisualScale() - 1) * 0.38);
  const getCarriedEggGap = () => Math.max(10, 60 * getCurrentEggVisualScale());
  // Manual tuning: distance between carried eggs after the first egg.
  const CARRIED_EGG_STACK_GAP = 44;
  const getCarriedEggStackGap = () =>
    Math.max(10, CARRIED_EGG_STACK_GAP * getCurrentEggVisualScale());
  const getOrbitBaseRadius = () =>
    45 * getCurrentEggVisualScale() + 28 + SPECIAL_EGG_CONFIG.orbit.orbitPadding;
  const getOrbitRingCapacity = (radius: number) =>
    Math.max(3, Math.floor((Math.PI * 2 * radius) / SPECIAL_EGG_CONFIG.orbit.desiredEggArcSpacing));

  function getOuterOrbitRadius(total: number) {
    const { ringSpacing, bobAmount } = SPECIAL_EGG_CONFIG.orbit;
    let radius = getOrbitBaseRadius();
    let capacity = getOrbitRingCapacity(radius);
    while (total > capacity) {
      total -= capacity;
      radius += ringSpacing;
      capacity = getOrbitRingCapacity(radius);
    }
    return radius + bobAmount;
  }

  function getOrbitSlotPosition(
    index: number,
    total: number,
    animationTime = time,
  ): Point {
    const orbitConfig = SPECIAL_EGG_CONFIG.orbit;
    const baseRadius = getOrbitBaseRadius();
    let ring = 0;
    let remaining = total;
    let ringSlot = index;
    let ringTotal = total;
    while (remaining > 0) {
      const radius = baseRadius + ring * orbitConfig.ringSpacing;
      const ringCapacity = getOrbitRingCapacity(radius);
      ringTotal = Math.min(ringCapacity, remaining);
      if (ringSlot < ringTotal) break;
      ringSlot -= ringTotal;
      remaining -= ringTotal;
      ring += 1;
    }
    const direction = ring % 2 === 0 ? 1 : -1;
    const ringSpeed = Math.pow(orbitConfig.ringSpeedFalloff, ring);
    const ringPhase = ring % 2 === 0 ? 0 : Math.PI / ringTotal;
    const angle =
      orbitAngle * direction * ringSpeed +
      ringPhase +
      (ringSlot / ringTotal) * Math.PI * 2;
    const radius =
      baseRadius +
      ring * orbitConfig.ringSpacing +
      Math.sin(animationTime * orbitConfig.bobFrequency + ring * 0.91) *
        orbitConfig.bobAmount;
    return {
      x: orbitCenter.x + Math.cos(angle) * radius,
      y: orbitCenter.y + Math.sin(angle) * radius * orbitConfig.ellipseY,
    };
  }
  const eggSystem = createEggSystem({
    eggLayer,
    eggFrames,
    coinTexture: featureTextures.coin,
    eggResolutionScale,
    getStageIndex: () => progression.stageIndex,
    getVisualScale: () => progression.visualScale,
    getPlayerPosition: () => player.position,
    getNestPosition: () => base.position,
    getCarriedEggScale,
    getCarriedEggGap,
    getSpawnZones: getActiveEggSpawnZones,
    getActiveTarget: getActiveEggTarget,
    onCarriedEggsDropped: (remaining) => {
      carried = remaining;
      updateUI();
    },
    setDropProtectionAlpha: (alpha) => {
      player.alpha = alpha;
    },
  });
  const stackVisualController = createStackVisualController();

  function getSessionPhase() {
    if (time < SESSION_PACING_CONFIG.openingEnd) return "OPENING";
    if (time < SESSION_PACING_CONFIG.earlyGameEnd) return "EARLY_GAME";
    if (time < SESSION_PACING_CONFIG.midGameEnd) return "MID_GAME";
    return "FULL_PACING";
  }

  function spawnBasePocket(
    count: number = EGG_SPAWN_CONFIG.pocketSize,
    cluster = false,
  ) {
    const movementAngle =
      Math.hypot(input.x, input.y) > 0.1
        ? Math.atan2(input.y, input.x)
        : -Math.PI / 2;
    const directionOffsets = [0, -0.46, 0.46, Math.PI];
    const candidates: Point[] = [];
    for (
      let i = 0;
      i < directionOffsets.length && candidates.length < count;
      i += 1
    ) {
      const angle = movementAngle + directionOffsets[i];
      const distanceFromPlayer =
        EGG_SPAWN_CONFIG.pocketMinDistance +
        (((i * 137 + Math.floor(time * 10)) % 100) / 100) *
          (EGG_SPAWN_CONFIG.pocketMaxDistance -
            EGG_SPAWN_CONFIG.pocketMinDistance);
      const center = {
        x: player.x + Math.cos(angle) * distanceFromPlayer,
        y: player.y + Math.sin(angle) * distanceFromPlayer,
      };
      const position = {
        x: Math.max(
          PLAYABLE_BOUNDS.left + 50,
          Math.min(PLAYABLE_BOUNDS.right - 50, center.x),
        ),
        y: Math.max(
          PLAYABLE_BOUNDS.top + 50,
          Math.min(PLAYABLE_BOUNDS.bottom - 50, center.y),
        ),
      };
      if (!isOffscreenSafeOpportunityPosition(position)) continue;
      if (
        eggSystem
          .getActiveWorldEggs()
          .some((egg) => distance(position, egg.position) < 180)
      )
        continue;
      candidates.push(position);
    }
    for (let i = 0; i < candidates.length; i += 1) {
      const offset = cluster
        ? { x: (i - (candidates.length - 1) / 2) * 105, y: (i % 2) * 42 }
        : { x: 0, y: 0 };
      eggSystem.spawnEgg(
        { x: candidates[i].x + offset.x, y: candidates[i].y + offset.y },
        progression.stageIndex,
        { source: cluster ? "CLUSTER" : "WORLD" },
      );
    }
    if (candidates.length > 0) lastPopulationSpawnTime = time;
    return candidates.length;
  }

  function updateSessionPacing(dt: number) {
    if (pendingPortalTransition || progression.state === "TRANSITIONING") {
      return;
    }
    sessionPhase = getSessionPhase();
    worldPopulationElapsed += dt;
    visibleOpportunityElapsed += dt;

    if (
      !firstClusterDelivered &&
      time >= SESSION_PACING_CONFIG.firstClusterMinTime
    ) {
      if (
        time >= SESSION_PACING_CONFIG.firstClusterMaxTime ||
        eggSystem.getActiveWorldEggs().length < EGG_SPAWN_CONFIG.baselineTarget
      ) {
        firstClusterDelivered = spawnBasePocket(3, true) > 0;
        if (firstClusterDelivered)
          sessionTelemetry.record(time, "CLUSTER_SPAWNED", "MEDIUM", "opening");
      }
    }

    if (worldPopulationElapsed < EGG_SPAWN_CONFIG.populationCheckInterval)
      return;
    worldPopulationElapsed = 0;
    const activeEggs = eggSystem.getActiveWorldEggs();
    const visibleEggs = activeEggs.filter((egg) =>
      isVisibleOpportunityPosition(egg.position),
    ).length;
    const nearbyEggs = activeEggs.filter(
      (egg) => distance(player.position, egg.position) < 1150,
    ).length;
    const shouldFillLocalFloor =
      visibleEggs < EGG_SPAWN_CONFIG.visibleFloor &&
      nearbyEggs < EGG_SPAWN_CONFIG.nearbyFloor;
    const shouldMaintainBaseline =
      activeEggs.length < EGG_SPAWN_CONFIG.baselineTarget;
    const eventBusy =
      depositing ||
      evolving ||
      (goldMineIntroduced &&
        ["ACTIVE", "EXTRACTING", "FINAL_JACKPOT"].includes(
          goldMineSystem.getSnapshot().state,
        ));
    if (
      !eventBusy &&
      time - lastPopulationSpawnTime >
        EGG_SPAWN_CONFIG.populationCheckInterval &&
      (shouldFillLocalFloor || shouldMaintainBaseline)
    ) {
      spawnBasePocket(shouldFillLocalFloor ? 3 : 2, false);
      visibleOpportunityElapsed = 0;
    }
  }
  type JackpotBurstEgg = {
    egg: Container;
    vx: number;
    vy: number;
    elapsed: number;
    duration: number;
    start?: Point;
    target?: Point;
  };
  const jackpotBurstEggs = new Map<Container, JackpotBurstEgg>();
  let fugitiveInterest: {
    position: Point;
    availableAt: number;
    expiresAt: number;
  } | null = null;
  let goldMineWaveStrength = 0;
  let lastObservedGoldMineState = "READY";

  function spawnGoldMinePayout(payout: GoldMinePayout) {
    contextualPowerUpPending = "GOLD_MINE";
    contextualPowerUpRequestedAt = time;
    const total = payout.normalEggs + payout.coinEggs;
    const currentWorldEggs = eggSystem.countActiveWorldEggs();
    const available = Math.max(
      0,
      Math.min(
        GOLD_MINE_CONFIG.maxRewardEggs,
        eggSystem.activeTarget - currentWorldEggs,
      ),
    );
    const spawnCount = Math.min(total, available);
    const coinStart = Math.max(0, payout.normalEggs);
    const targetRadius = Math.min(
      GOLD_MINE_CONFIG.maxPayoutRadius,
      GOLD_MINE_CONFIG.payoutBaseRadius +
        payout.waveIndex * GOLD_MINE_CONFIG.payoutRadiusPerWave,
    );
    // Use a perfectly symmetric ring and ensure its circumference can fit
    // every egg with the configured minimum separation. The ring expands on
    // each successive payout wave.
    const minimumSymmetricRadius =
      spawnCount > 1
        ? GOLD_MINE_CONFIG.minimumEggSeparation /
          (2 * Math.sin(Math.PI / spawnCount))
        : 0;
    const ringRadius = Math.max(targetRadius, minimumSymmetricRadius);
    for (let i = 0; i < spawnCount; i += 1) {
      const baseAngle =
        (i / Math.max(1, spawnCount)) * Math.PI * 2 +
        (payout.waveIndex % 2 ? Math.PI / Math.max(1, spawnCount) : 0);
      const landingPosition = {
        x: payout.position.x + Math.cos(baseAngle) * ringRadius,
        y: payout.position.y + Math.sin(baseAngle) * ringRadius,
      };
      const isCoin = i >= coinStart;
      const egg = eggSystem.spawnEgg(payout.position, progression.stageIndex, {
        type: isCoin ? "COIN" : "NORMAL",
        coinValue: isCoin ? 10 : 1,
        progressionValue: 1,
        source: "GOLD_MINE",
      });
      const launchAngle = Math.atan2(
        landingPosition.y - payout.position.y,
        landingPosition.x - payout.position.x,
      );
      const launchSpeed =
        (payout.final ? 420 : 280) + payout.waveIndex * 22 + (i % 4) * 35;
      jackpotBurstEggs.set(egg, {
        egg,
        vx: Math.cos(launchAngle) * launchSpeed,
        vy: Math.sin(launchAngle) * launchSpeed,
        elapsed: 0,
        duration: payout.final ? 1.0 : 0.72,
        start: { ...payout.position },
        target: { ...landingPosition },
      });
    }
    if (spawnCount < total && PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[GOLD MINE] Reward budget reached", {
        requested: total,
        spawned: spawnCount,
        available,
      });
    }
    if (PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[GOLD MINE] Payout radius", {
        wave: payout.waveIndex + 1,
        targetRadius: ringRadius,
        maxRadius: GOLD_MINE_CONFIG.maxPayoutRadius,
      });
    }
    goldMineWaveStrength = payout.final ? 1.4 : 0.7 + payout.waveIndex * 0.12;
    pickupFlash = payout.final ? 0.5 : 0.24;
    shakeCamera(
      payout.final ? 0.5 : 0.16,
      payout.final ? 9 : 3 + payout.waveIndex,
    );
  }

  const goldMineSystem = createGoldMineSystem({
    layer: goldMineLayer,
    onPayout: spawnGoldMinePayout,
    onMetric: (metric, details) => {
      if (PACING_DIRECTOR_CONFIG.debug)
        console.debug(`[GOLD MINE] ${metric}`, details ?? "");
    },
  });
  // Eggs must render in front of the mine artwork when they land around it.
  world.setChildIndex(goldMineLayer, world.getChildIndex(eggLayer));
  const worldObjects = createWorldObjects([
    worldSign,
    goldMineSystem,
    ...eggMineMarkerRuntimes.map(({ art }) => art),
    upgradeBase,
  ]);
  const fugitiveSystem = createFugitiveEggSystem({
    layer: fugitiveLayer,
    texture: featureTextures.fugitive,
    getPlayerPosition: () => player.position,
    getPlayerSpeed: () =>
      upgrades.speed * powerUpManager.getModifiers().speedMultiplier,
    onCapture: (position) => spawnFugitiveJackpot(position),
    onEscape: (position) => {
      if (PACING_DIRECTOR_CONFIG.debug)
        console.debug("[FUGITIVE] Escaped", { position });
    },
    debug: PACING_DIRECTOR_CONFIG.debug,
  });
  type OpportunitySpawn = {
    positions: Point[];
    elapsed: number;
    nextIndex: number;
    stageIndex: number;
    zoneId: string | null;
    discovered: boolean;
  };
  let postEvolutionOpportunity: OpportunitySpawn | null = null;
  let nearLevelOpportunitySerial = 0;
  let opportunityZoneRuntime = createZoneRuntime(
    getActiveLevelDesign().pacing.opportunityZones,
  );
  let recentOpportunityZones: string[] = [];
  let selectedOpportunityZoneId: string | null = null;

  function isOffscreenSafeOpportunityPosition(position: Point) {
    const screenPosition = world.toGlobal(position);
    const margin = PACING_DIRECTOR_CONFIG.offscreenSpawnMargin;
    return (
      screenPosition.x < -margin ||
      screenPosition.x > window.innerWidth + margin ||
      screenPosition.y < -margin ||
      screenPosition.y > window.innerHeight + margin
    );
  }

  function chooseOpportunityZone(targetRegion: string) {
    const available = getAvailableZones(
      "NORMAL_EGG",
      time,
      opportunityZoneRuntime,
      getActiveLevelDesign().pacing.opportunityZones,
    ).filter((zone) => !recentOpportunityZones.includes(zone.id));
    const candidates =
      available.length > 0
        ? available
        : getAvailableZones(
            "NORMAL_EGG",
            time,
            opportunityZoneRuntime,
            getActiveLevelDesign().pacing.opportunityZones,
          );
    const dx = player.x - previousPlayerPosition.x;
    const dy = player.y - previousPlayerPosition.y;
    const movementLength = Math.hypot(dx, dy);
    const movementX = movementLength > 0.01 ? dx / movementLength : 0;
    const movementY = movementLength > 0.01 ? dy / movementLength : -1;
    const returningHome = player.y < base.y && dy > 0 && carried > 0;
    if (returningHome && carried >= PACING_DIRECTOR_CONFIG.heavyStackThreshold)
      return undefined;
    const weights = candidates.map((zone) => {
      const centerX = (zone.bounds.left + zone.bounds.right) * 0.5 - player.x;
      const centerY = (zone.bounds.top + zone.bounds.bottom) * 0.5 - player.y;
      const centerLength = Math.hypot(centerX, centerY) || 1;
      const forward = Math.max(
        0,
        (centerX * movementX + centerY * movementY) / centerLength,
      );
      const lateral = Math.sqrt(Math.max(0, 1 - forward * forward));
      let weight = zone.weight;
      if (zone.region === targetRegion)
        weight *= PACING_DIRECTOR_CONFIG.forwardExplorationWeight;
      weight *= 1 + forward * (PACING_DIRECTOR_CONFIG.forwardWeight - 1);
      weight *=
        1 + lateral * (PACING_DIRECTOR_CONFIG.sideExplorationWeight - 1);
      if (zone.side !== "CENTER")
        weight *= PACING_DIRECTOR_CONFIG.lateralWeight;
      if (targetRegion === "GoldMine" && zone.region !== "GoldMine")
        weight *= 0.65;
      if (zone.region === "Nest" && targetRegion !== "Exploration")
        weight *= 0.7;
      return weight;
    });
    return weightedPick(candidates, weights);
  }

  function isVisibleOpportunityPosition(position: Point) {
    const screenPosition = world.toGlobal(position);
    return (
      screenPosition.x >= -90 &&
      screenPosition.x <= window.innerWidth + 90 &&
      screenPosition.y >= -90 &&
      screenPosition.y <= window.innerHeight + 90
    );
  }

  function isValidOpportunityPosition(
    position: Point,
    chosen: Point[],
    minDistance: number = POST_EVOLUTION_OPPORTUNITY.minDistanceFromPlayer,
    maxDistance: number = POST_EVOLUTION_OPPORTUNITY.maxDistanceFromPlayer,
  ) {
    if (
      position.x < PLAYABLE_BOUNDS.left + 45 ||
      position.x > PLAYABLE_BOUNDS.right - 45 ||
      position.y < PLAYABLE_BOUNDS.top + 45 ||
      position.y > PLAYABLE_BOUNDS.bottom - 45
    )
      return false;
    if (distance(position, player.position) < minDistance) return false;
    if (distance(position, player.position) > maxDistance) return false;
    if (distance(position, base.position) < getActiveLevelDesign().nest.interactionRadius + 120)
      return false;
    if (
      chosen.some(
        (candidate) =>
          distance(position, candidate) <
          POST_EVOLUTION_OPPORTUNITY.minEggSpacing,
      )
    )
      return false;
    if (
      eggSystem
        .getActiveWorldEggs()
        .some(
          (egg) =>
            distance(position, egg.position) <
            POST_EVOLUTION_OPPORTUNITY.minEggSpacing,
        )
    )
      return false;
    if (
      // Opportunity placement historically uses the default world's cover geometry.
      defaultLevel.bushes.some((bush) => {
        const normalizedX = (position.x - bush.x) / (bush.width * 0.5);
        const normalizedY =
          (position.y - (bush.y - bush.height * 0.44)) / (bush.height * 0.5);
        return Math.hypot(normalizedX, normalizedY) < 0.8;
      })
    )
      return false;
    return true;
  }

  function getOpportunityPositions(
    firstEvolution: boolean,
    count: number,
    targetRegion: string,
  ) {
    const directionSign = nearLevelOpportunitySerial % 2 === 0 ? 1 : -1;
    const selectedZone = chooseOpportunityZone(targetRegion);
    selectedOpportunityZoneId = selectedZone?.id ?? null;
    const zoneCenter = selectedZone
      ? {
          x: (selectedZone.bounds.left + selectedZone.bounds.right) * 0.5,
          y: (selectedZone.bounds.top + selectedZone.bounds.bottom) * 0.5,
        }
      : null;
    const zoneCandidates =
      selectedZone && zoneCenter
        ? [0.55, 0.72, 0.88, 1, 1, 1].map((progress, index) => {
            const spacing = (index % 2 ? -1 : 1) * (index < 4 ? 90 : 150);
            const x = player.x + (zoneCenter.x - player.x) * progress + spacing;
            const y = player.y + (zoneCenter.y - player.y) * progress;
            return {
              x: Math.min(
                selectedZone.bounds.right - 55,
                Math.max(selectedZone.bounds.left + 55, x),
              ),
              y: Math.min(
                selectedZone.bounds.bottom - 55,
                Math.max(selectedZone.bounds.top + 55, y),
              ),
            };
          })
        : [];
    const deterministic =
      zoneCandidates.length > 0
        ? zoneCandidates
        : firstEvolution
          ? getActiveLevelDesign().eggs.postFirstEvolutionPositions
          : [
              { x: 0, y: -430 },
              { x: -170, y: -550 },
              { x: 175, y: -620 },
              { x: -35, y: -735 },
              { x: 245, y: -805 },
              { x: -255, y: -885 },
              { x: 65, y: -990 },
              { x: -155, y: -1100 },
              { x: 295, y: -1080 },
              { x: -330, y: -980 },
              { x: 390, y: -910 },
            ].map((offset) => ({
              x: player.x + offset.x * directionSign,
              y: player.y + offset.y,
            }));
    const candidates = firstEvolution
      ? deterministic
      : [...deterministic].sort(
          (a, b) => distance(a, player.position) - distance(b, player.position),
        );
    const chosen: Point[] = [];
    for (const candidate of candidates) {
      if (chosen.length >= count) break;
      if (
        isValidOpportunityPosition(candidate, chosen) &&
        (zoneCandidates.length === 0 ||
          isOffscreenSafeOpportunityPosition(candidate))
      ) {
        chosen.push(candidate);
      }
    }
    // Keep the breadcrumb on screen even when the fixed first-evolution layout
    // is partially outside the current camera framing.
    if (
      chosen.length === 0 ||
      chosen.length < count ||
      !isVisibleOpportunityPosition(chosen[0])
    ) {
      const fallbackCandidates = [
        { x: player.x - 120, y: player.y - 420 },
        { x: player.x + 120, y: player.y - 520 },
        { x: player.x, y: player.y - 650 },
        { x: player.x - 190, y: player.y - 760 },
        { x: player.x + 210, y: player.y - 840 },
      ];
      for (const candidate of fallbackCandidates) {
        if (chosen.length >= count) break;
        if (
          isValidOpportunityPosition(candidate, chosen) &&
          (!selectedZone || isOffscreenSafeOpportunityPosition(candidate))
        )
          chosen.push(candidate);
      }
    }
    if (chosen.length > 0 && selectedZone) {
      reserveZone(
        selectedZone,
        time,
        PACING_DIRECTOR_CONFIG.opportunityTimeout,
        PACING_DIRECTOR_CONFIG.zoneCooldown,
        opportunityZoneRuntime,
      );
      recentOpportunityZones = [
        selectedZone.id,
        ...recentOpportunityZones,
      ].slice(0, PACING_DIRECTOR_CONFIG.recentZoneHistorySize);
    }
    chosen.sort(
      (a, b) =>
        Number(isVisibleOpportunityPosition(b)) -
        Number(isVisibleOpportunityPosition(a)),
    );
    return chosen;
  }

  function queueDirectorOpportunity(decision: PacingDecision) {
    nearLevelOpportunitySerial += 1;
    const firstEvolution =
      decision.reason === "POST_EVOLUTION" && progression.stageIndex === 1;
    const targetCount = firstEvolution
      ? Math.min(POST_EVOLUTION_OPPORTUNITY.firstEvolutionEggCountMax, 10)
      : decision.type === "EggBreadcrumb"
        ? 3
        : decision.type === "ExplorationBreadcrumb"
          ? 5
          : POST_EVOLUTION_OPPORTUNITY.normalEggCount;
    const availableSlots = Math.max(
      0,
      eggSystem.activeTarget - eggSystem.countActiveWorldEggs(),
    );
    if (availableSlots === 0) return false;
    const positions = getOpportunityPositions(
      firstEvolution,
      Math.min(targetCount, availableSlots),
      decision.targetRegion,
    );
    if (positions.length === 0) return false;
    if (PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[PacingDirector] opportunity spawn", {
        reason: decision.reason,
        intent: decision.targetRegion,
        zoneId: selectedOpportunityZoneId,
        offscreen: positions.every(isOffscreenSafeOpportunityPosition),
        allowedTypes: getActiveLevelDesign().pacing.opportunityZones.find(
          (zone) => zone.id === selectedOpportunityZoneId,
        )?.allowedOpportunityTypes,
      });
    }
    postEvolutionOpportunity = {
      positions,
      elapsed: -POST_EVOLUTION_OPPORTUNITY.triggerDelay,
      nextIndex: 0,
      stageIndex: progression.stageIndex,
      zoneId: selectedOpportunityZoneId,
      discovered: false,
    };
    return true;
  }

  function updatePostEvolutionOpportunity(dt: number) {
    if (!postEvolutionOpportunity) return;
    postEvolutionOpportunity.elapsed += dt;
    if (
      !postEvolutionOpportunity.discovered &&
      postEvolutionOpportunity.positions.some(isVisibleOpportunityPosition)
    ) {
      postEvolutionOpportunity.discovered = true;
      if (PACING_DIRECTOR_CONFIG.debug) {
        console.debug("[PacingDirector] opportunityDiscovered", {
          zoneId: postEvolutionOpportunity.zoneId,
          type: "NORMAL_EGG",
        });
      }
    }
    while (
      postEvolutionOpportunity.nextIndex <
        postEvolutionOpportunity.positions.length &&
      postEvolutionOpportunity.elapsed >=
        postEvolutionOpportunity.nextIndex *
          POST_EVOLUTION_OPPORTUNITY.spawnInterval
    ) {
      const position =
        postEvolutionOpportunity.positions[postEvolutionOpportunity.nextIndex];
      eggSystem.spawnEgg(position, postEvolutionOpportunity.stageIndex, {
        source: "CLUSTER",
      });
      postEvolutionOpportunity.nextIndex += 1;
    }
    if (
      postEvolutionOpportunity.nextIndex >=
      postEvolutionOpportunity.positions.length
    ) {
      postEvolutionOpportunity = null;
    }
  }

  function spawnFugitiveJackpot(position: Point) {
    if (!hasCreature()) return;
    spawnFugitiveExplosion(position);
    contextualPowerUpPending = "FUGITIVE";
    contextualPowerUpRequestedAt = time;
    const count = FUGITIVE_EGG_CONFIG.jackpotEggCount;
    fugitiveInterest = {
      position: { ...position },
      availableAt: time + FUGITIVE_EGG_CONFIG.rivalInterestDelay,
      expiresAt: time + FUGITIVE_EGG_CONFIG.rivalInterestDelay + 3,
    };
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
      const distanceFromCenter =
        FUGITIVE_EGG_CONFIG.jackpotMinRadius +
        Math.random() *
          (FUGITIVE_EGG_CONFIG.jackpotMaxRadius -
            FUGITIVE_EGG_CONFIG.jackpotMinRadius);
      const egg = eggSystem.spawnEgg(
        {
          x: position.x + Math.cos(angle) * distanceFromCenter * 0.55,
          y: position.y + Math.sin(angle) * distanceFromCenter * 0.55,
        },
        progression.stageIndex,
        {
          source: "FUGITIVE_JACKPOT",
          type: "NORMAL",
          coinValue: 1,
          progressionValue: 1,
        },
      );
      const launchSpeed = 520 + Math.random() * 240;
      jackpotBurstEggs.set(egg, {
        egg,
        vx: Math.cos(angle) * launchSpeed,
        vy: Math.sin(angle) * launchSpeed,
        elapsed: 0,
        duration: 1.05,
      });
    }
    pickupFlash = 0.32;
    shakeCamera(0.42, 8);
    if (PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[FUGITIVE] Captured", {
        jackpotEggsSpawned: count,
        playerStackAtCapture: carried,
      });
    }
  }

  function spawnFugitiveExplosion(position: Point) {
    for (const particle of fugitiveExplosionParticles)
      particle.sprite.destroy();
    fugitiveExplosionParticles.length = 0;
    fugitiveExplosionElapsed = 0;
    fugitiveExplosionFlash.position.set(position.x, position.y);
    fugitiveExplosionRing.position.set(position.x, position.y);
    fugitiveExplosionFlash.visible = true;
    fugitiveExplosionRing.visible = true;
    for (let i = 0; i < 48; i += 1) {
      const angle = (i / 48) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
      const speed = 150 + (i % 6) * 24 + Math.random() * 80;
      const color = FUGITIVE_RAINBOW_COLORS[i % FUGITIVE_RAINBOW_COLORS.length];
      const particle = new Graphics()
        .star(0, 0, 5 + (i % 3), 4, 1.8)
        .fill({ color, alpha: 0.95 });
      particle.position.set(position.x, position.y);
      fugitiveExplosionFx.addChild(particle);
      fugitiveExplosionParticles.push({
        sprite: particle,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        life: 0.62 + (i % 4) * 0.08,
        maxLife: 0.62 + (i % 4) * 0.08,
        drag: 0.86 + (i % 3) * 0.025,
      });
    }
  }

  function updateFugitiveExplosion(dt: number) {
    if (
      fugitiveExplosionElapsed >= 0.95 &&
      fugitiveExplosionParticles.length === 0
    )
      return;
    fugitiveExplosionElapsed += dt;
    const progress = Math.min(1, fugitiveExplosionElapsed / 0.95);
    const eased = 1 - (1 - progress) ** 3;
    fugitiveExplosionFlash
      .clear()
      .circle(0, 0, 24 + eased * 92)
      .fill({
        color: 0xfff5d0,
        alpha: Math.max(0, 0.62 * (1 - progress) ** 1.7),
      });
    fugitiveExplosionRing
      .clear()
      .circle(0, 0, 30 + eased * 175)
      .stroke({
        color:
          FUGITIVE_RAINBOW_COLORS[
            Math.floor(fugitiveExplosionElapsed * 18) %
              FUGITIVE_RAINBOW_COLORS.length
          ],
        alpha: Math.max(0, 0.9 * (1 - progress)),
        width: 7 - progress * 4,
      });
    for (let i = fugitiveExplosionParticles.length - 1; i >= 0; i -= 1) {
      const particle = fugitiveExplosionParticles[i];
      particle.life -= dt;
      particle.vx *= Math.pow(particle.drag, dt * 60);
      particle.vy = particle.vy * Math.pow(particle.drag, dt * 60) + 110 * dt;
      particle.sprite.x += particle.vx * dt;
      particle.sprite.y += particle.vy * dt;
      particle.sprite.rotation += dt * 6;
      particle.sprite.alpha = Math.max(0, particle.life / particle.maxLife);
      particle.sprite.scale.set(
        0.75 + (particle.life / particle.maxLife) * 0.8,
      );
      if (particle.life <= 0) {
        particle.sprite.destroy();
        fugitiveExplosionParticles.splice(i, 1);
      }
    }
    if (progress >= 1 && fugitiveExplosionParticles.length === 0) {
      fugitiveExplosionFlash.visible = false;
      fugitiveExplosionRing.visible = false;
    }
  }

  function updateJackpotBurst(dt: number) {
    for (const [egg, burst] of jackpotBurstEggs) {
      if (!egg.visible || egg.parent !== eggLayer) {
        jackpotBurstEggs.delete(egg);
        continue;
      }
      burst.elapsed += dt;
      if (burst.start && burst.target) {
        const progress = Math.min(1, burst.elapsed / burst.duration);
        const eased = 1 - (1 - progress) ** 3;
        const arc = Math.sin(progress * Math.PI) * 54;
        egg.x = burst.start.x + (burst.target.x - burst.start.x) * eased;
        egg.y = burst.start.y + (burst.target.y - burst.start.y) * eased - arc;
      } else {
        egg.x += burst.vx * dt;
        egg.y += burst.vy * dt;
        const drag = Math.max(0, 1 - dt * 4.5);
        burst.vx *= drag;
        burst.vy *= drag;
      }
      if (burst.elapsed >= burst.duration) jackpotBurstEggs.delete(egg);
    }
  }

  function spawnDebugSpecialEgg(type: SpecialEggType) {
    spawnDirectedSpecialEgg(
      {
        type: "SpecialEgg",
        reason: "DEAD_MOMENT",
        targetRegion: getCurrentRegion(player.y),
        channel: "SURPRISE",
        category: "POWER_UP",
        intensity: "MEDIUM",
      },
      type,
      true,
    );
  }

  function spawnDebugFugitive() {
    fugitiveSystem.spawn({
      x: Math.min(
        PLAYABLE_BOUNDS.right - 120,
        Math.max(PLAYABLE_BOUNDS.left + 120, player.x + 420),
      ),
      y: Math.max(PLAYABLE_BOUNDS.top + 120, player.y - 180),
    });
  }

  function spawnDebugCoinEgg() {
    eggSystem.spawnEgg(
      {
        x: goldMineSystem.getPosition().x + 90,
        y: goldMineSystem.getPosition().y,
      },
      progression.stageIndex,
      {
        type: "COIN",
        coinValue: 10,
        progressionValue: 1,
        source: "GOLD_MINE",
      },
    );
  }

  function spawnDemonstrationFormation(center: Point, type: SpecialEggType) {
    const formation =
      type === SpecialEggType.Magnet
        ? getActiveLevelDesign().powerUps.formations.magnet
        : getActiveLevelDesign().powerUps.formations.range;
    for (let i = 0; i < formation.count; i += 1) {
      const angle = (i / formation.count) * Math.PI * 2;
      const position = {
        x: center.x + Math.cos(angle) * formation.radius,
        y: center.y + Math.sin(angle) * formation.radius,
      };
      if (
        position.x < PLAYABLE_BOUNDS.left + 80 ||
        position.x > PLAYABLE_BOUNDS.right - 80 ||
        position.y < PLAYABLE_BOUNDS.top + 80 ||
        position.y > PLAYABLE_BOUNDS.bottom - 80
      )
        continue;
      eggSystem.spawnEgg(position, progression.stageIndex, {
        type: "NORMAL",
        coinValue: 1,
        progressionValue: 1,
        source: "CLUSTER",
      });
    }
  }

  function spawnNormalPowerUp(type: SpecialEggType, position: Point) {
    if (!getActiveLevelDesign().powerUps.enabledTypes.includes(type)) return false;
    if (normalPowerUpEntities.has(type)) return false;
    const entity = specialEggSystem.spawn(type, position, {
      opportunityId: `normal-pool-${type.toLowerCase()}-${time.toFixed(2)}`,
      zoneId: getLogicalRegion(position),
    });
    normalPowerUpEntities.set(type, entity);
    if (type === SpecialEggType.Magnet && !magnetFormationDelivered) {
      magnetFormationDelivered = true;
      spawnDemonstrationFormation(position, type);
    }
    if (type === SpecialEggType.Range && !rangeFormationDelivered) {
      rangeFormationDelivered = true;
      spawnDemonstrationFormation(position, type);
    }
    return true;
  }

  function findNormalPowerUpPosition(type: SpecialEggType) {
    const occupiedRegions = new Set(
      [...normalPowerUpEntities.values()].map((entity) =>
        getLogicalRegion(entity.container.position),
      ),
    );
    const powerUpDesign = getActiveLevelDesign().powerUps;
    const allowedRegions =
      powerUpDesign.allowedRegionsByType?.[type as keyof typeof powerUpDesign.allowedRegionsByType] ??
      powerUpDesign.allowedRegions;
    const availableRegions = allowedRegions.filter(
      (region) => !occupiedRegions.has(region),
    );
    const shuffled = [...availableRegions].sort(() => Math.random() - 0.5);
    for (const region of shuffled) {
      const bounds = getLogicalRegionBounds(region);
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const position = {
          x:
            bounds.left +
            110 +
            Math.random() * Math.max(1, bounds.right - bounds.left - 220),
          y:
            bounds.top +
            110 +
            Math.random() * Math.max(1, bounds.bottom - bounds.top - 220),
        };
        if (
          isOffscreenSafeOpportunityPosition(position) &&
          !specialEggSystem.entities.some(
            (entity) =>
              entity !== normalPowerUpEntities.get(type) &&
              distance(entity.container.position, position) < 260,
          ) &&
          distance(base.position, position) >= 360 &&
          !enemySystem.enemyBases.some(
            (enemyBase) => distance(enemyBase.position, position) < 360,
          )
        )
          return position;
      }
    }
    return null;
  }

  function spawnInitialPowerUps() {
    if (initialPowerUpsSpawned) return;
    for (const placement of getActiveLevelDesign().powerUps.initialPlacements) {
      spawnNormalPowerUp(placement.type as SpecialEggType, placement.position);
    }
    initialPowerUpsSpawned = true;
    firstPowerUpDelivered = true;
  }

  function tryRespawnNormalPowerUps() {
    for (const type of [...pendingNormalPowerUpRespawns]) {
      const position = findNormalPowerUpPosition(type);
      if (!position) continue;
      if (spawnNormalPowerUp(type, position))
        pendingNormalPowerUpRespawns.delete(type);
    }
  }

  let activeLevelDesignId = getActiveLevelDesign().worldId;
  function syncActiveLevelDesign() {
    const design = getActiveLevelDesign();
    if (design.worldId === activeLevelDesignId) return;
    activeLevelDesignId = design.worldId;
    opportunityZoneRuntime = createZoneRuntime(design.pacing.opportunityZones);
    recentOpportunityZones = [];
    selectedOpportunityZoneId = null;
    postEvolutionOpportunity = null;
    pendingNormalPowerUpRespawns.clear();
    specialEggSystem.clear();
    normalPowerUpEntities.clear();
    fugitiveSystem.clear();
    evolution3FugitiveTriggered = false;
    firstFugitiveDueAt = null;
    lateFugitiveBatchTriggered = false;
    initialPowerUpsSpawned = false;
    spawnInitialPowerUps();
  }

  // TEMPORARY QA SHOWCASE: press T to place every action egg, a coin egg,
  // the fugitive and the Gold Mine together below/right of the nest.
  function spawnDebugFeatureShowcase() {
    const origin = { x: base.x + 520, y: base.y + 140 };
    specialEggSystem.clear();
    fugitiveSystem.clear();
    const powerUpPositions: Array<[SpecialEggType, Point]> = [
      [SpecialEggType.Speed, { x: origin.x, y: origin.y }],
      [SpecialEggType.Range, { x: origin.x + 150, y: origin.y }],
      [SpecialEggType.Magnet, { x: origin.x + 300, y: origin.y }],
      [SpecialEggType.Orbit, { x: origin.x + 450, y: origin.y }],
    ];
    for (const [type, position] of powerUpPositions) {
      specialEggSystem.spawn(type, position, {
        opportunityId: "debug-showcase",
      });
    }
    fugitiveSystem.spawn({ x: origin.x + 600, y: origin.y });
    eggSystem.spawnEgg(
      { x: origin.x + 180, y: origin.y + 180 },
      progression.stageIndex,
      { type: "COIN", coinValue: 10, progressionValue: 1, source: "GOLD_MINE" },
    );
    goldMineSystem.debugPlace({ x: origin.x + 650, y: origin.y + 220 });
    if (PACING_DIRECTOR_CONFIG.debug) {
      console.debug(
        "[TEMP SHOWCASE] Power-ups, fugitive, coin and Gold Mine spawned",
        { origin },
      );
    }
  }

  function spawnDirectedSpecialEgg(
    decision: PacingDecision,
    type: SpecialEggType,
    contextual = false,
  ) {
    if (!getActiveLevelDesign().powerUps.enabledTypes.includes(type)) return false;
    if (
      (!contextual && powerUpManager.getActive(type)) ||
      (!contextual &&
        specialEggSystem.entities.some((entity) => entity.type === type))
    )
      return false;
    const opportunityType =
      type === SpecialEggType.Range
        ? "RANGE_EGG"
        : type === SpecialEggType.Orbit
          ? "ORBIT_EGG"
          : type === SpecialEggType.Magnet
            ? "MAGNET_EGG"
            : "SPEED_EGG";
    const zones = getAvailableZones(
      opportunityType,
      time,
      opportunityZoneRuntime,
      getActiveLevelDesign().pacing.opportunityZones,
    ).filter((zone) => {
      const center = {
        x: (zone.bounds.left + zone.bounds.right) * 0.5,
        y: (zone.bounds.top + zone.bounds.bottom) * 0.5,
      };
      return (
        isAllowedLogicalRegion(center, getActiveLevelDesign().powerUps.allowedRegions) &&
        (zone.region === decision.targetRegion ||
          decision.reason === "DEAD_MOMENT")
      );
    });
    const toCandidate = (
      zone: import("./config/game-config").OpportunitySpawnZone,
      offscreenOnly: boolean,
    ) => {
      const center = {
        x: (zone.bounds.left + zone.bounds.right) * 0.5,
        y: (zone.bounds.top + zone.bounds.bottom) * 0.5,
      };
      const progress = 0.62;
      const sideOffset =
        zone.side === "LEFT" ? -115 : zone.side === "RIGHT" ? 115 : 0;
      const position = {
        x: Math.min(
          zone.bounds.right - 70,
          Math.max(
            zone.bounds.left + 70,
            player.x + (center.x - player.x) * progress + sideOffset,
          ),
        ),
        y: Math.min(
          zone.bounds.bottom - 70,
          Math.max(
            zone.bounds.top + 70,
            player.y + (center.y - player.y) * progress,
          ),
        ),
      };
      return {
        zone,
        position,
        valid:
          distance(position, player.position) >= (offscreenOnly ? 420 : 260) &&
          distance(position, player.position) <= 1250 &&
          (!offscreenOnly || isOffscreenSafeOpportunityPosition(position)) &&
          specialEggSystem.entities.every(
            (entity) => distance(entity.container.position, position) >= 260,
          ),
      };
    };
    const primaryCandidates = zones.map((zone) => toCandidate(zone, true));
    const fallbackZones = getAvailableZones(
      opportunityType,
      time,
      opportunityZoneRuntime,
      getActiveLevelDesign().pacing.opportunityZones,
    ).filter((zone) => !zones.includes(zone));
    const fallbackCandidates = fallbackZones.map((zone) =>
      toCandidate(zone, false),
    );
    const selected = [...primaryCandidates, ...fallbackCandidates].find(
      (candidate) => candidate.valid,
    );
    if (PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[Director] PowerUp Spawn Attempt", {
        candidate: type,
        eligible: true,
        positionCandidates:
          primaryCandidates.length + fallbackCandidates.length,
        rejected: [...primaryCandidates, ...fallbackCandidates].filter(
          (candidate) => !candidate.valid,
        ).length,
        fallbackUsed: selected ? !primaryCandidates.includes(selected) : false,
        result: selected ? "SUCCESS" : "FAIL",
      });
    }
    if (!selected) return false;
    reserveZone(
      selected.zone,
      time,
      PACING_DIRECTOR_CONFIG.opportunityTimeout,
      PACING_DIRECTOR_CONFIG.zoneCooldown,
      opportunityZoneRuntime,
    );
    const entity = specialEggSystem.spawn(type, selected.position, {
      opportunityId: `${type.toLowerCase()}-${time.toFixed(2)}`,
      zoneId: selected.zone.id,
    });
    sessionTelemetry.record(time, "POWER_UP_SPAWNED", "MEDIUM", type);
    powerUpsDelivered += 1;
    lastPowerUpDeliveredTime = time;
    if (PACING_DIRECTOR_CONFIG.debug) {
      console.debug(`[${type.toUpperCase()} EGG] Spawned`, {
        zone: selected.zone.id,
        reason:
          decision.reason === "EXPLORATION_STALL"
            ? "ExplorationOpportunity"
            : decision.reason,
        id: entity.id,
      });
    }
    return true;
  }

  function spawnDirectedFugitive(decision: PacingDecision) {
    if (!hasCreature()) return false;
    if (
      !getActiveLevelDesign().fugitive.enabled ||
      fugitiveSystem.active ||
      firstFugitiveDueAt !== null ||
      progression.stageIndex < getActiveLevelDesign().fugitive.firstSpawnLocalEvolution
    ) return false;
    const zones = getAvailableZones(
      "FUGITIVE_EGG",
      time,
      opportunityZoneRuntime,
      getActiveLevelDesign().pacing.opportunityZones,
    ).filter((zone) => {
      const center = {
        x: (zone.bounds.left + zone.bounds.right) * 0.5,
        y: (zone.bounds.top + zone.bounds.bottom) * 0.5,
      };
      return (
        isAllowedLogicalRegion(center, getActiveLevelDesign().fugitive.allowedRegions) &&
        (zone.region === decision.targetRegion ||
          decision.reason === "DEAD_MOMENT")
      );
    });
    const candidates = zones
      .map((zone) => {
        const center = {
          x: (zone.bounds.left + zone.bounds.right) * 0.5,
          y: (zone.bounds.top + zone.bounds.bottom) * 0.5,
        };
        const position = {
          x: Math.min(
            zone.bounds.right - 100,
            Math.max(
              zone.bounds.left + 100,
              player.x + (center.x - player.x) * 0.72,
            ),
          ),
          y: Math.min(
            zone.bounds.bottom - 100,
            Math.max(
              zone.bounds.top + 100,
              player.y + (center.y - player.y) * 0.72,
            ),
          ),
        };
        return { zone, position };
      })
      .filter(
        ({ position }) =>
          distance(position, player.position) >= 620 &&
          distance(position, player.position) <= 1250 &&
          isOffscreenSafeOpportunityPosition(position),
      );
    const selected = candidates[0];
    if (!selected) return false;
    reserveZone(
      selected.zone,
      time,
      PACING_DIRECTOR_CONFIG.opportunityTimeout,
      FUGITIVE_EGG_CONFIG.cooldown,
      opportunityZoneRuntime,
    );
    fugitiveSystem.spawn(selected.position);
    sessionTelemetry.record(time, "FUGITIVE_SPAWNED", "MACRO");
    if (PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[FUGITIVE] Spawned", {
        zone: selected.zone.id,
        reason: decision.reason,
      });
    }
    return true;
  }

  function tryReleaseFirstFugitive() {
    if (!hasCreature()) return;
    if (firstFugitiveDueAt === null || fugitiveSystem.active) return;
    if (time < firstFugitiveDueAt && !firstUpgradeCompleted) return;
    fugitiveSystem.spawn(getInitialFugitivePosition());
    firstFugitiveDueAt = null;
    evolution3FugitiveTriggered = true;
    sessionTelemetry.record(time, "FUGITIVE_SPAWNED", "MACRO", "EVOLUTION_3");
  }

  function getInitialFugitivePosition(): Point {
    const design = getActiveLevelDesign();
    if (!getActiveWorld().firstFugitiveFromRegions) {
      return {
        x: Math.max(
          PLAYABLE_BOUNDS.left + 120,
          Math.min(PLAYABLE_BOUNDS.right - 120, player.x + 150),
        ),
        y: Math.max(PLAYABLE_BOUNDS.top + 160, player.y - 720),
      };
    }
    const regions =
      design.fugitive.initialSpawnRegions ?? design.fugitive.allowedRegions;
    const candidates = regions.map((region) => {
      const bounds = getLogicalRegionBounds(region);
      return {
        x: (bounds.left + bounds.right) * 0.5,
        y: (bounds.top + bounds.bottom) * 0.5,
      };
    });
    return (
      candidates.find((position) => isOffscreenSafeOpportunityPosition(position)) ??
      candidates[0] ?? {
        x: Math.max(
          PLAYABLE_BOUNDS.left + 120,
          Math.min(PLAYABLE_BOUNDS.right - 120, player.x + 150),
        ),
        y: Math.max(
          PLAYABLE_BOUNDS.top + 160,
          player.y - 720,
        ),
      }
    );
  }

  function getFugitiveBatchPositions(): Point[] {
    const nestRegion = getLogicalRegion(getActiveLevelDesign().nest.position);
    const regions = ["TL", "TC", "TR", "ML", "MC", "MR", "BL", "BC", "BR"] as const;
    return regions
      .filter((region) => region !== nestRegion)
      .map((region) => {
        const bounds = getLogicalRegionBounds(region);
        return {
          x: (bounds.left + bounds.right) * 0.5,
          y: (bounds.top + bounds.bottom) * 0.5,
        };
      });
  }

  function trySpawnContextualPowerUp() {
    if (!hasCreature()) return;
    if (
      !contextualPowerUpPending ||
      carried < getActiveLevelDesign().powerUps.contextual.minimumCarriedEggs ||
      time - contextualPowerUpRequestedAt <
        getActiveLevelDesign().powerUps.contextual.minimumDelay ||
      specialEggSystem.entities.some(
        (entity) => !normalPowerUpEntities.has(entity.type),
      ) ||
      fugitiveSystem.active ||
      depositing ||
      evolving
    )
      return;
    const type =
      Math.random() < 0.5 ? SpecialEggType.Speed : SpecialEggType.Orbit;
    const delivered = spawnDirectedSpecialEgg(
      {
        type: "SpecialEgg",
        reason: "DEAD_MOMENT",
        targetRegion: getCurrentRegion(player.y),
        specialEggType: type,
        channel: "SURPRISE",
        category: "POWER_UP",
        intensity: "MEDIUM",
      },
      type,
      true,
    );
    if (delivered) contextualPowerUpPending = null;
  }
  spawnInitialPowerUps();
  getActiveLevelDesign().eggs.initialPositions.forEach((position) =>
    eggSystem.spawnEgg(position, 0),
  );
  const input = { x: 0, y: 0 };
  let gameplayStarted = false;
  let sdkAdPlaying = false;
  const startGameplay = () => {
    if (gameplayStarted) return;
    gameplayStarted = true;
    poki.gameplayStart();
    void preloadUpgradeAssets();
  };
  let joystickCenter: Point = { x: 0, y: 0 };
  let joystickActive = false;

  const guardSystem = createGuardSystem({
    world,
    eggLayer,
    eggSystem,
    getPlayerPosition: () => player.position,
    getPlayerVisible: () => !playerHidden,
    getPlayerEvolution: () => progression.stageIndex + 1,
    getWorldId: () => levelManager.activeId ?? "",
    getPlayerNest: () => getActiveLevelDesign().nest.position,
    getRivalNests: () => getActiveLevelDesign().rivals.bases,
    getHideouts: () => [
      ...(getActiveLevelDesign().hideouts ?? []),
      ...getActiveBushes().map((bush) => ({ x: bush.x, y: bush.y })),
    ],
    getMinePositions: () => [GOLD_MINE_CONFIG.center, ...GOLD_MINE_CONFIG.spawnLocations],
    getStageIndex: () => progression.stageIndex,
    getTime: () => time,
    label: worldLabel,
  });

  const enemySystem = createEnemySystem({
    world,
    eggLayer,
    eggSystem,
    enemyFrames: [Texture.EMPTY],
    enemyNestFrames: defaultWorld.rivalVisuals.enemyNestFrames.map(assetRegistry.get),
    playerCloudTexture,
    label,
    getPlayerPosition: () => player.position,
    getTime: () => time,
    getCarriedEggScale,
    getPlayerEvolution: () => progression.stageIndex + 1,
    getRivals: selection.rivals,
    getRivalWorld: () => levelManager.activeId ?? undefined,
    isGuardEngaged: () => guardSystem.isEngaged(),
    onRivalGrowth: (position) => {
      const { x, y } = world.toGlobal(position);
      const margin = RIVAL_SETTINGS.growthSoundScreenMargin;
      if (x >= -margin && x <= app.screen.width + margin &&
          y >= -margin && y <= app.screen.height + margin) {
        evolutionRevealSfx();
      }
    },
    getWorldInterest: (enemyPosition): GoldMineInterest | null => {
      const mineInterest = goldMineSystem.getInterestTarget();
      const fugitiveTarget =
        fugitiveInterest &&
        time >= fugitiveInterest.availableAt &&
        time <= fugitiveInterest.expiresAt
          ? {
              position: fugitiveInterest.position,
              strength: 1.1,
          radius: getActiveLevelDesign().fugitive.enemyContestMaximumDistance,
              type: "FUGITIVE_JACKPOT" as const,
            }
          : null;
      const interest = mineInterest ?? fugitiveTarget;
      if (!interest) return null;
      const nearest = enemies
        .filter((enemy) => enemy.container.visible && !enemy.depositing && enemy.stage !== "king")
        .sort(
          (a, b) =>
            Math.hypot(
              a.container.x - interest.position.x,
              a.container.y - interest.position.y,
            ) -
            Math.hypot(
              b.container.x - interest.position.x,
              b.container.y - interest.position.y,
            ),
        )[0];
      if (!nearest) return null;
      const nearestDistance = Math.hypot(
        nearest.container.x - interest.position.x,
        nearest.container.y - interest.position.y,
      );
      const requestedDistance = Math.hypot(
        enemyPosition.x - interest.position.x,
        enemyPosition.y - interest.position.y,
      );
      return requestedDistance <= interest.radius &&
        nearestDistance <= interest.radius &&
        Math.abs(requestedDistance - nearestDistance) < 1
        ? interest
        : null;
    },
    onEnemyCollectedEgg: () => {
      eggRespawnPending = true;
    },
    onPlayerCarriedCountChanged: (count) => {
      carried = count;
    },
    getRivalLayout: () => getActiveLevelDesign().rivals,
    getRivalVisuals: () => {
      const enemyFrames = levelManager.activeId ? selection.rivals(levelManager.activeId).map(getCreatureFallback) : [];
      const { enemyNestFrames, cloudTextures, ...style } = getActiveWorld().rivalVisuals;
      return {
        ...style,
        enemyFrames: enemyFrames.length ? enemyFrames : [Texture.EMPTY],
        enemyNestFrames: enemyNestFrames.map(assetRegistry.get),
        cloudTextures: cloudTextures?.map((id) => id === null ? null : assetRegistry.get(id)),
      };
    },
    onPlayerRobbed: (enemy) => {
      thief = enemy;
      milestones.reach("tutorial:first-robbery");
    },
    onRedIntroSteal: () => {
      if (!enemyTutorialShown) enemyTutorialPending = true;
      if (!redIntroChaseCompleted) {
        redIntroChaseCompleted = true;
        redIntroChaseHadEggs = false;
      }
    },
  });
  const { enemies, nestSprites } = enemySystem;
  const actorShadows = createActorShadows(world);
  function updateActorShadows() {
    const { first, last } = SHADOW_DROP.creature;
    const playerDrop =
      first + (last - first) * Math.min(1, progression.stageIndex / (PLAYER_CREATURE_EVOLUTIONS - 1));
    const eggSprites = eggSystem.eggs
      .map((egg) => egg.children[0])
      .filter((child): child is Sprite => child instanceof Sprite);
    const posed = [...enemySystem.getPosedShadows(first, last), ...guardSystem.getPosedShadows(last)];
    const playerShadow = playerSystem.getPosedShadow(playerDrop);
    if (playerShadow) posed.push(playerShadow);
    actorShadows.update([
      { sprite: nestSprite, drop: SHADOW_DROP.nest },
      ...nestSprites.map((sprite) => ({ sprite, drop: SHADOW_DROP.nest })),
      ...worldObjects.shadowCasters(),
      ...(progression.isPortalActive
        ? [{ sprite: basePreviewEvolution, drop: SHADOW_DROP.portal }]
        : []),
      ...eggSprites.map((sprite) => ({ sprite, drop: SHADOW_DROP.egg })),
      ...enemies.flatMap(({ cloud, art }) =>
        [cloud, art].map((sprite) => ({ sprite, drop: first })),
      ),
      ...[playerSystem.playerCloud, playerSystem.playerEvolution].map((sprite) => ({
        sprite,
        drop: playerDrop,
      })),
    ], posed);
  }
  // A vegetação fica na frente dos personagens e dos ovos no mapa.
  // Rival nests belong above the ground, but behind eggs, characters and
  // vegetation. They must not visually cover the gameplay actors.
  // The level terrain is always the backmost world layer. Keeping this
  // container at index 0 prevents later enemy/mine ordering from covering
  // the player and other gameplay entities when the next world is activated.
  world.setChildIndex(levelLayers, 0);
  const obstacleLayerIndex = 1;
  for (const enemyBase of enemySystem.enemyBases) {
    world.setChildIndex(enemyBase, obstacleLayerIndex);
  }
  // Keep the Gold Mine above the ground, but below vegetation and gameplay actors.
  world.setChildIndex(goldMineLayer, obstacleLayerIndex);
  world.addChildAt(actorShadows.layer, obstacleLayerIndex);
  // Bushes are foreground cover and must render above gameplay actors.
  for (const level of levels.values()) world.setChildIndex(level.obstacles, world.children.length - 1);
  function refreshProgressionVisuals() {
    const progressionScale = getCurrentVisualScale();
    for (const level of levels.values()) level.refreshVisualScale(progressionScale);
    eggSystem.refreshScales();
    enemySystem.refreshVisualScales(progressionScale);
  }

  function refreshRanking() {
    const scores = [
      { name: "YOU", score: playerCollected },
      { name: "RIVAL 1", score: enemies[0].collected },
      { name: "RIVAL 2", score: enemies[1].collected },
    ].sort((a, b) => b.score - a.score);
    scores.forEach((entry, index) => {
      rankingRows[index].text = `${index + 1}. ${entry.name}  ${entry.score}`;
    });
  }

  function redrawPlayer() {
    playerSystem.redraw();
    refreshProgressionVisuals();
  }
  redrawPlayer();

  function getBushCover(point: Point) {
    return getActiveLevel().getCover(point);
  }

  function updateBushHideFeedback(hidden: boolean) {
    getActiveLevel().setHideFeedback(player.position, hidden);
  }

  function animateCarriedEggsForBush(hiding: boolean) {
    eggSystem.startBushHideAnimation(player.position, hiding, getActiveBushes());
  }

  function updateCarriedEggBushAnimations(dt: number) {
    eggSystem.updateCarriedEggBushAnimations(dt);
  }

  let previewState:
    | { world: LevelId | null; chosen: boolean; skin: number; delivered: number; evolving: boolean; portal: boolean }
    | undefined;
  const creaturePoses = createPlayerCreaturePoses(app.renderer, playerSystem.getCreatureResources, () => {
    previewState = undefined;
    redrawBasePreview();
    refreshEvolutionCreatureSprites();
  });
  let pendingCreatureEvolution: number | undefined;
  function retainCreaturePoses() {
    creaturePoses.retain(selection.player(levelManager.activeId), progression.stageIndex + 1, pendingCreatureEvolution);
  }
  // Keep a clearly readable black remainder on every character preview. The
  // last eggs get a small visual boost, but the mask must never reach 100%:
  // even with one egg remaining, the missing progress stays obvious.
  const CHARACTER_MASK_END_OFFSET = 0.18;
  const CHARACTER_MASK_LAST_EGGS_BOOST = 0.07;
  function redrawBasePreview() {
    const chosen = hasCreature();
    if (
      previewState?.world === levelManager.activeId &&
      previewState.chosen === chosen &&
      previewState.skin === progression.stageIndex &&
      previewState.delivered === baseVisualDelivered &&
      previewState.evolving === evolving &&
      previewState.portal === progression.isPortalActive
    )
      return;
    previewState = {
      world: levelManager.activeId,
      chosen,
      skin: progression.stageIndex,
      delivered: baseVisualDelivered,
      evolving,
      portal: progression.isPortalActive,
    };
    const stages = progression.stages;
    const { portal } = getActiveWorld();
    const portalPreviewWidth = progression.isPortalActive ? portal.nestPreviewWidth : undefined;
    const isPortalPreview = portalPreviewWidth !== undefined;
    if (isPortalPreview) preloadNextWorld();
    const nextIndex = isPortalPreview
      ? stages.length
      : Math.min(progression.stageIndex + 1, stages.length - 1);
    const nextStage = isPortalPreview
      ? {
          ...stages[stages.length - 1],
          threshold: progression.portalEggRequirement ?? stages[stages.length - 1].threshold,
        }
      : stages[nextIndex];
    nestSprite.visible = !isPortalPreview;
    const creaturePose = !isPortalPreview && nextIndex > progression.stageIndex
      ? getEvolutionCreaturePose(nextIndex)
      : undefined;
    const previewTexture = creaturePose ??
      (isPortalPreview ? assetRegistry.get(portal.texture) : getPlayerFallback());
    const threshold = nextStage.threshold;
    const previousThreshold = isPortalPreview
      ? stages[stages.length - 1].threshold
      : stages[Math.max(0, nextIndex - 1)].threshold;
    const progress =
      nextIndex === progression.stageIndex
        ? 0
        : Math.min(
            1,
            Math.max(
              0,
              (baseVisualDelivered - previousThreshold) /
                Math.max(1, threshold - previousThreshold),
            ),
          );
    const isCharacterPreview = !isPortalPreview;
    const remainingPreviewEggs = Math.max(0, threshold - baseVisualDelivered);
    // Level 4 has a much larger silhouette/effect area than the other
    // characters, so its final progress reads better when the fill starts
    // getting the extra push a few eggs earlier.
    const lastEggsBoostWindow = nextIndex === 4 ? 6 : 2;
    const maskProgress = isPortalPreview && progression.isPortalCompleted
      ? 1
      : isCharacterPreview
      ? Math.min(
          1 - CHARACTER_MASK_END_OFFSET,
          progress +
            (remainingPreviewEggs <= lastEggsBoostWindow
              ? CHARACTER_MASK_LAST_EGGS_BOOST
              : 0),
        )
      : progress;
    basePreview.visible = isPortalPreview ||
      (nextIndex > progression.stageIndex && !evolving);
    questionMark.visible = !chosen;
    questionMark.position.set(0, -basePreview.y);
    basePreviewEvolution.visible = chosen;
    basePreviewEvolutionColor.visible = chosen;
    const radius = 37 * nextStage.scale;
    basePreviewEvolution.texture = previewTexture;
    basePreviewEvolutionColor.texture = previewTexture;
    // The hole is at the centre of the nest art, and the portal takes the place of the nest.
    basePreviewEvolution.position.set(0, -basePreview.y);
    if (isPortalPreview) {
      basePreviewEvolution.width = portalPreviewWidth;
      basePreviewEvolution.height = portalPreviewWidth * (previewTexture.height / previewTexture.width);
    } else {
      basePreviewEvolution.width = previewTexture.width;
      basePreviewEvolution.height = previewTexture.height;
    }
    portalProgressText.visible = isPortalPreview;
    portalProgressText.position.copyFrom(basePreviewEvolution.position);
    basePreviewEvolutionColor.position.copyFrom(basePreviewEvolution.position);
    basePreviewEvolutionColor.width = basePreviewEvolution.width;
    basePreviewEvolutionColor.height = basePreviewEvolution.height;
    basePreviewBody.clear();
    if (!isPortalPreview) {
      basePreviewBody.circle(0, 0, radius).fill({ color: 0x05070b, alpha: 0.95 });
    }
    basePreviewEyes.clear();
    if (!isPortalPreview) {
      basePreviewEyes
        .ellipse(-12 * nextStage.scale, -5 * nextStage.scale, 5 * nextStage.scale, 8 * nextStage.scale)
        .fill(0x05070b)
        .ellipse(12 * nextStage.scale, -5 * nextStage.scale, 5 * nextStage.scale, 8 * nextStage.scale)
        .fill(0x05070b);
    }
    const previewWidth = basePreviewEvolutionColor.width;
    const previewHeight = basePreviewEvolutionColor.height;
    const previewX = basePreviewEvolutionColor.x - previewWidth / 2;
    const previewArtTop = basePreviewEvolutionColor.y - previewHeight / 2;
    const previewArtBottom = basePreviewEvolutionColor.y + previewHeight / 2;
    const previewArtHeight = previewArtBottom - previewArtTop;
    basePreviewFillMask
      .clear()
      .rect(
        previewX,
        previewArtBottom - previewArtHeight * maskProgress,
        previewWidth,
        previewArtHeight * maskProgress,
      )
      .fill(0xffffff);
    retainCreaturePoses();
    nestInteractionIndicator.clear();
    const segments = 36;
    for (let i = 0; i < segments; i += 2) {
      const start = (i / segments) * Math.PI * 2;
      const end = ((i + 1) / segments) * Math.PI * 2;
      nestInteractionIndicator
        .moveTo(
          Math.cos(start) * getActiveLevelDesign().nest.interactionRadius,
          Math.sin(start) * getActiveLevelDesign().nest.interactionRadius,
        )
        .arc(0, 0, getActiveLevelDesign().nest.interactionRadius, start, end)
        .stroke({ color: 0xfff2a6, alpha: 0.42, width: 4 });
    }
  }
  redrawBasePreview();

  const ui = new Container();
  app.stage.addChild(ui);
  const header = drawRounded(0x102235, 360, 96, 20);
  header.position.set(window.innerWidth / 2, 58);
  ui.addChild(header);
  header.visible = false;
  const progressText = label("", 17);
  progressText.anchor.set(0.5);
  const progressBadge = new Sprite(hudFrames.progress);
  progressBadge.anchor.set(0.5);
  progressBadge.width = 135;
  progressBadge.height = (135 * 58) / 172;
  progressBadge.position.set(62, 160);
  progressBadge.addChild(progressText);
  // The plate's free area, between the drawn egg and the right edge.
  const PROGRESS_TEXT_AREA = { centerX: 27, y: -4, maxWidth: 72 };
  progressText.position.set(PROGRESS_TEXT_AREA.centerX, PROGRESS_TEXT_AREA.y);
  ui.addChild(progressBadge);
  const stageText = label("", 17, 0x9cf4d2);
  stageText.position.set(-160, 12);
  header.addChild(stageText);
  stageText.visible = false;
  const skinText = label("", 17);
  skinText.position.set(-160, 12);
  header.addChild(skinText);
  const currencyBadge = new Sprite(hudFrames.currency);
  currencyBadge.anchor.set(0.5);
  currencyBadge.width = 135;
  currencyBadge.height = (135 * 62) / 172;
  currencyBadge.position.set(62, 102);
  ui.addChild(currencyBadge);
  const currencyText = label("◆ 0", 19, 0xfff2a6);
  currencyText.anchor.set(0.5);
  currencyText.text = "0";
  currencyText.position.set(20, -2);
  currencyBadge.addChild(currencyText);
  const rankingPanel = new Sprite(hudFrames.ranking);
  rankingPanel.anchor.set(0.5);
  rankingPanel.width = 175;
  rankingPanel.height = (175 * 170) / 278;
  rankingPanel.position.set(window.innerWidth - 88, 75);
  ui.addChild(rankingPanel);
  const rankingRows = [
    label("", 13),
    label("", 13, 0xff6f78),
    label("", 13, 0x9c7dff),
  ];
  rankingRows.forEach((row, index) => {
    row.position.set(-58, -2 + index * 18);
    rankingPanel.addChild(row);
  });

  const upgradeOverlay = new Graphics()
    .rect(0, 0, window.innerWidth, window.innerHeight)
    .fill({ color: 0x000000, alpha: 0.74 });
  upgradeOverlay.eventMode = "static";
  upgradeOverlay.on("pointerdown", (event) => event.stopPropagation());
  ui.addChild(upgradeOverlay);
  const upgradePanel = new Graphics();
  const upgradePanelArt = new Sprite(upgradePanelFrame);
  upgradePanelArt.anchor.set(0.5);
  upgradePanelArt.width = 1000;
  upgradePanelArt.height = 1000;
  upgradePanel.addChildAt(upgradePanelArt, 0);
  upgradePanel.position.set(window.innerWidth / 2, window.innerHeight / 2);
  ui.addChild(upgradePanel);
  upgradePanel.visible = false;
  upgradeOverlay.visible = false;
  const upgradeCurrencyHud = new Container();
  const upgradeCurrencyPill = new Graphics()
    .roundRect(-150, -42, 300, 84, 28)
    .fill(0x0b2035)
    .stroke({ color: 0x315b79, width: 5 });
  upgradeCurrencyHud.addChild(upgradeCurrencyPill);
  const upgradeLoadStatus = label("", 16, 0xfff2a6);
  upgradeLoadStatus.anchor.set(0.5);
  upgradeLoadStatus.visible = false;
  upgradeLoadStatus.eventMode = "static";
  upgradeLoadStatus.cursor = "pointer";
  upgradeLoadStatus.on("pointertap", (event) => {
    event.stopPropagation();
    void preloadUpgradeAssets();
  });
  upgradeLoadStatus.on("pointerdown", (event) => event.stopPropagation());
  ui.addChild(upgradeLoadStatus);
  const upgradeHeader = new Graphics()
    .roundRect(-220, -275, 440, 104, 26)
    .fill(0x294a68)
    .stroke({ color: 0x557997, width: 5 });
  upgradeHeader.visible = false;
  upgradePanel.addChild(upgradeHeader);
  const upgradeTitle = label("UPGRADES", 34, 0xfff0d1);
  upgradePanel.addChild(upgradeTitle);
  const upgradeText = label("", 14, 0xd3e9ed);
  upgradeText.position.set(-134, -48);
  upgradePanel.addChild(upgradeText);
  upgradeTitle.text = "UPGRADES";
  upgradeTitle.style.fontSize = 72;
  upgradeTitle.anchor.set(0.5);
  upgradeTitle.position.set(0, -380);
  upgradeTitle.style.fontWeight = "900";
  const upgradeCurrencyText = label("0", 36, 0xfff2a6);
  upgradeCurrencyText.anchor.set(0.5);
  upgradeCurrencyText.style.fontSize = 52;
  upgradeCurrencyText.position.set(24, 0);
  const currencyGem = new Sprite(upgradeUiFrame(1622, 493, 164, 164));
  currencyGem.anchor.set(0.5);
  currencyGem.position.set(-74, 0);
  currencyGem.width = 42;
  currencyGem.height = 42;
  upgradeCurrencyHud.addChild(currencyGem, upgradeCurrencyText);
  ui.addChild(upgradeCurrencyHud);
  upgradeTitle.position.set(0, -380);
  const upgradeHint = label("", 11, 0x9cb8c2);
  upgradeHint.position.set(0, 0);
  upgradePanel.addChild(upgradeHint);
  upgradeHint.visible = false;
  const closeUpgradeButton = drawRounded(0xc85162, 62, 62, 16);
  closeUpgradeButton.position.set(430, -380);
  const closeButtonArt = new Sprite(upgradeUiFrame(1790, 490, 190, 190));
  closeButtonArt.anchor.set(0.5);
  closeButtonArt.width = 100;
  closeButtonArt.height = 100;
  closeUpgradeButton.addChildAt(closeButtonArt, 0);
  closeUpgradeButton.eventMode = "static";
  closeUpgradeButton.cursor = "pointer";
  const closeUpgradeText = label("X", 30);
  closeUpgradeText.visible = false;
  closeUpgradeText.anchor.set(0.5);
  closeUpgradeText.position.set(0, 100);
  closeUpgradeButton.addChild(closeUpgradeText);
  upgradePanel.addChild(closeUpgradeButton);
  const upgradeButtons = (
    [
      {
        x: -190,
        y: 150,
        key: "speed",
        name: "SPEED",
        detail: () => `${upgrades.speed}  →  ${upgrades.speed + 45}`,
        apply: () => {
          upgrades.speed += 45;
        },
      },
      {
        x: 190,
        y: 150,
        key: "pickupRadius",
        name: "RANGE",
        detail: () =>
          `${upgrades.pickupRadius}  →  ${upgrades.pickupRadius + 18}`,
        apply: () => {
          upgrades.pickupRadius += 18;
        },
      },
    ] as Array<{
      x: number;
      y: number;
      key: keyof PlayerUpgrades;
      name: string;
      detail: () => string;
      apply: () => void;
    }>
  ).map(({ x, y, key, name, detail, apply }) => {
    const button = new Graphics();
    button.position.set(x, y);
    const cardArt = new Sprite(upgradeCardFrame);
    cardArt.anchor.set(0.5);
    cardArt.width = 350;
    cardArt.height = 800;
    button.addChildAt(cardArt, 0);
    button.eventMode = "static";
    button.cursor = "pointer";
    const buttonText = label("", 11);
    buttonText.anchor.set(0.5);
    buttonText.style.align = "center";
    buttonText.position.set(0, 0);
    buttonText.visible = false;
    button.addChild(buttonText);
    const icon = new Sprite(upgradeIconFrames[key]);
    icon.anchor.set(0.5);
    icon.position.set(0, -280);
    icon.width = 240;
    icon.height = 200;
    button.addChild(icon);
    const cardTitle = label(name, 48, 0xffffff);
    cardTitle.anchor.set(0.5);
    cardTitle.position.set(0, -150);
    cardTitle.style.align = "center";
    button.addChild(cardTitle);
    const cardDetail = label("", 42, 0xf5ffff);
    cardDetail.anchor.set(0.5);
    cardDetail.position.set(0, -50);
    cardDetail.style.align = "center";
    button.addChild(cardDetail);
    const cardDelta = label("+ upgrade", 64, 0xa8ff91);
    cardDelta.anchor.set(0.5);
    cardDelta.position.set(0, 55);
    button.addChild(cardDelta);
    const cardCost = label("", 28, 0xffe39a);
    cardCost.visible = false;
    cardCost.anchor.set(0.5);
    cardCost.position.set(0, 50);
    button.addChild(cardCost);
    const actionButton = new Sprite(upgradeButtonFrames.enabled);
    actionButton.anchor.set(0.5);
    actionButton.position.set(10, 175);
    actionButton.width = 300;
    actionButton.height = 100;
    const actionCurrencyGem = new Sprite(upgradeUiFrame(1622, 493, 164, 164));
    actionCurrencyGem.anchor.set(0.5);
    actionCurrencyGem.position.set(-58, 0);
    actionCurrencyGem.width = 64;
    actionCurrencyGem.height = 64;
    const actionText = label("", 72, 0xf5ffff);
    actionText.anchor.set(0.5);
    actionText.position.set(22, 0);
    actionButton.addChild(actionCurrencyGem, actionText);
    button.addChild(actionButton);
    button.on("pointertap", () => {
      const cost =
        UPGRADE_CONFIG.initialCost +
        upgradeLevels[key] * UPGRADE_CONFIG.costStep;
      if (currency < cost) return;
      currency -= cost;
      lastPurchaseTime = time;
      milestones.reach("tutorial:first-purchase");
      upgradeLevels[key] += 1;
      sessionTelemetry.record(time, "UPGRADE_PURCHASED", "MEDIUM", key);
      if (
        (upgradeTutorialStep === 1 && key === "speed") ||
        (upgradeTutorialStep === 2 && key === "pickupRadius")
      ) {
        upgradeTutorialStep = upgradeTutorialStep === 1 ? 2 : 3;
        upgradeTutorialElapsed = 0;
        refreshUpgradeTutorialHand();
      }
      if (!firstUpgradeCompleted) {
        firstUpgradeCompleted = true;
        upgradeFtueVisible = false;
        clearTutorialTarget("UPGRADE");
      }
      apply();
      redrawPlayer();
      updateUI();
    });
    upgradePanel.addChild(button);
    return {
      button,
      buttonText,
      cardDetail,
      cardDelta,
      cardCost,
      actionButton,
      actionText,
      key,
      name,
      detail,
    };
  });
  const upgradeTutorialHand = new Sprite(hudFrames.tutorialHand);
  upgradeTutorialHand.anchor.set(0.5);
  upgradeTutorialHand.width = 210;
  upgradeTutorialHand.height = 255;
  upgradeTutorialHand.eventMode = "none";
  upgradeTutorialHand.visible = false;
  upgradePanel.addChild(upgradeTutorialHand);
  function refreshUpgradeTutorialHand() {
    const target =
      upgradeTutorialStep === 1
        ? upgradeButtons.find((upgrade) => upgrade.key === "speed")
        : upgradeTutorialStep === 2
          ? upgradeButtons.find((upgrade) => upgrade.key === "pickupRadius")
          : undefined;
    upgradeTutorialHand.visible =
      getActiveWorld().upgradeTutorial && upgradeMenuOpen && Boolean(target);
    if (target) {
      upgradeTutorialHand.position.set(target.button.x, target.button.y + 286);
      upgradeTutorialHand.rotation = 0;
    }
  }
  function updateUpgradeTutorialHand(dt: number) {
    if (!upgradeTutorialHand.visible) return;
    upgradeTutorialElapsed += dt;
    const target =
      upgradeTutorialStep === 1
        ? upgradeButtons.find((upgrade) => upgrade.key === "speed")
        : upgradeButtons.find((upgrade) => upgrade.key === "pickupRadius");
    if (!target) return;
    const tap =
      (Math.sin((upgradeTutorialElapsed / 0.9) * Math.PI * 2) + 1) * 0.5;
    upgradeTutorialHand.position.set(
      target.button.x,
      target.button.y + 286 + tap * 12,
    );
  }
  upgradeHint.position.set(-134, 82);
  upgradeText.visible = false;
  function refreshUpgradeButtons() {
    for (const upgrade of upgradeButtons) {
      const cost =
        UPGRADE_CONFIG.initialCost +
        upgradeLevels[upgrade.key] * UPGRADE_CONFIG.costStep;
      const available = currency >= cost;
      upgrade.button.clear();
      upgrade.button.alpha = 1;
      upgrade.button.eventMode = available ? "static" : "none";
      upgrade.button.cursor = available ? "pointer" : "default";
      upgrade.cardDetail.text = upgrade.detail();
      upgrade.cardDelta.text =
        upgrade.key === "speed"
          ? "+ 45"
          : upgrade.key === "pickupRadius"
            ? "+ 18"
            : "+ 2 slots";
      upgrade.cardCost.text = `◆ ${cost}`;
      upgrade.actionButton.texture = available
        ? upgradeButtonFrames.enabled
        : upgradeButtonFrames.disabled;
      upgrade.actionText.text = String(cost);
      upgrade.buttonText.text = `${upgrade.name}\n\n${upgrade.detail()}\n\n◆ ${cost}`;
    }
  }
  closeUpgradeButton.on("pointertap", () => {
    upgradeMenuOpen = false;
    upgradePanel.visible = false;
    upgradeCurrencyHud.visible = false;
    upgradeOverlay.visible = false;
    upgradeContactProgress = 0;
    upgradeStationArmed = false;
    upgradeFtueVisible = false;
    upgradeStation.rotation = 0;
    upgradeStation.scale.set(1);
    upgradeTutorialHand.visible = false;
    // ADS TEMPORARIAMENTE DESATIVADOS.
    // Quando for necessário reativar, descomente este bloco para pausar o
    // gameplay durante todo o anúncio e retomá-lo ao final:
    // sdkAdPlaying = true;
    // poki.gameplayStop();
    // void poki.commercialBreak().then(() => {
    //   sdkAdPlaying = false;
    //   if (gameplayStarted) poki.gameplayStart();
    // });
    if (gameplayStarted) poki.gameplayStart();
  });

  const loadUpgradeAssets = createUpgradeAssetLoader();
  let upgradeArtPromise: Promise<boolean> | null = null;
  function preloadUpgradeAssets(): Promise<boolean> {
    if (upgradeAssetsReady) return upgradeArtPromise!;
    if (upgradeUnlockRequested) {
      upgradeLoadStatus.text = "Loading upgrades…";
      upgradeLoadStatus.visible = true;
    }
    if (upgradeArtPromise) return upgradeArtPromise;
    upgradeArtPromise = loadUpgradeAssets()
      .then(({ ui: loadedUpgradeUi }) => {
        for (const frame of upgradeUiFrames) {
          frame.source = loadedUpgradeUi.source;
          frame.update();
        }
        upgradeUiPlaceholder.destroy();
        upgradeAssetsReady = true;
        upgradeLoadStatus.visible = false;
        if (upgradeUnlockRequested) unlockUpgradeStationTutorial();
        if (DEBUG_OPEN_UPGRADE_MENU) {
          // Debug mode bypasses the station unlock flow. Start the visual
          // upgrade tutorial explicitly so the hand is available for testing.
          upgradeTutorialStep = 1;
          upgradeMenuOpen = true;
          upgradePanel.visible = true;
          upgradeCurrencyHud.visible = true;
          upgradeOverlay.visible = true;
          refreshUpgradeTutorialHand();
          ui.setChildIndex(upgradeOverlay, ui.children.length - 1);
          ui.setChildIndex(upgradePanel, ui.children.length - 1);
          ui.setChildIndex(upgradeCurrencyHud, ui.children.length - 1);
        }
        return true;
      })
      .catch((error: unknown) => {
        upgradeArtPromise = null;
        console.warn(
          "Upgrade artwork could not be loaded; retry is available",
          error,
        );
        if (upgradeUnlockRequested) {
          upgradeLoadStatus.text = "Upgrades unavailable. Tap to retry.";
          upgradeLoadStatus.visible = true;
        }
        return false;
      });
    return upgradeArtPromise;
  }

  const hint = label("Collect eggs and bring them to NEST", 18, 0xd3e9ed);
  hint.anchor.set(0.5);
  hint.position.set(window.innerWidth / 2, 128);
  ui.addChild(hint);
  hint.visible = false;
  const joystick = new Container();
  joystick.alpha = 0.04;
  let joystickTutorialVisible = true;
  ui.addChild(joystick);
  const joyBase = new Graphics()
    .circle(0, 0, 76)
    .fill({ color: 0x0b1827, alpha: 0.72 })
    .circle(0, 0, 68)
    .stroke({ color: 0x75d9d1, alpha: 0.65, width: 3 });
  const joyKnob = new Graphics().circle(0, 0, 32).fill(0x75d9d1);
  joystick.addChild(joyBase, joyKnob);
  const baseIndicator = new Container();
  const baseArrow = new Sprite(hudFrames.nestArrow);
  baseArrow.anchor.set(0.5);
  baseArrow.width = 56;
  baseArrow.height = (56 * 112) / 137;
  // Guidance remains active, but its directional representation now lives in
  // the world-space trail below. Keep the label presentation for now.
  baseArrow.visible = false;
  const baseIndicatorText = new Sprite(hudFrames.nestLabel);
  baseIndicatorText.anchor.set(0.5);
  baseIndicatorText.width = 108;
  baseIndicatorText.height = (108 * 35) / 112;
  baseIndicator.addChild(baseArrow, baseIndicatorText);
  baseIndicator.visible = false;
  const directionalArrowTrail = new DirectionalArrowTrail(hudFrames.nestArrow);
  world.addChildAt(directionalArrowTrail.container, world.getChildIndex(base));
  const tutorialIndicatorLabel = worldLabel("", 14, 0xfff2a6);
  tutorialIndicatorLabel.anchor.set(0.5);
  tutorialIndicatorLabel.visible = false;
  baseIndicator.addChild(tutorialIndicatorLabel);
  app.stage.addChild(baseIndicator);
  const INDICATOR_GAP = 4;
  const INDICATOR_LABEL_OFFSET = 48;

  /** Points the indicator at the target, keeping arrow and label off the HUD. */
  function layoutIndicator(targetScreen: Point) {
    const screen = { width: window.innerWidth, height: window.innerHeight };
    const obstacles = [currencyBadge, progressBadge, rankingPanel, specialPowerUpHud]
      .filter((item) => item.visible)
      .map((item) => item.getBounds().rectangle);
    if (baseArrow.visible) {
      // The arrow turns, so it takes its diagonal on both axes.
      const diagonal = Math.hypot(baseArrow.width, baseArrow.height);
      const arrowSize = { width: diagonal, height: diagonal };
      const place = findFreePlace(
        baseIndicator.position,
        arrowSize,
        screen,
        obstacles,
        INDICATOR_GAP,
      );
      baseIndicator.position.set(place.x, place.y);
      obstacles.push(
        new Rectangle(
          place.x - arrowSize.width / 2,
          place.y - arrowSize.height / 2,
          arrowSize.width,
          arrowSize.height,
        ),
      );
    }
    const rotation = Math.atan2(
      targetScreen.y - baseIndicator.y,
      targetScreen.x - baseIndicator.x,
    );
    baseIndicator.rotation = rotation;
    const text = baseIndicatorText.visible ? baseIndicatorText : tutorialIndicatorLabel;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const place = findFreePlace(
      {
        x: baseIndicator.x - sin * INDICATOR_LABEL_OFFSET,
        y: baseIndicator.y + cos * INDICATOR_LABEL_OFFSET,
      },
      { width: text.width, height: text.height },
      screen,
      obstacles,
      INDICATOR_GAP,
    );
    // The label is a child of the rotated indicator: undo the turn.
    const offsetX = place.x - baseIndicator.x;
    const offsetY = place.y - baseIndicator.y;
    text.position.set(offsetX * cos + offsetY * sin, offsetY * cos - offsetX * sin);
    text.rotation = -rotation;
  }
  // Keep the world covered until the first camera frame has been verified.
  // This prevents a visible origin-frame while assets/player/camera settle.
  const bootCover = new Graphics();
  bootCover.alpha = 1;
  app.stage.addChild(bootCover);
  let bootReadyFrames = 0;
  const resizeBootCover = () => {
    bootCover
      .clear()
      .rect(0, 0, window.innerWidth, window.innerHeight)
      .fill(0x2d425f);
  };
  resizeBootCover();
  window.addEventListener("resize", resizeBootCover);

  const tutorials = new Map(REGISTERED_WORLD_IDS.map((id) =>
    [id, createTutorialSystem({ context: sceneContext, config: WORLD_LEVELS[id].data.tutorial })] as const));
  function getTutorial(id: LevelId) {
    const tutorial = tutorials.get(id);
    if (!tutorial) throw new Error(`Tutorial not registered: ${id}`);
    return tutorial;
  }
  const getActiveTutorialSystem = () => getTutorial(getActiveLevel().id);
  const getActiveTutorialTarget = () => getActiveTutorialSystem().activeTarget;
  let tutorialEnemy: (typeof enemies)[number] | null = null;
  let thief: (typeof enemies)[number] | null = null;
  const setTutorialTarget = (target: TutorialTarget | null) => {
    getActiveTutorialSystem().setTarget(target);
  };
  const clearTutorialTarget = (target: TutorialTarget) => {
    getActiveTutorialSystem().clearTarget(target);
  };

  const getNearestBush = () =>
    getActiveLevel().getNearestBush(player.position);

  function getNearLevelUpState() {
    const carriedForProgress = depositing ? 0 : carried;
    const effectiveProgress = progression.delivered + carriedForProgress;
    const nextThreshold = progression.getNextThreshold(effectiveProgress);
    const remainingEggs = Math.max(0, nextThreshold - effectiveProgress);
    const nearbyEggs = eggSystem
      .getActiveWorldEggs()
      .filter(
        (egg) =>
          distance(player.position, egg.position) <=
          NEAR_LEVEL_UP_OPPORTUNITY.nearbyEggCheckRadius,
      ).length;
    return {
      isNearLevelUp:
        progression.delivered > 0 &&
        remainingEggs > 0 &&
        remainingEggs <= NEAR_LEVEL_UP_OPPORTUNITY.maxMissingEggs &&
        !depositing &&
        !evolving &&
        getActiveTutorialTarget() === null,
      remainingEggs,
      carriedEggs: carried,
      nearbyEggs,
      hasValidOpportunity: nearbyEggs >= remainingEggs,
    };
  }

  const findNearestTutorialEgg = (excluded: Container | null = null) => {
    let nearest: Container | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const candidate of eggSystem.eggs) {
      if (
        candidate === excluded ||
        !candidate.visible ||
        candidate.parent !== eggLayer
      ) {
        continue;
      }
      const candidateDistance = distance(player.position, candidate.position);
      if (candidateDistance < nearestDistance) {
        nearest = candidate;
        nearestDistance = candidateDistance;
      }
    }
    return nearest;
  };

  tutorialEgg = findNearestTutorialEgg();
  setTutorialTarget("EGG");

  function getCurrentRegion(y: number) {
    if (y > 2700) return "Nest";
    if (y > 500) return "Exploration";
    if (y > -2200) return "EnemyTerritory";
    return "GoldMine";
  }

  function getRegionRank(region: string) {
    return ["Nest", "Exploration", "EnemyTerritory", "GoldMine"].indexOf(
      region,
    );
  }

  const specialPowerUpHud = new Container();
  specialPowerUpHud.position.set(18, 218);
  ui.addChild(specialPowerUpHud);
  const levelProgressIndicator = createLevelProgressIndicator(
    getWorldEvolutionConfig(getActiveLevelDesign().worldId),
    {
      guidance: baseIndicator,
      arrow: baseArrow,
      nestLabel: baseIndicatorText,
      hud: [currencyBadge, progressBadge, rankingPanel, specialPowerUpHud],
    },
  );
  const progressPlayerScreen = { x: 0, y: 0 };
  const progressOrbitScreen = { x: 0, y: 0 };
  app.stage.addChildAt(levelProgressIndicator.container, app.stage.getChildIndex(baseIndicator));
  const specialPowerUpHudTextures: Record<SpecialEggType, Texture> = {
    [SpecialEggType.Speed]: featureTextures.speed,
    [SpecialEggType.Range]: featureTextures.range,
    [SpecialEggType.Magnet]: featureTextures.magnet,
    [SpecialEggType.Orbit]: featureTextures.orbit,
  };
  const specialPowerUpHudItems = new Map<
    SpecialEggType,
    { container: Container; icon: Sprite; timer: Text }
  >();
  function refreshPowerUpHud() {
    const active = powerUpManager.getActivePowerUps();
    const activeTypes = new Set<SpecialEggType>();
    let offsetX = 0;
    for (const powerUp of active) {
      activeTypes.add(powerUp.type);
      let item = specialPowerUpHudItems.get(powerUp.type);
      if (!item) {
        const container = new Container();
        const icon = new Sprite(specialPowerUpHudTextures[powerUp.type]);
        icon.anchor.set(0.5);
        icon.width = 32;
        icon.height = 32;
        icon.position.set(16, 16);
        const timer = label("", 14, 0xfff2a6);
        timer.position.set(38, 8);
        container.addChild(icon, timer);
        specialPowerUpHud.addChild(container);
        item = { container, icon, timer };
        specialPowerUpHudItems.set(powerUp.type, item);
      }
      item.icon.texture = specialPowerUpHudTextures[powerUp.type];
      item.timer.text = `${powerUp.remaining.toFixed(1)}s`;
      item.container.position.set(offsetX, 0);
      item.container.visible = true;
      offsetX += 86;
    }
    for (const [type, item] of specialPowerUpHudItems) {
      if (!activeTypes.has(type)) item.container.visible = false;
    }
    specialPowerUpHud.visible = active.length > 0;
  }

  let uiState:
    | {
        chosen: boolean;
        delivered: number;
        currency: number;
        speed: number;
        pickup: number;
        playerScore: number;
        rival1: number;
        rival2: number;
      }
    | undefined;
  function updateUI() {
    redrawBasePreview();
    refreshPowerUpHud();
    const displayedDelivered = depositing
      ? baseVisualDelivered
      : progression.delivered;
    const chosen = hasCreature();
    if (
      uiState?.chosen === chosen &&
      uiState.delivered === displayedDelivered &&
      uiState.currency === currency &&
      uiState.speed === upgrades.speed &&
      uiState.pickup === upgrades.pickupRadius &&
      uiState.playerScore === playerCollected &&
      uiState.rival1 === enemies[0].collected &&
      uiState.rival2 === enemies[1].collected
    )
      return;
    uiState = {
      chosen,
      delivered: displayedDelivered,
      currency,
      speed: upgrades.speed,
      pickup: upgrades.pickupRadius,
      playerScore: playerCollected,
      rival1: enemies[0].collected,
      rival2: enemies[1].collected,
    };
    const nextThreshold = chosen ? progression.getNextThreshold(displayedDelivered) : CREATURE_CHOICE_EGGS;
    progressText.text = `${displayedDelivered} / ${nextThreshold}`;
    progressText.scale.set(1);
    progressText.scale.set(Math.min(1, PROGRESS_TEXT_AREA.maxWidth / progressText.width));
    portalProgressText.text = progressText.text;
    currencyText.text = String(currency);
    upgradeText.text = `Speed  ${upgrades.speed}\nPickup range  ${upgrades.pickupRadius}`;
    upgradeCurrencyText.text = `${currency}`;
    refreshRanking();
    refreshUpgradeButtons();
    /* Contextual hint text is intentionally hidden from the HUD. */
    /* hint.text =
      carried >= upgrades.capacity
        ? "Return to NEST"
        : carried
          ? `Carrying ${carried} egg${carried > 1 ? "s" : ""} — return to NEST`
          : "Collect eggs and bring them to NEST"; */
  }
  updateUI();

  const pacingDebugText = label("", 12, 0xb9d8e8);
  pacingDebugText.position.set(16, 105);
  pacingDebugText.visible = PACING_DIRECTOR_CONFIG.debug;
  ui.addChild(pacingDebugText);
  const opportunityZoneDebug = new Container();
  opportunityZoneDebug.visible = PACING_DIRECTOR_CONFIG.debug;
  world.addChild(opportunityZoneDebug);
  for (const zone of getActiveLevelDesign().pacing.opportunityZones) {
    const zoneShape = new Graphics()
      .rect(
        zone.bounds.left,
        zone.bounds.top,
        zone.bounds.right - zone.bounds.left,
        zone.bounds.bottom - zone.bounds.top,
      )
      .stroke({
        color: zone.side === "LEFT" ? 0x65d5ff : 0xffca62,
        alpha: 0.55,
        width: 6,
      });
    const zoneLabel = label(zone.id, 22, 0xffffff);
    zoneLabel.position.set(zone.bounds.left + 14, zone.bounds.top + 14);
    opportunityZoneDebug.addChild(zoneShape, zoneLabel);
  }
  // The production build keeps this matrix hidden; when debug is enabled it
  // makes the event-placement contract visible while tuning the level.
  const regionWidth = (PLAYABLE_BOUNDS.right - PLAYABLE_BOUNDS.left) / 3;
  const regionHeight = (PLAYABLE_BOUNDS.bottom - PLAYABLE_BOUNDS.top) / 3;
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      const regionBounds = {
        left: PLAYABLE_BOUNDS.left + column * regionWidth,
        top: PLAYABLE_BOUNDS.top + row * regionHeight,
      };
      const center = {
        x: regionBounds.left + regionWidth * 0.5,
        y: regionBounds.top + regionHeight * 0.5,
      };
      const matrixLabel = label(getLogicalRegion(center), 20, 0xffffff);
      matrixLabel.position.set(regionBounds.left + 12, regionBounds.top + 12);
      opportunityZoneDebug.addChild(
        new Graphics()
          .rect(regionBounds.left, regionBounds.top, regionWidth, regionHeight)
          .stroke({ color: 0xffffff, alpha: 0.18, width: 3 }),
        matrixLabel,
      );
    }
  }
  const pacingDirector = createPacingDirector({
    debug: PACING_DIRECTOR_CONFIG.debug,
    config: getActiveLevelDesign().pacing.director,
    getState: (): PacingState => {
      const currentRegion = getCurrentRegion(player.y);
      const nearbyEggCount = eggSystem
        .getActiveWorldEggs()
        .filter(
          (egg) =>
            distance(player.position, egg.position) <=
            POST_EVOLUTION_OPPORTUNITY.nearbyCheckRadius,
        ).length;
      const visibleEggCount = eggSystem
        .getActiveWorldEggs()
        .filter((egg) => isVisibleOpportunityPosition(egg.position)).length;
      const nearbyEnemyCount = enemies.filter(
        (enemy) =>
          enemy.container.visible &&
          distance(player.position, enemy.container.position) < 760,
      ).length;
      const visibleEnemyCount = enemies.filter(
        (enemy) =>
          enemy.container.visible &&
          isVisibleOpportunityPosition(enemy.container.position),
      ).length;
      const distanceBefore = distance(previousPlayerPosition, base.position);
      const distanceNow = distance(player.position, base.position);
      const playerIntent =
        depositing || distanceNow < getActiveLevelDesign().nest.interactionRadius
          ? "DEPOSITING"
          : carried > 0 && (input.y > 0.05 || distanceNow < distanceBefore)
            ? "RETURNING_HOME"
            : input.y < -0.05 || player.y < base.y - 250
              ? "EXPLORING"
              : "IDLE";
      const activityScore =
        visibleEggCount * 0.35 +
        nearbyEnemyCount * 0.8 +
        (carried > 0 ? 0.5 : 0) +
        (Math.hypot(input.x, input.y) > 0.05 ? 0.25 : 0) +
        (powerUpManager.getActivePowerUps().length > 0 ? 0.75 : 0);
      const nearLevel = getNearLevelUpState();
      return {
        playerLevel: progression.stageIndex,
        depositedProgress: progression.delivered,
        requiredProgress: progression.getNextThreshold(),
        carriedEggs: carried,
        remainingToLevel: nearLevel.remainingEggs,
        nearbyEggCount,
        visibleEggCount,
        nearbyEnemyCount,
        visibleEnemyCount,
        timeSinceLastEggPickup: time - lastEggPickupTime,
        timeSinceLastDeposit: time - lastDepositTime,
        timeSinceLastEvolution: time - lastEvolutionTime,
        timeSinceLastEnemyEncounter: time - lastEnemyEncounterTime,
        currentRegion,
        highestRegionDiscovered,
        activeOpportunity:
          postEvolutionOpportunity !== null ||
          specialEggSystem.entities.length > 0 ||
          fugitiveSystem.active ||
          ["ACTIVE", "EXTRACTING", "FINAL_JACKPOT"].includes(
            goldMineSystem.getSnapshot().state,
          ),
        relevantOpportunityVisible:
          visibleEggCount > 0 ||
          visibleEnemyCount > 0 ||
          postEvolutionOpportunity !== null ||
          specialEggSystem.entities.some((entity) =>
            isVisibleOpportunityPosition(entity.container.position),
          ) ||
          Boolean(
            fugitiveSystem.getSnapshot() &&
            isVisibleOpportunityPosition(
              fugitiveSystem.getSnapshot()!.position,
            ),
          ) ||
          ["ACTIVE", "EXTRACTING", "FINAL_JACKPOT"].includes(
            goldMineSystem.getSnapshot().state,
          ) ||
          depositing ||
          evolving,
        activePowerUps: powerUpManager
          .getActivePowerUps()
          .map((powerUp) => powerUp.type),
        playerIntent,
        activityScore,
        tutorialActive: getActiveTutorialTarget() !== null,
        evolving,
        goldMineState: goldMineSystem.getSnapshot().state,
        goldMineActive: ["ACTIVE", "EXTRACTING", "FINAL_JACKPOT"].includes(
          goldMineSystem.getSnapshot().state,
        ),
        sessionPhase,
        firstPowerUpDelivered,
      };
    },
    onDecision: (decision) => {
      if (decision.type === "Fugitive") {
        return spawnDirectedFugitive(decision);
      } else if (decision.type === "SpecialEgg" && decision.specialEggType) {
        // The four normal power-ups are controlled exclusively by the pool
        // respawn logic. The pacing director must not create duplicates.
        return true;
      } else if (decision.type !== "UseExistingOpportunity") {
        return queueDirectorOpportunity(decision);
      }
      return true;
    },
  });
  if (DEBUG_OPEN_UPGRADE_MENU) {
    void preloadUpgradeAssets();
  }

  function chooseGoldMineRespawnPosition(): Point | null {
    const previous = goldMineSystem.getPosition();
    const eggMineDesign = getActiveLevelDesign().eggMine;
    const spawnLocations = eggMineDesign.spawnLocations ?? GOLD_MINE_CONFIG.spawnLocations;
    const topCandidates = spawnLocations.filter((candidate) =>
      isAllowedLogicalRegion(candidate, eggMineDesign.allowedRegions),
    );
    const strictCandidates = topCandidates.filter(
      (candidate) =>
        Math.hypot(candidate.x - player.x, candidate.y - player.y) >=
          GOLD_MINE_CONFIG.respawnMinDistance &&
        Math.hypot(candidate.x - previous.x, candidate.y - previous.y) >= 300 &&
        isOffscreenSafeOpportunityPosition(candidate),
    );
    const relaxedCandidates = topCandidates.filter(
      (candidate) =>
        Math.hypot(candidate.x - player.x, candidate.y - player.y) >= 520 &&
        Math.hypot(candidate.x - previous.x, candidate.y - previous.y) >= 120,
    );
    const candidates =
      strictCandidates.length > 0
        ? strictCandidates
        : relaxedCandidates.length > 0
          ? relaxedCandidates
          : topCandidates;
    if (PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[GoldMine] Respawn position audit", {
        strictCandidates: strictCandidates.length,
        relaxedCandidates: relaxedCandidates.length,
        fallbackUsed: strictCandidates.length === 0,
      });
    }
    if (candidates.length === 0) return null;
    const movement = {
      x: player.x - previousPlayerPosition.x,
      y: player.y - previousPlayerPosition.y,
    };
    const movementLength = Math.hypot(movement.x, movement.y) || 1;
    const forward = {
      x: movement.x / movementLength,
      y: movement.y / movementLength,
    };
    const ranked = [...candidates].sort((a, b) => {
      const score = (candidate: Point) => {
        const dx = candidate.x - player.x;
        const dy = candidate.y - player.y;
        const length = Math.hypot(dx, dy) || 1;
        const ahead = (dx * forward.x + dy * forward.y) / length;
        const topBias = Math.max(
          0,
          (PLAYABLE_BOUNDS.bottom - candidate.y) /
            (PLAYABLE_BOUNDS.bottom - PLAYABLE_BOUNDS.top),
        );
        return ahead * (goldMineIntroduced ? 0.35 : 1.2) + topBias * 0.2;
      };
      return score(b) - score(a);
    });
    return ranked[0] ?? null;
  }

  function tryUnlockGoldMineForCurrentRegion() {
    if (!hasCreature()) return;
    const region = getLogicalRegion(player.position);
    const eggMineDesign = getActiveLevelDesign().eggMine;
    if (
      eggMineDesign.enabled &&
      !firstGoldMineSpawned &&
      (eggMineDesign.firstSpawnLocalEvolution === undefined ||
        progression.stageIndex >= eggMineDesign.firstSpawnLocalEvolution) &&
      eggMineDesign.allowedRegions.includes(region) &&
      goldMineSystem.getSnapshot().state === "LOCKED"
    ) {
      goldMineTargetRegion = region;
      goldMineUnlockRequested = goldMineSystem.unlock();
      goldMineFirstEligibleAt = time;
      if (PACING_DIRECTOR_CONFIG.debug) {
        console.debug("[GoldMine] First upper-region trigger", { region });
      }
    }
  }

  function handlePlayerRegionTransition() {
    const region = getLogicalRegion(player.position);
    if (region === previousLogicalRegion) return;
    previousLogicalRegion = region;
    tryUnlockGoldMineForCurrentRegion();
  }

  function tryRespawnGoldMine() {
    if (!hasCreature()) return;
    if (!goldMineSystem.canRespawn()) return;
    if (time < goldMineFirstEligibleAt) return;
    const firstSpawn = !firstGoldMineSpawned;
    const nextPosition = chooseGoldMineRespawnPosition();
    if (nextPosition) {
      const delivered = goldMineSystem.respawn(nextPosition);
      goldMineIntroduced = delivered || goldMineIntroduced;
      if (delivered) {
        firstGoldMineSpawned = firstGoldMineSpawned || firstSpawn;
        goldMineTargetRegion = null;
        sessionTelemetry.record(time, "GOLD_MINE_SPAWNED", "MACRO");
      }
    }
  }

  function resizeUI() {
    upgradeLoadStatus.position.set(
      window.innerWidth / 2,
      window.innerHeight - 40,
    );
    header.position.set(window.innerWidth / 2, 58);
    hint.position.set(window.innerWidth / 2, 154);
    const hudScale = Math.min(1, Math.max(0.78, window.innerWidth / 440));
    currencyBadge.scale.set(hudScale);
    progressBadge.scale.set(hudScale);
    rankingPanel.scale.set(hudScale);
    currencyBadge.position.set(62, 102);
    progressBadge.position.set(62, 160);
    rankingPanel.position.set(window.innerWidth - 88, 75);
    upgradePanel.position.set(window.innerWidth / 2, window.innerHeight / 2);
    const upgradeSafeMargin = Math.max(
      24,
      Math.min(56, window.innerWidth * 0.035),
    );
    const upgradeLogicalWidth = 900;
    const upgradeLogicalHeight = 820;
    // Keep the compact mobile composition unchanged; desktop uses half of the
    // previous maximum scale so the gameplay remains visible around the panel.
    const upgradeMaxScale = window.innerWidth >= 900 ? 0.45 : 0.9;
    const upgradeScale = Math.min(
      upgradeMaxScale,
      (window.innerWidth - upgradeSafeMargin * 2) / upgradeLogicalWidth,
      (window.innerHeight - upgradeSafeMargin * 2) / upgradeLogicalHeight,
    );
    upgradePanel.scale.set(Math.max(0.1, upgradeScale));
    // Keep the currency counter at the same visual height on every viewport.
    // The panel scale already adapts to desktop/mobile, so the local offset
    // must stay shared instead of pulling the desktop version downward.
    const upgradeCurrencyDesktop = window.innerWidth >= 900;
    const upgradeCurrencyScaleMultiplier = upgradeCurrencyDesktop ? 2.1 : 1.5;
    const upgradeCurrencyVerticalOffset = -300;
    upgradeCurrencyHud.position.set(
      window.innerWidth / 2,
      window.innerHeight / 2 + upgradeCurrencyVerticalOffset * upgradeScale,
    );
    upgradeCurrencyHud.scale.set(
      (upgradeScale / 2.2) * upgradeCurrencyScaleMultiplier,
    );
    refreshUpgradeTutorialHand();
    upgradeOverlay
      .clear()
      .rect(0, 0, window.innerWidth, window.innerHeight)
      .fill({ color: 0x000000, alpha: 0.74 });
    upgradePanel.visible = upgradeMenuOpen;
    upgradeCurrencyHud.visible = upgradeMenuOpen;
    upgradeOverlay.visible = upgradeMenuOpen;
  }
  resizeUI();
  window.addEventListener("resize", resizeUI);

  function setJoystick(globalX: number, globalY: number) {
    const dx = globalX - joystickCenter.x,
      dy = globalY - joystickCenter.y;
    const distance = Math.hypot(dx, dy);
    const max = 52;
    const factor = Math.min(1, max / Math.max(distance, 1));
    joyKnob.position.set(dx * factor, dy * factor);
    input.x = (dx * factor) / max;
    input.y = (dy * factor) / max;
  }
  app.stage.eventMode = "static";
  app.stage.hitArea = app.screen;
  joystick.visible = false;
  app.stage.on("pointerdown", (e) => {
    const p = e.global;
    if (upgradeMenuOpen || evolving || choiceDelay !== null || choosing) return;
    if (p.y < 170 || (upgradePanel.visible && p.x < 280 && p.y > 240)) return;
    startGameplay();
    joystickActive = true;
    if (joystickTutorialVisible) joystick.visible = true;
    joystick.position.set(p.x, p.y);
    joystickCenter = { x: p.x, y: p.y };
    setJoystick(p.x, p.y);
  });
  app.stage.on("pointermove", (e) => {
    if (joystickActive) {
      setJoystick(e.global.x, e.global.y);
      if (joystickTutorialVisible && Math.hypot(input.x, input.y) > 0.12) {
        joystickTutorialVisible = false;
        joystick.visible = false;
      }
    }
  });
  const pressedKeys = new Set<string>();
  const updateKeyboardInput = () => {
    if (evolving) {
      input.x = 0;
      input.y = 0;
      return;
    }
    if (joystickActive) return;
    const left = pressedKeys.has("ArrowLeft") || pressedKeys.has("KeyA");
    const right = pressedKeys.has("ArrowRight") || pressedKeys.has("KeyD");
    const up = pressedKeys.has("ArrowUp") || pressedKeys.has("KeyW");
    const down = pressedKeys.has("ArrowDown") || pressedKeys.has("KeyS");
    const x = (right ? 1 : 0) - (left ? 1 : 0);
    const y = (down ? 1 : 0) - (up ? 1 : 0);
    const magnitude = Math.hypot(x, y);
    input.x = magnitude > 0 ? x / magnitude : 0;
    input.y = magnitude > 0 ? y / magnitude : 0;
  };
  const releaseJoystick = () => {
    joystickActive = false;
    joystick.visible = false;
    updateKeyboardInput();
    joyKnob.position.set(0);
  };
  app.stage.on("pointerup", releaseJoystick);
  app.stage.on("pointerupoutside", releaseJoystick);

  // QA shortcuts (next world, special eggs) must never reach the published game.
  const qaShortcutCodes = import.meta.env.DEV
    ? ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "KeyE"]
    : [];
  const keyboardCodes = new Set([
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "KeyG",
    "KeyH",
    "KeyJ",
    "KeyK",
    "KeyL",
    "KeyC",
    ...qaShortcutCodes,
  ]);
  window.addEventListener("keydown", (event) => {
    if (!keyboardCodes.has(event.code) || choiceDelay !== null || choosing || transformingSlime) return;
    event.preventDefault();
    if (event.code === "KeyE") {
      // QA shortcut: play the same portal transition used by the game and
      // activate the next level only when the portal reveal reaches its cue.
      if (!event.repeat) startWorldTransition();
      return;
    }
    if (event.code === "Digit1") {
      spawnDebugSpecialEgg(SpecialEggType.Speed);
      return;
    }
    if (event.code === "Digit2") {
      spawnDebugSpecialEgg(SpecialEggType.Range);
      return;
    }
    if (event.code === "Digit3") {
      spawnDebugSpecialEgg(SpecialEggType.Orbit);
      return;
    }
    if (event.code === "Digit4") {
      spawnDebugSpecialEgg(SpecialEggType.Magnet);
      return;
    }
    if (event.code === "Digit5") {
      spawnDebugFugitive();
      return;
    }
    if (PACING_DIRECTOR_CONFIG.debug) {
      if (event.code === "KeyG") goldMineSystem.debugActivate();
      if (event.code === "KeyH") goldMineSystem.debugAdvance();
      if (event.code === "KeyJ") goldMineSystem.debugFinalJackpot();
      if (event.code === "KeyK") goldMineSystem.debugExhaust();
      if (event.code === "KeyL") goldMineSystem.debugReset();
      if (event.code === "KeyC") spawnDebugCoinEgg();
      if (event.code.startsWith("Key")) return;
    }
    if (PACING_DIRECTOR_CONFIG.debug) {
      const debugTypes: Record<string, SpecialEggType> = {
        Digit1: SpecialEggType.Speed,
        Digit2: SpecialEggType.Range,
        Digit3: SpecialEggType.Orbit,
        Digit4: SpecialEggType.Magnet,
      };
      const debugType = debugTypes[event.code];
      if (debugType) {
        spawnDebugSpecialEgg(debugType);
        return;
      }
    }
    startGameplay();
    pressedKeys.add(event.code);
    updateKeyboardInput();
  });
  window.addEventListener("keyup", (event) => {
    pressedKeys.delete(event.code);
    updateKeyboardInput();
  });
  window.addEventListener("blur", () => {
    pressedKeys.clear();
    updateKeyboardInput();
  });

  // Let the saved evolution's animated creature load before opening, so the
  // static fallback never flashes; a failure or stall opens with it.
  const creatureLoaded = playerSystem.whenCreatureReady();
  await Promise.race([
    creatureLoaded,
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, PLAYER_CREATURE_LOAD_TIMEOUT_MS);
    }),
  ]);
  await pokiReady;
  poki.loadingFinished();
  if (shouldOpenCreatureChoice(progression.delivered, selection.player(levelManager.activeId))) {
    choiceDelay = 0;
  }

  function distance(a: Point, b: Point) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  let eggRespawnTimer = 0;
  let eggRespawnPending = false;
  function shakeCamera(duration: number, strength: number) {
    if (duration >= cameraShakeTime) {
      cameraShakeStrength = strength;
      cameraShakeDuration = duration;
    }
    cameraShakeTime = Math.max(cameraShakeTime, duration);
  }

  type EvolutionParticle = {
    sprite: Graphics;
    angle: number;
    radius: number;
    speed: number;
    life: number;
    maxLife: number;
    targetY: number;
    color: number;
  };
  const evolutionOverlay = new Graphics();
  evolutionOverlay.visible = false;
  evolutionOverlay.eventMode = "none";
  evolutionOverlay.on("pointerdown", (event) => {
    event.stopPropagation();
    if (evolving && evolutionElapsed >= 1.45) evolutionSkipRequested = true;
  });
  const resizeEvolutionOverlay = () => {
    evolutionOverlay
      .clear()
      .rect(0, 0, window.innerWidth, window.innerHeight)
      .fill({ color: 0x000000, alpha: 0.5 });
  };
  resizeEvolutionOverlay();
  window.addEventListener("resize", resizeEvolutionOverlay);
  // Hides the world swap, so the portal never has to grow past its drawn detail.
  const portalCover = new Sprite(Texture.WHITE);
  portalCover.tint = 0x0b1827;
  portalCover.visible = false;
  app.stage.addChild(portalCover);
  app.stage.addChild(evolutionOverlay);
  const evolutionFx = new Container();
  evolutionFx.visible = false;
  app.stage.addChild(evolutionFx);
  const evolutionParticlesLayer = new Container();
  const evolutionVfxLayoutContainer = new Container();
  const evolutionVfxAnimationContainer = new Container();
  evolutionVfxLayoutContainer.addChild(evolutionVfxAnimationContainer);
  const evolutionVfx = new Sprite(evolutionUiFrames.vfx);
  evolutionVfx.anchor.set(0.5);
  evolutionVfxAnimationContainer.addChild(evolutionVfx);
  const monsterLayoutContainer = new Container();
  const monsterAnimationContainer = new Container();
  monsterLayoutContainer.addChild(monsterAnimationContainer);
  evolutionVfx.position.set(0, 18);
  const evolutionEnergyRing = new Graphics();
  const previousEvolutionSprite = new Sprite(Texture.EMPTY);
  previousEvolutionSprite.anchor.set(0.5);
  const nextEvolutionSprite = new Sprite(Texture.EMPTY);
  nextEvolutionSprite.anchor.set(0.5);
  nextEvolutionSprite.visible = false;
  const evolutionFlash = new Graphics();
  evolutionFlash.circle(0, 0, 180).fill(0xffffff);
  evolutionFlash.alpha = 0;
  monsterAnimationContainer.addChild(previousEvolutionSprite, nextEvolutionSprite);
  const ribbonLayoutContainer = new Container();
  const ribbonAnimationContainer = new Container();
  ribbonLayoutContainer.addChild(ribbonAnimationContainer);
  const evolutionBanner = new Sprite(evolutionUiFrames.banner);
  evolutionBanner.anchor.set(0.5);
  evolutionBanner.visible = false;
  ribbonAnimationContainer.addChild(evolutionBanner);
  const levelLayoutContainer = new Container();
  const levelAnimationContainer = new Container();
  levelLayoutContainer.addChild(levelAnimationContainer);
  const evolutionLevelPlate = new Sprite(evolutionUiFrames.levelPlate);
  evolutionLevelPlate.anchor.set(0.5);
  evolutionLevelPlate.visible = false;
  levelAnimationContainer.addChild(evolutionLevelPlate);
  const evolutionLevel = label("Level 1", 42, 0x5a250f);
  evolutionLevel.anchor.set(0.5);
  evolutionLevel.style.fontWeight = "900";
  levelAnimationContainer.addChild(evolutionLevel);
  const resizeEvolutionComposition = () => {
    evolutionLayout = getEvolutionLayout();
    evolutionFlash.clear().circle(0, 0, 180).fill(0xffffff);
    if (evolving) layoutEvolutionPresentation();
  };
  window.addEventListener("resize", resizeEvolutionComposition);
  evolutionLevel.visible = false;
  evolutionFx.addChild(
    evolutionVfxLayoutContainer,
    evolutionEnergyRing,
    evolutionParticlesLayer,
    monsterLayoutContainer,
    evolutionFlash,
    ribbonLayoutContainer,
    levelLayoutContainer,
  );
  const evolutionParticles: EvolutionParticle[] = [];
  let evolutionElapsed = 0;
  let evolutionTarget = 0;
  let evolutionStart: Point = { x: 0, y: 0 };
  let evolutionHitStopRemaining = 0;
  let evolutionImpactTriggered = false;
  let evolutionRevealTriggered = false;
  let evolutionRibbonTriggered = false;
  let evolutionLevelTriggered = false;
  let evolutionSkipRequested = false;
  type CurrencyBurst = { sprite: Graphics; elapsed: number; start: Point };
  const currencyBursts: CurrencyBurst[] = [];
  type PickupAnimation = {
    egg: Container;
    from: Point;
    elapsed: number;
    duration: number;
    arc: number;
    startScale: number;
    streak: number;
  };
  type PickupParticle = {
    sprite: Graphics;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
  };
  const pickupAnimations: PickupAnimation[] = [];
  const pickupAnimatingEggs = new Set<Container>();
  const pickupParticles: PickupParticle[] = [];
  const stackReactions = new Map<Container, number>();
  const pickupFx = new Container();
  world.addChild(pickupFx);
  type FugitiveExplosionParticle = {
    sprite: Graphics;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
    drag: number;
  };
  const fugitiveExplosionFx = new Container();
  const fugitiveExplosionFlash = new Graphics();
  const fugitiveExplosionRing = new Graphics();
  fugitiveExplosionFlash.visible = false;
  fugitiveExplosionRing.visible = false;
  fugitiveExplosionFx.addChild(fugitiveExplosionFlash, fugitiveExplosionRing);
  world.addChild(fugitiveExplosionFx);
  const fugitiveExplosionParticles: FugitiveExplosionParticle[] = [];
  let fugitiveExplosionElapsed = 1;

  function playEggPickupSound(streak: number) {
    withAudioContext((context) => {
      const now = context.currentTime;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const pitch = Math.min(
        EGG_PICKUP_FEEDBACK.maxPitch,
        1 +
          Math.min(streak - 1, EGG_PICKUP_FEEDBACK.maxFeedbackStreak - 1) *
            EGG_PICKUP_FEEDBACK.pitchStep,
      );
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(440 * pitch, now);
      oscillator.frequency.exponentialRampToValueAtTime(
        700 * pitch,
        now + 0.075,
      );
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(
        0.045 * SFX_VOLUME_MULTIPLIER,
        now + 0.008,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.125);
    });
  }

  function spawnEggPickupImpact(position: Point, streak: number) {
    const intensity = Math.min(streak, EGG_PICKUP_FEEDBACK.maxFeedbackStreak);
    const count =
      4 + Math.floor(intensity * EGG_PICKUP_FEEDBACK.particleIntensity);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + time * 0.4;
      const speed = 42 + intensity * 5 + (i % 2) * 12;
      const particle = new Graphics()
        .star(0, 0, 4, 5, 1.8)
        .fill(i % 2 ? 0xfff2a6 : 0x9cecff);
      particle.position.set(position.x, position.y);
      pickupFx.addChild(particle);
      pickupParticles.push({
        sprite: particle,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.24 + intensity * 0.012,
        maxLife: 0.24 + intensity * 0.012,
      });
    }
  }

  function beginEggPickupFeedback(egg: Container) {
    pickupStreak =
      pickupStreakElapsed <= EGG_PICKUP_FEEDBACK.streakTimeout
        ? Math.min(pickupStreak + 1, EGG_PICKUP_FEEDBACK.maxFeedbackStreak)
        : 1;
    pickupStreakElapsed = 0;
    pickupAnimations.push({
      egg,
      from: { x: egg.x, y: egg.y },
      elapsed: 0,
      duration: EGG_PICKUP_FEEDBACK.pullDuration,
      arc: (pickupStreak % 2 ? 1 : -1) * (10 + Math.min(pickupStreak, 4) * 2),
      startScale: getCarriedEggScale(),
      streak: pickupStreak,
    });
    pickupAnimatingEggs.add(egg);
    playEggPickupSound(pickupStreak);
  }

  function updateEggPickupFeedback(dt: number) {
    pickupStreakElapsed += dt;
    for (let i = pickupAnimations.length - 1; i >= 0; i -= 1) {
      const animation = pickupAnimations[i];
      if (eggSystem.isDroppedEgg(animation.egg)) {
        pickupAnimatingEggs.delete(animation.egg);
        pickupAnimations.splice(i, 1);
        continue;
      }
      animation.elapsed += dt;
      const progress = Math.min(1, animation.elapsed / animation.duration);
      const eased = 1 - (1 - progress) ** 3;
      const target = player.position;
      animation.egg.position.set(
        animation.from.x + (target.x - animation.from.x) * eased,
        animation.from.y +
          (target.y - animation.from.y) * eased +
          Math.sin(progress * Math.PI) * animation.arc,
      );
      const pop =
        progress < 0.22
          ? 1 + (EGG_PICKUP_FEEDBACK.popScale - 1) * (progress / 0.22)
          : 1 +
            (EGG_PICKUP_FEEDBACK.popScale - 1) *
              (1 - (progress - 0.22) / 0.78) *
              0.25;
      animation.egg.scale.set(animation.startScale * pop);
      if (progress >= 1) {
        const impactPosition = { x: target.x, y: target.y };
        animation.egg.scale.set(
          animation.startScale * EGG_PICKUP_FEEDBACK.impactScale,
        );
        stackReactions.set(animation.egg, 0);
        spawnEggPickupImpact(impactPosition, animation.streak);
        pickupAnimatingEggs.delete(animation.egg);
        pickupAnimations.splice(i, 1);
      }
    }
    for (const [egg, elapsed] of stackReactions) {
      if (eggSystem.isDroppedEgg(egg)) {
        stackReactions.delete(egg);
        continue;
      }
      const nextElapsed = elapsed + dt;
      if (nextElapsed >= 0.18) {
        stackReactions.delete(egg);
        egg.scale.set(getCarriedEggScale());
        continue;
      }
      const progress = nextElapsed / 0.18;
      const reaction =
        progress < 0.45
          ? 0.8 + (EGG_PICKUP_FEEDBACK.impactScale - 0.8) * (progress / 0.45)
          : EGG_PICKUP_FEEDBACK.impactScale -
            (EGG_PICKUP_FEEDBACK.impactScale - 1) * ((progress - 0.45) / 0.55);
      egg.scale.set(getCarriedEggScale() * reaction);
      stackReactions.set(egg, nextElapsed);
    }
    for (let i = pickupParticles.length - 1; i >= 0; i -= 1) {
      const particle = pickupParticles[i];
      particle.life -= dt;
      particle.sprite.x += particle.vx * dt;
      particle.sprite.y += particle.vy * dt;
      particle.sprite.rotation += dt * 8;
      particle.sprite.alpha = Math.max(0, particle.life / particle.maxLife);
      particle.sprite.scale.set(0.7 + (particle.life / particle.maxLife) * 0.3);
      if (particle.life <= 0) {
        particle.sprite.destroy();
        pickupParticles.splice(i, 1);
      }
    }
  }

  type DepositParticle = {
    sprite: Graphics;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
  };
  const depositParticles: DepositParticle[] = [];
  const depositFx = new Container();
  world.addChild(depositFx);

  function getDepositIntensity(count: number) {
    if (count <= DEPOSIT_FEEDBACK.smallDepositMax) return 1;
    if (count <= DEPOSIT_FEEDBACK.mediumDepositMax) return 1.25;
    return 1.6;
  }

  function pulseNest(strength: number) {
    nestPulseElapsed = 0;
    nestPulseStrength = Math.max(nestPulseStrength, strength);
  }

  function playDepositSound(index: number, count: number, final: boolean) {
    try {
      pickupAudioContext ??= new AudioContext();
      if (pickupAudioContext.state === "suspended")
        void pickupAudioContext.resume();
      const now = pickupAudioContext.currentTime;
      const oscillator = pickupAudioContext.createOscillator();
      const gain = pickupAudioContext.createGain();
      const pitch = Math.min(
        DEPOSIT_FEEDBACK.maxPitch,
        1 +
          Math.min(index, DEPOSIT_FEEDBACK.mediumDepositMax) *
            DEPOSIT_FEEDBACK.pitchStep,
      );
      oscillator.type = final ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime((final ? 520 : 330) * pitch, now);
      oscillator.frequency.exponentialRampToValueAtTime(
        (final ? 780 : 520) * pitch,
        now + (final ? 0.12 : 0.07),
      );
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(
        (final ? 0.075 : 0.035) * SFX_VOLUME_MULTIPLIER,
        now + 0.008,
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + (final ? 0.18 : 0.105),
      );
      oscillator.connect(gain).connect(pickupAudioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + (final ? 0.19 : 0.11));
    } catch {
      // Optional feedback must never interfere with the deposit state.
    }
  }

  function spawnDepositImpact(count: number, final: boolean) {
    const intensity = getDepositIntensity(count) * (final ? 1.5 : 1);
    const particleCount = final ? 10 : Math.max(2, Math.round(2 + intensity));
    for (let i = 0; i < particleCount; i += 1) {
      const angle = (i / particleCount) * Math.PI * 2 + time * 0.3;
      const speed = (final ? 70 : 34) * intensity + (i % 2) * 10;
      const particle = new Graphics()
        .star(0, 0, final ? 5 : 4, 5, final ? 2.2 : 1.7)
        .fill(i % 2 ? 0xfff2a6 : 0x9cecff);
      particle.position.set(base.x, base.y - 22);
      depositFx.addChild(particle);
      depositParticles.push({
        sprite: particle,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (final ? 18 : 0),
        life: final ? 0.42 : 0.25,
        maxLife: final ? 0.42 : 0.25,
      });
    }
  }

  function updateDepositFeedback(dt: number) {
    if (nestPulseStrength > 0) {
      nestPulseElapsed += dt;
      const progress = Math.min(1, nestPulseElapsed / 0.2);
      const pulse = Math.sin(progress * Math.PI) * nestPulseStrength;
      base.scale.set(1 + pulse);
      if (progress >= 1) {
        nestPulseStrength = 0;
        base.scale.set(1);
      }
    }
    for (let i = depositParticles.length - 1; i >= 0; i -= 1) {
      const particle = depositParticles[i];
      particle.life -= dt;
      particle.sprite.x += particle.vx * dt;
      particle.sprite.y += particle.vy * dt;
      particle.sprite.rotation += dt * 7;
      particle.sprite.alpha = Math.max(0, particle.life / particle.maxLife);
      if (particle.life <= 0) {
        particle.sprite.destroy();
        depositParticles.splice(i, 1);
      }
    }
  }

  const easeOutCubic = (value: number) => 1 - (1 - value) ** 3;
  const easeInCubic = (value: number) => value ** 3;
  const easeInOutSine = (value: number) =>
    -(Math.cos(Math.PI * value) - 1) / 2;
  const easeOutBack = (value: number) => {
    const overshoot = 1.70158;
    const adjusted = value - 1;
    return 1 + (overshoot + 1) * adjusted ** 3 + overshoot * adjusted ** 2;
  };
  const remap = (value: number, start: number, end: number) =>
    Math.max(0, Math.min(1, (value - start) / (end - start)));
  type EvolutionLayout = {
    safeWidth: number;
    safeHeight: number;
    ribbonWidth: number;
    ribbonHeight: number;
    monsterMaxWidth: number;
    monsterMaxHeight: number;
    levelWidth: number;
    levelHeight: number;
    ribbonY: number;
    monsterY: number;
    vfxWidth: number;
    vfxHeight: number;
    levelY: number;
    gap: number;
  };
  let evolutionLayout: EvolutionLayout | null = null;
  const getEvolutionLayout = (): EvolutionLayout => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / Math.max(1, height);
    const portrait = aspect < 0.8;
    const landscape = aspect > 1.3;
    const safeWidth = portrait
      ? Math.min(width * 0.86, 520)
      : Math.min(width * (landscape ? 0.52 : 0.6), 760);
    const safeHeight = portrait
      ? Math.min(height * 0.62, 610)
      : Math.min(height * 0.74, 680);
    const ribbonWidth = portrait
      ? Math.min(width * 0.72, safeWidth)
      : Math.min(safeWidth * 0.9, 620);
    const ribbonHeight = ribbonWidth * (286 / 630);
    const baseMonsterMaxHeight = portrait
      ? Math.min(height * 0.27, safeHeight * 0.48)
      : Math.min(height * 0.32, safeHeight * 0.52);
    const monsterMaxHeight = portrait
      ? Math.min(height * 0.27, safeHeight * 0.48)
      : Math.min(baseMonsterMaxHeight, safeHeight * 0.52);
    const monsterMaxWidth = portrait
      ? Math.min(width * 0.48, safeWidth * 0.62)
      : Math.min(safeWidth * 0.62, baseMonsterMaxHeight * 1.2);
    const levelWidth = portrait
      ? Math.min(width * 0.48, safeWidth)
      : Math.min(safeWidth * 0.42, 200);
    const levelHeight = levelWidth * (108 / 365);
    const centerY = height / 2;
    // Keep the monster near the visual center; the Level plate remains in the
    // lower quarter of the viewport, so the character must sit slightly above
    // the mathematical center to preserve a readable vertical hierarchy.
    const monsterY = height * 0.48 - centerY;
    const topSafe = height * (portrait ? 0.2 : 0.2);
    const gap = Math.max(16, Math.min(28, height * 0.025));
    const ribbonY = Math.min(
      topSafe + ribbonHeight / 2 - centerY,
      monsterY - monsterMaxHeight / 2 - gap - ribbonHeight / 2,
    );
    const desiredLevelY = height * 0.75 - centerY;
    const vfxWidth = Math.min(safeWidth * 1.28, portrait ? 470 : 600);
    return {
      safeWidth,
      safeHeight,
      ribbonWidth,
      ribbonHeight,
      monsterMaxWidth,
      monsterMaxHeight,
      levelWidth,
      levelHeight,
      ribbonY,
      monsterY,
      vfxWidth,
      vfxHeight: Math.min(safeHeight * 0.86, vfxWidth * (602 / 717)),
      levelY: desiredLevelY,
      gap,
    };
  };

  function fitSpriteToBox(sprite: Sprite, maxWidth: number, maxHeight: number) {
    const textureWidth = Math.max(1, sprite.texture.width);
    const textureHeight = Math.max(1, sprite.texture.height);
    const fitScale = Math.min(maxWidth / textureWidth, maxHeight / textureHeight);
    sprite.scale.set(1);
    sprite.width = textureWidth;
    sprite.height = textureHeight;
    return fitScale;
  }

  // Audio hooks stay self-contained so real assets can replace these tones
  // later without coupling the evolution timeline to a loader.
  function playEvolutionTone(startFrequency: number, endFrequency: number, duration: number, volume: number) {
    try {
      pickupAudioContext ??= new AudioContext();
      if (pickupAudioContext.state === "suspended") void pickupAudioContext.resume();
      const now = pickupAudioContext.currentTime;
      const oscillator = pickupAudioContext.createOscillator();
      const gain = pickupAudioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(startFrequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(
        volume * SFX_VOLUME_MULTIPLIER,
        now + 0.01,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain).connect(pickupAudioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.01);
    } catch {
      // Audio is optional; browser policy must never block an evolution.
    }
  }
  const evolutionChargeSfx = () => playEvolutionTone(260, 620, 0.42, 0.035);
  const evolutionFlashSfx = () => playEvolutionTone(150, 72, 0.12, 0.07);
  const evolutionRevealSfx = () => playEvolutionTone(620, 980, 0.18, 0.055);
  const evolutionLevelSfx = () => playEvolutionTone(760, 1120, 0.12, 0.035);

  function configureEvolutionSprite(
    sprite: Sprite,
    index: number,
    usePose: boolean,
  ) {
    const { portal } = getActiveWorld();
    const isPortal = index === progression.stages.length;
    const pose = usePose ? getEvolutionCreaturePose(index) : undefined;
    sprite.texture = pose ?? (isPortal ? assetRegistry.get(portal.texture) : getPlayerFallback());
    sprite.scale.set(1);
    if (isPortal && portal.size) sprite.setSize(portal.size.width, portal.size.height);
    sprite.position.set(0, evolutionLayout?.monsterY ?? 0);
  }

  function getEvolutionCreaturePose(index: number) {
    const creature = selection.player(levelManager.activeId);
    if (!creature || index >= progression.stages.length) return;
    return creaturePoses.get(creature, index + 1);
  }

  function refreshEvolutionCreatureSprites() {
    if (!evolving || !evolutionLayout || evolutionTarget >= progression.stages.length) return;
    const previous = transformingSlime ? slimePose : getEvolutionCreaturePose(evolutionTarget - 1);
    const next = getEvolutionCreaturePose(evolutionTarget);
    if ((!previous || previous === previousEvolutionSprite.texture) &&
        (!next || next === nextEvolutionSprite.texture)) return;
    if (previous) previousEvolutionSprite.texture = previous;
    if (next) nextEvolutionSprite.texture = next;
    fitEvolutionMonsters(evolutionLayout);
  }

  function fitEvolutionMonsters(layout: EvolutionLayout) {
    const maxWidth = layout.monsterMaxWidth / 1.12;
    const maxHeight = layout.monsterMaxHeight / 1.12;
    const scale = Math.min(
      fitSpriteToBox(previousEvolutionSprite, maxWidth, maxHeight),
      fitSpriteToBox(nextEvolutionSprite, maxWidth, maxHeight),
    );
    monsterLayoutContainer.scale.set(scale);
    return scale;
  }

  function evolutionDebugLayout(
    layout: EvolutionLayout,
    ribbonScale: number,
    monsterScale: number,
    levelScale: number,
  ) {
    const ribbonWidth = evolutionBanner.texture.width * ribbonScale * 1.08;
    const monsterWidth = nextEvolutionSprite.texture.width * monsterScale * 1.12;
    const monsterHeight = nextEvolutionSprite.texture.height * monsterScale * 1.12;
    const levelWidth = evolutionLevelPlate.texture.width * levelScale;
    console.assert(ribbonWidth <= layout.ribbonWidth + 0.5, "Evolution ribbon exceeded safe width");
    console.assert(monsterWidth <= layout.monsterMaxWidth + 0.5, "Evolution monster exceeded safe width");
    console.assert(monsterHeight <= layout.monsterMaxHeight + 0.5, "Evolution monster exceeded safe height");
    console.assert(levelWidth <= layout.levelWidth + 0.5, "Evolution level plate exceeded safe width");
  }

  function layoutEvolutionPresentation() {
    if (!evolutionLayout) evolutionLayout = getEvolutionLayout();
    const layout = evolutionLayout;
    evolutionFx.scale.set(1);
    evolutionFx.position.set(window.innerWidth / 2, window.innerHeight / 2);
    evolutionParticlesLayer.position.set(0, 0);
    evolutionEnergyRing.position.set(0, 0);
    evolutionVfx.width = layout.vfxWidth;
    evolutionVfx.height = layout.vfxHeight;
    evolutionVfxLayoutContainer.position.set(0, layout.monsterY);
    evolutionVfxAnimationContainer.scale.set(1);
    evolutionVfx.position.set(0, 0);
    evolutionFlash.position.set(0, layout.monsterY);
    ribbonLayoutContainer.position.set(0, layout.ribbonY);
    ribbonAnimationContainer.scale.set(1);
    evolutionBanner.scale.set(1);
    evolutionBanner.width = evolutionBanner.texture.width;
    evolutionBanner.height = evolutionBanner.texture.height;
    const ribbonBaseScale = fitSpriteToBox(
      evolutionBanner,
      layout.ribbonWidth / 1.08,
      layout.ribbonHeight / 1.08,
    );
    ribbonLayoutContainer.scale.set(ribbonBaseScale);
    evolutionBanner.position.set(0, 0);
    levelLayoutContainer.scale.set(1);
    levelAnimationContainer.scale.set(1);
    evolutionLevelPlate.scale.set(1);
    evolutionLevelPlate.width = evolutionLevelPlate.texture.width;
    evolutionLevelPlate.height = evolutionLevelPlate.texture.height;
    const levelBaseScale = fitSpriteToBox(
      evolutionLevelPlate,
      layout.levelWidth,
      layout.levelHeight,
    );
    levelLayoutContainer.scale.set(levelBaseScale);
    evolutionLevelPlate.position.set(0, 0);
    evolutionLevel.position.set(0, -3);
    monsterLayoutContainer.position.set(0, layout.monsterY);
    monsterAnimationContainer.position.set(0, 0);
    monsterAnimationContainer.scale.set(1);
    const monsterBaseScale = fitEvolutionMonsters(layout);
    previousEvolutionSprite.position.set(0, 0);
    nextEvolutionSprite.position.set(0, 0);
    const monsterBounds = nextEvolutionSprite.getBounds();
    const desiredLevelGlobalY = window.innerHeight * 0.75;
    const levelGlobalY = Math.max(
      monsterBounds.bottom + layout.gap,
      desiredLevelGlobalY,
    );
    const levelLocal = evolutionFx.toLocal({
      x: window.innerWidth / 2,
      y: levelGlobalY,
    });
    layout.levelY = levelLocal.y;
    levelLayoutContainer.position.set(0, layout.levelY);
    evolutionDebugLayout(layout, ribbonBaseScale, monsterBaseScale, levelBaseScale);
  }

  function spawnEvolutionChargeParticles(particleCount = 20) {
    for (let i = 0; i < particleCount; i += 1) {
      const angle = (i / particleCount) * Math.PI * 2;
      const color = i % 3 === 0 ? 0xfff2a6 : i % 3 === 1 ? 0xc879ff : 0xffffff;
      const particle = new Graphics()
        .star(0, 0, i % 4 === 0 ? 4 : 3, 5, i % 4 === 0 ? 2.4 : 1.7)
        .fill(color);
      evolutionParticlesLayer.addChild(particle);
      evolutionParticles.push({
        sprite: particle,
        angle,
        radius: 120 + (i % 5) * 25,
        speed: 0.65 + (i % 4) * 0.1,
        life: 1,
        maxLife: 1,
        targetY: -30 + (i % 3) * 20,
        color,
      });
    }
  }

  function ensureNextCards() {
    const next = campaignManager.getNextWorldId();
    if (next && progression.isPortalActive) selection.ensureCards(next);
  }

  function preloadNextWorld() {
    const id = campaignManager.getNextWorldId();
    if (id === null) return;
    preloadMenu(id);
    const { manifest } = WORLD_LEVELS[id].data;
    if (assetRegistry.isLoaded(manifest)) return;
    let load = worldManifestLoads.get(id);
    if (!load) {
      load = { pending: false, retryAfter: 0 };
      worldManifestLoads.set(id, load);
    }
    if (load.pending || performance.now() < load.retryAfter) return;
    playerSystem.preloadCreature(id);
    getLevel(id).loadScenery().catch((error: unknown) =>
      console.error(`${id} scenery preload failed`, error));
    const status = load;
    status.pending = true;
    assetRegistry.loadManifest(manifest).catch((error: unknown) => {
      console.error(`${id} preload failed; will retry`, error);
      status.retryAfter = performance.now() + 1000;
    }).finally(() => {
      status.pending = false;
    });
  }

  function startWorldTransition() {
    if (
      evolving ||
      progression.state !== "PORTAL_COMPLETED"
    ) {
      return false;
    }
    progression.beginTransition();
    pendingPortalTransition = true;
    evolutionDelayRemaining = 0;
    return true;
  }

  /** Reset the player-facing and local progression state exactly once when a
   * real campaign world transition is committed. Scene re-entry and pause /
   * resume deliberately do not call this function. */
  function resetForNewWorld(worldId: LevelId) {
    if (campaignManager.getCurrentWorldId() === worldId) {
      return;
    }
    selection.ensureCards(worldId);
    preloadMenu(worldId);
    progression.prepareForNewWorld(getWorldEvolutionConfig(worldId));
    currency = 0;
    upgradePoints = 0;
    upgradeLevels.speed = 0;
    upgradeLevels.pickupRadius = 0;
    playerSystem.resetForNewWorld();
    carried = 0;
    playerCollected = 0;
    eggSystem.clear();
    powerUpManager.reset();
    depositing = false;
    depositElapsed = 0;
    pendingDelivery = null;
    pendingCreatureEvolution = undefined;
    creaturePoses.retain();
    depositingEggs = [];
    depositEggOrigins = [];
    depositArrivals = [];
    baseVisualDelivered = 0;
    pendingEvolutionIndex = null;
    evolutionDelayRemaining = 0;
    firstClusterDelivered = false;
    firstGoldMineSpawned = false;
    goldMineFirstEligibleAt = Number.POSITIVE_INFINITY;
    lastObservedGoldMineState = goldMineSystem.getSnapshot().state;
    eggMineMarkersRetired = false;
    eggMineMarkersDismissed = false;
    eggMineMarkerDismissElapsed = -1;
    eggMineTutorialShown = false;
    contextualPowerUpPending = null;
    contextualPowerUpRequestedAt = Number.NEGATIVE_INFINITY;
    firstPowerUpDelivered = false;
    powerUpsDelivered = 0;
    lastPowerUpDeliveredTime = -Infinity;
    goldMineUnlockRequested = false;
    goldMineIntroduced = false;
    upgradeContactProgress = 0;
    upgradeStationArmed = true;
    upgradeStationUnlocked = false;
    upgradeUnlockRequested = false;
    upgradeFtueVisible = false;
    upgradeTutorialStep = 0;
    upgradeTutorialElapsed = 0;
    upgradeSpawnElapsed = 0;
    firstUpgradeCompleted = false;
    upgradeStation.visible = false;
    upgradeStation.alpha = 0;
    upgradeStation.scale.set(1);
    speedWasActive = false;
    rangeWasActive = false;
    orbitWasActive = false;
    orbitTransitionRemaining = 0;
    orbitFxStrength = 0;
    orbitAngle = 0;
    speedTrailElapsed = 0;
    speedBurstElapsed = 0;
    speedBurstStrength = 0;
    speedParticles.splice(0).forEach((particle) => particle.sprite.destroy());
    magnetizedEggs.clear();
    currencyBursts.splice(0).forEach((burst) => burst.sprite.destroy());
    refreshUpgradeButtons();
    updateUI();
  }

  function activateNextCampaignWorld() {
    // CampaignManager chooses the destination; LevelManager still performs
    // the actual Scene activation.
    const nextWorld = campaignManager.getNextWorldId();
    if (nextWorld !== null && levelManager.activeId !== nextWorld) {
      levelManager.load(nextWorld);
      resetForNewWorld(nextWorld);
      levelManager.activate(nextWorld);
    } else {
      progression.completeWorld();
    }
    return nextWorld;
  }

  function startEvolutionFeedback(nextIndex: number) {
    const isNewWorldTransition = nextIndex === progression.stages.length;
    if (isNewWorldTransition) campaignWorldTransitionActivated = false;
    evolving = true;
    nestSprite.visible = !isNewWorldTransition;
    input.x = 0;
    input.y = 0;
    joystickActive = false;
    joystick.visible = false;
    evolutionTarget = nextIndex;
    evolutionElapsed = 0;
    evolutionHitStopRemaining = 0;
    evolutionImpactTriggered = false;
    evolutionRevealTriggered = false;
    evolutionRibbonTriggered = false;
    evolutionLevelTriggered = false;
    evolutionSkipRequested = false;
    evolutionLayout = getEvolutionLayout();
    basePreview.visible = false;
    basePreview.scale.set(1);
    nestPreviewJuiceActive = false;
    const previousIndex = Math.max(0, nextIndex - 1);
    configureEvolutionSprite(previousEvolutionSprite, previousIndex, !isNewWorldTransition && !transformingSlime);
    if (transformingSlime && slimePose) previousEvolutionSprite.texture = slimePose;
    configureEvolutionSprite(nextEvolutionSprite, nextIndex, !isNewWorldTransition);
    previousEvolutionSprite.visible = !isNewWorldTransition;
    nextEvolutionSprite.visible = isNewWorldTransition;
    previousEvolutionSprite.alpha = 1;
    nextEvolutionSprite.alpha = 1;
    monsterAnimationContainer.alpha = 1;
    monsterAnimationContainer.scale.set(1);
    evolutionVfx.alpha = 0;
    evolutionVfx.visible = true;
    evolutionVfxAnimationContainer.scale.set(0.8);
    evolutionEnergyRing.alpha = 0;
    evolutionEnergyRing.visible = true;
    evolutionFlash.alpha = 0;
    evolutionBanner.visible = false;
    evolutionBanner.alpha = 0;
    ribbonAnimationContainer.scale.set(0.5);
    ribbonLayoutContainer.visible = !isNewWorldTransition;
    evolutionLevelPlate.visible = false;
    evolutionLevel.alpha = 0;
    evolutionLevelPlate.alpha = 0;
    levelAnimationContainer.scale.set(0);
    evolutionLevel.text = isNewWorldTransition ? "New World" : `Level ${evolutionTarget + 1}`;
    const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    evolutionStart = center;
    evolutionFx.position.copyFrom(center);
    evolutionFx.scale.set(1);
    layoutEvolutionPresentation();
    monsterAnimationContainer.scale.set(0.65);
    if (isNewWorldTransition) {
      // The portal is the only subject of this transition: keep it exactly
      // centered, then let the dedicated timeline below grow and fade it.
      // Keep the portal UI on the current world until the portal reaches the
      // next-world reveal threshold in the dedicated timeline below.
      camera.visible = true;
      worldSign.node.visible = false;
      base.visible = false;
      player.visible = false;
      eggLayer.visible = false;
      specialEggLayer.visible = false;
      fugitiveLayer.visible = false;
      goldMineLayer.visible = false;
      upgradeStation.visible = false;
      evolutionVfx.visible = false;
      evolutionEnergyRing.visible = false;
      evolutionLevelPlate.visible = false;
      evolutionLevel.visible = false;
      monsterLayoutContainer.position.set(0, 0);
      evolutionVfxLayoutContainer.position.set(0, 0);
      evolutionFlash.position.set(0, 0);
      monsterAnimationContainer.scale.set(0.55);
    }
    layoutEvolutionPresentation();
    if (isNewWorldTransition) {
      monsterLayoutContainer.position.set(0, 0);
      evolutionVfxLayoutContainer.position.set(0, 0);
      evolutionFlash.position.set(0, 0);
    }
    ui.alpha = 1;
    evolutionOverlay.alpha = 0;
    evolutionOverlay.eventMode = "static";
    evolutionOverlay.cursor = "pointer";
    evolutionOverlay.visible = true;
    evolutionFx.visible = true;
    evolutionParticles.length = 0;
    if (!isNewWorldTransition) spawnEvolutionChargeParticles();
    evolutionChargeSfx();
  }

  function unlockUpgradeStationTutorial() {
    if (!hasCreature()) return;
    if (upgradeStationUnlocked) return;
    upgradeUnlockRequested = true;
    if (!upgradeAssetsReady) {
      void preloadUpgradeAssets();
      return;
    }
    upgradeStationUnlocked = true;
    const { upgradeTutorial } = getActiveWorld();
    if (upgradeTutorial && upgradeTutorialStep === 0) {
      upgradeTutorialStep = 1;
    }
    upgradeFtueVisible = upgradeTutorial;
    upgradeSpawnElapsed = 0;
    upgradeStation.visible = true;
    upgradeStation.scale.set(0.1);
    upgradeStation.alpha = 0;
    if (upgradeTutorial && !firstUpgradeCompleted) setTutorialTarget("UPGRADE");
    upgradeStationArmed = true;
    sessionTelemetry.record(time, "UPGRADE_INTRODUCED", "MEDIUM");
  }

  // Past this the portal art, drawn for the nest, looks blurred.
  const PORTAL_MAX_SCALE = 3;
  function updateEvolutionFeedback(dt: number) {
    if (!evolving) return;
    if (evolutionHitStopRemaining > 0) {
      evolutionHitStopRemaining = Math.max(0, evolutionHitStopRemaining - dt);
      return;
    }
    evolutionElapsed += dt;
    if (evolutionTarget === progression.stages.length) {
      const portalGrowth = easeInCubic(remap(evolutionElapsed, 0.04, 1.05));
      const portalScale = 0.55 + (PORTAL_MAX_SCALE - 0.55) * portalGrowth;
      const portalIntro = remap(evolutionElapsed, 0.04, 0.72);
      const portalFade = 1 - easeInCubic(remap(evolutionElapsed, 0.8, 1.05));
      const nextWorldRevealReady = evolutionElapsed >= 1.05;
      portalCover.setSize(window.innerWidth, window.innerHeight);
      portalCover.alpha = easeInOutSine(remap(evolutionElapsed, 0.35, 0.95)) *
        (1 - easeInOutSine(remap(evolutionElapsed, 1.12, 1.58)));
      portalCover.visible = true;
      evolutionOverlay.alpha = 0.5 * easeInOutSine(remap(evolutionElapsed, 0, 0.3));
      ui.alpha = 1 - 0.7 * easeInOutSine(remap(evolutionElapsed, 0, 0.24));
      monsterAnimationContainer.position.set(0, 0);
      monsterAnimationContainer.scale.set(portalScale);
      monsterAnimationContainer.alpha = Math.max(0, portalFade);
      nextEvolutionSprite.visible = true;
      previousEvolutionSprite.visible = false;
      evolutionEnergyRing.position.set(0, 0);
      evolutionEnergyRing.alpha = 1 - 0.25 * remap(evolutionElapsed, 1.2, 2.7);
      evolutionEnergyRing
        .clear()
        .ellipse(0, 92, 78 + portalIntro * 54, 17 + portalIntro * 10)
        .stroke({ color: 0xffd44d, alpha: 0.3 + portalIntro * 0.6, width: 3 });
      if (nextWorldRevealReady && !campaignWorldTransitionActivated) {
        campaignWorldTransitionActivated = true;
        camera.visible = true;
        activateNextCampaignWorld();
        worldSign.node.visible = false;
      }
      if (evolutionElapsed >= 1.62) finishEvolutionSequence();
      return;
    }
    const dimProgress = easeInOutSine(remap(evolutionElapsed, 0, 0.25));
    evolutionOverlay.alpha = 0.5 * dimProgress;
    ui.alpha = 1 - 0.7 * easeInOutSine(remap(evolutionElapsed, 0, 0.2));
    const focusProgress = easeOutCubic(remap(evolutionElapsed, 0.2, 0.7));
    const chargeProgress = easeInCubic(remap(evolutionElapsed, 0.6, 1.2));
    const oldScale =
      evolutionElapsed < 1.2
        ? 1 + 0.08 * focusProgress + Math.sin(evolutionElapsed * 22) * 0.012 * chargeProgress
        : 1.08 - 0.33 * easeInCubic(remap(evolutionElapsed, 1.2, 1.3));
    monsterAnimationContainer.scale.set(oldScale);
    monsterAnimationContainer.y = -8 * focusProgress + Math.sin(evolutionElapsed * 24) * 2 * chargeProgress;
    evolutionVfx.alpha = 0.08 + 0.92 * chargeProgress;
    evolutionVfxAnimationContainer.scale.set(0.8 + 0.38 * chargeProgress);
    evolutionVfx.rotation = evolutionElapsed * 0.12;
    evolutionEnergyRing
      .clear()
      .ellipse(0, (evolutionLayout?.monsterY ?? 0) + 92, 70 + chargeProgress * 42, 15 + chargeProgress * 7)
      .stroke({ color: 0xffd44d, alpha: 0.18 + chargeProgress * 0.6, width: 3 });
    evolutionEnergyRing.alpha = Math.min(1, chargeProgress * 1.5);
    evolutionEnergyRing.rotation = evolutionElapsed * 2.2;
    for (const particle of evolutionParticles) {
      particle.life = Math.max(0, particle.life - dt * 0.24);
      particle.angle += particle.speed * dt * (0.7 + chargeProgress * 1.8);
      const convergence = easeInCubic(remap(evolutionElapsed, 0.35, 1.32));
      const radius = particle.radius * (1 - convergence * 0.82);
      particle.sprite.position.set(
        Math.cos(particle.angle) * radius,
        Math.sin(particle.angle) * radius * 0.7 + particle.targetY * convergence,
      );
      particle.sprite.alpha = Math.max(0, particle.life) * (0.25 + chargeProgress * 0.85);
      particle.sprite.scale.set(0.6 + chargeProgress * 0.7);
    }
    if (!evolutionImpactTriggered && evolutionElapsed >= 1.3) {
      evolutionImpactTriggered = true;
      previousEvolutionSprite.visible = false;
      nextEvolutionSprite.visible = true;
      monsterAnimationContainer.scale.set(0.65);
      evolutionFlash.alpha = 0.45;
      evolutionVfx.alpha = 1;
      evolutionVfxAnimationContainer.scale.set(1.28);
      evolutionEnergyRing.alpha = 1;
      evolutionFlashSfx();
      evolutionRevealSfx();
      shakeCamera(0.1, 5);
      cameraPunchTime = 0.11;
      cameraPunchDuration = 0.11;
      cameraPunchStrength = 0.015;
      evolutionHitStopRemaining = 0.065;
      evolutionElapsed = 1.3;
    }
    if (evolutionImpactTriggered) {
      const revealProgress = easeOutBack(remap(evolutionElapsed, 1.3, 1.62));
      monsterAnimationContainer.scale.set(0.65 + 0.47 * revealProgress);
      evolutionFlash.alpha = Math.max(0, 0.45 * (1 - remap(evolutionElapsed, 1.3, 1.4)));
      evolutionVfx.alpha = 1 - 0.18 * remap(evolutionElapsed, 1.3, 1.9);
      evolutionVfxAnimationContainer.scale.set(1.28 - 0.12 * remap(evolutionElapsed, 1.3, 1.9));
    }
    if (!evolutionRevealTriggered && evolutionElapsed >= 1.45) {
      evolutionRevealTriggered = true;
      spawnEvolutionChargeParticles(5);
    }
    if (
      !evolutionRibbonTriggered &&
      evolutionElapsed >= 1.7
    ) {
      evolutionRibbonTriggered = true;
      evolutionBanner.visible = true;
    }
    if (evolutionRibbonTriggered) {
      const ribbonProgress = remap(evolutionElapsed, 1.7, 2.0);
      const ribbonBounce = ribbonProgress < 0.65
        ? easeOutBack(ribbonProgress / 0.65)
        : 1 - 0.04 * Math.sin(remap(ribbonProgress, 0.65, 1) * Math.PI);
      evolutionBanner.alpha = easeOutCubic(ribbonProgress);
      ribbonAnimationContainer.scale.set(0.5 + 0.58 * ribbonBounce);
      ribbonLayoutContainer.y = (evolutionLayout?.ribbonY ?? -180) - 12 * (1 - easeOutCubic(ribbonProgress));
    }
    if (!evolutionLevelTriggered && evolutionElapsed >= 2.05) {
      evolutionLevelTriggered = true;
      evolutionLevelPlate.visible = true;
      evolutionLevel.visible = true;
      evolutionLevelSfx();
    }
    if (evolutionLevelTriggered) {
      const levelProgress = 0.75 + 0.3 * easeOutBack(remap(evolutionElapsed, 2.05, 2.3));
      evolutionLevelPlate.alpha = Math.min(1, remap(evolutionElapsed, 2.05, 2.2));
      evolutionLevel.alpha = evolutionLevelPlate.alpha;
      levelAnimationContainer.scale.set(levelProgress);
      levelLayoutContainer.y = (evolutionLayout?.levelY ?? 180) + 10 * (1 - easeOutCubic(remap(evolutionElapsed, 2.05, 2.3)));
    }
    if (evolutionElapsed >= 2.3) {
      const idle = Math.sin((evolutionElapsed - 2.3) * 3.2);
      monsterAnimationContainer.y = idle * 2.5;
      evolutionVfx.rotation += dt * 0.8;
      ribbonLayoutContainer.y = (evolutionLayout?.ribbonY ?? -180) + Math.sin((evolutionElapsed - 2.3) * 1.8) * 1.5;
    }
    if (evolutionSkipRequested || evolutionElapsed >= 3.2) finishEvolutionSequence();
  }

  function finishEvolutionSequence() {
    if (!evolving) return;
    for (const particle of evolutionParticles) particle.sprite.destroy();
    evolutionParticles.length = 0;
    evolutionFx.visible = false;
    portalCover.visible = false;
    evolutionOverlay.visible = false;
    evolutionOverlay.eventMode = "none";
    evolutionOverlay.alpha = 0;
    if (evolutionTarget < progression.stages.length) {
      previousEvolutionSprite.texture = getPlayerFallback();
      nextEvolutionSprite.texture = getPlayerFallback();
    }
    ui.alpha = 1;
    evolving = false;
    pendingCreatureEvolution = undefined;
    const enteredNextWorld = progression.state === "TRANSITIONING";
    if (!enteredNextWorld) {
      progression.completeEvolution(evolutionTarget);
      ensureNextCards();
      // A large delivery can skip evolutions; the funnel still counts each one.
      const worldId = getActiveLevelDesign().worldId;
      if (transformingSlime) milestones.reach(`evolution:${worldId}-1`);
      for (let evolution = 2; evolution <= evolutionTarget + 1; evolution += 1) {
        milestones.reach(`evolution:${worldId}-${evolution}`);
      }
    }
    refreshWorldSignCounter();
    // The portal timeline activates the next world before this cleanup runs.
    // Detect entry from the transition target itself so gameplay layers are
    // restored after the portal reveal instead of leaving only the terrain.
    if (enteredNextWorld) {
      const activeDesign = getActiveLevelDesign();
      portalActivated = true;
      portalActivationElapsed = 0;
      portalActivationFx.visible = true;
      nestSprite.visible = true;
      base.visible = true;
      worldSign.node.visible = getActiveWorld().sign !== null;
      progression.enterActiveWorld();
      refreshWorldSignCounter();
      camera.visible = true;
      player.visible = true;
      player.position.copyFrom(activeDesign.player.initialPosition);
      eggLayer.visible = true;
      specialEggLayer.visible = true;
      fugitiveLayer.visible = true;
      goldMineLayer.visible = true;
      // Upgrade Station keeps its normal visibility rule below: it appears
      // only when an upgrade is unlocked and the player has enough currency.
    }
    saveProgress();
    sessionTelemetry.record(time, "EVOLUTION", "MACRO", String(evolutionTarget));
    lastEvolutionTime = time;
    redrawPlayer();
    redrawBasePreview();
    if (enteredNextWorld) setTutorialTarget(null);
    pacingDirector.request("POST_EVOLUTION");
    if (evolutionTarget === 1 && !hideTutorialCompleted) hideTutorialArmed = true;
    if (basePreview.visible) {
      basePreview.scale.set(0.08);
      nestPreviewJuiceElapsed = 0;
      nestPreviewJuiceActive = true;
    }
    if (transformingSlime) {
      transformingSlime = false;
      slimePose?.destroy(true);
      slimePose = undefined;
      if (gameplayStarted) poki.gameplayStart();
      else startGameplay();
    }
    // A large delivery can jump past this evolution; unlocking twice does nothing.
    if (evolutionTarget >= UPGRADE_CONFIG.stationLocalEvolution && evolutionTarget < progression.stages.length) {
      unlockUpgradeStationTutorial();
    }
    const fugitiveDesign = getActiveLevelDesign().fugitive;
    if (
      fugitiveDesign.enabled &&
      evolutionTarget === fugitiveDesign.firstSpawnLocalEvolution &&
      !evolution3FugitiveTriggered
    ) {
      firstFugitiveDueAt = time + (fugitiveDesign.firstSpawnDelay ?? 0);
      tryReleaseFirstFugitive();
    }
    const { fugitiveBatchStageIndex, unlockMineOnEvolution } = getActiveWorld();
    if (
      fugitiveBatchStageIndex !== undefined &&
      evolutionTarget >= fugitiveBatchStageIndex &&
      !lateFugitiveBatchTriggered &&
      getActiveLevelDesign().fugitive.enabled
    ) {
      fugitiveSystem.spawnBatch(getFugitiveBatchPositions(), {
        speedBonus: Math.max(0, upgrades.speed - BASE_PLAYER_SPEED),
      });
      lateFugitiveBatchTriggered = true;
      sessionTelemetry.record(time, "FUGITIVE_SPAWNED", "MACRO", "GRASS_LEVEL_8");
    }
    if (unlockMineOnEvolution) {
      tryUnlockGoldMineForCurrentRegion();
    }
    updateUI();
  }

  function spawnCurrencyJuice(amount: number, coinEggCount = 0) {
    const start = base.toGlobal({ x: 0, y: 0 });
    const visualCount = Math.min(24, Math.max(1, Math.ceil(amount / 2)));
    for (let i = 0; i < visualCount; i += 1) {
      const sprite = new Graphics()
        .circle(0, 0, coinEggCount > 0 ? 9 : 7)
        .fill(coinEggCount > 0 ? 0xffffd0 : 0xfff2a6)
        .circle(0, 0, coinEggCount > 0 ? 4 : 3)
        .fill(coinEggCount > 0 ? 0xffd45c : 0xffc95c);
      sprite.position.set(start.x, start.y);
      app.stage.addChild(sprite);
      currencyBursts.push({
        sprite,
        elapsed: -i * 0.08,
        start: { x: start.x, y: start.y },
      });
    }
  }

  // Re-assert foreground ordering after all static world effects/layers have
  // been created. Dynamic eggs are inserted below the player and therefore
  // remain covered by vegetation as well.
  world.setChildIndex(defaultLevel.obstacles, world.children.length - 1);

  function clearSceneOwnedRuntimeState() {
    // The player, camera, HUD and shared session remain alive. Everything
    // below is transient state owned by the current world instance.
    enemySystem.clear();
    guardSystem.clear();
    getActiveTutorialSystem().exit();
    tutorialEnemy = null;
    thief = null;
    tutorialEgg = null;
    guideEgg = null;
    hideTutorialBush = null;
    directionalArrowTrail.clear();
    baseIndicator.visible = false;
    tutorialIndicatorLabel.visible = false;
    eggSystem.clear();
    specialEggSystem.clear();
    fugitiveSystem.clear();
    fugitiveInterest = null;
    powerUpManager.reset();
    pacingDirector.reset();
    goldMineSystem.resetForScene();
    firstGoldMineSpawned = false;
    goldMineFirstEligibleAt = Number.POSITIVE_INFINITY;
    lastObservedGoldMineState = goldMineSystem.getSnapshot().state;
    eggMineMarkersRetired = false;
    eggMineMarkersDismissed = false;
    eggMineMarkerDismissElapsed = -1;
    eggMineTutorialShown = false;
    contextualPowerUpPending = null;
    contextualPowerUpRequestedAt = Number.NEGATIVE_INFINITY;
    normalPowerUpEntities.clear();
    pendingNormalPowerUpRespawns.clear();
    postEvolutionOpportunity = null;
    recentOpportunityZones = [];
    selectedOpportunityZoneId = null;
    opportunityZoneRuntime = createZoneRuntime(
      getActiveLevelDesign().pacing.opportunityZones,
    );
    eggRespawnTimer = 0;
    eggRespawnPending = false;
    evolution3FugitiveTriggered = false;
    firstFugitiveDueAt = null;
    lateFugitiveBatchTriggered = false;
    initialPowerUpsSpawned = false;
    goldMineTargetRegion = null;
    goldMineWaveStrength = 0;
    portalActivated = false;
    portalActivationFx.visible = false;
    pendingEvolutionIndex = null;
    evolutionDelayRemaining = 0;
    portalActivationElapsed = 0;
  }

  // The nest shows its name as artwork, so it has no text here.
  const INDICATOR_LABELS: Record<TutorialTarget | GuideTargetType, string> = {
    BUSH: "HIDE",
    ENEMY: "STEAL",
    NEST: "",
    UPGRADE: "UPGRADE",
    FUGITIVE: "CATCH",
    GOLD_MINE: "Egg Mine",
    MAGNET: "MAGNET",
    EGG: "PICK UP",
  };

  const getBushPosition = (bush: (typeof defaultLevel.bushes)[number]): Point => ({
    x: bush.x,
    y: bush.y - bush.height * 0.44,
  });

  /** Where the active lesson points, or null while it has nothing to show. */
  function getTutorialTargetPosition(rivalThreat: boolean): Point | null {
    switch (getActiveTutorialTarget()) {
      case "NEST":
        return base.position;
      case "EGG":
        return tutorialEgg?.position ?? null;
      case "UPGRADE":
        return upgradeStation.visible ? upgradeStation.position : null;
      case "ENEMY":
        return tutorialEnemy && tutorialEnemy.eggs.length > 0
          ? tutorialEnemy.container.position
          : null;
      case "BUSH":
        return rivalThreat && hideTutorialBush ? getBushPosition(hideTutorialBush) : null;
      case "GOLD_MINE":
        return goldMineSystem.getPosition();
      case "MAGNET": {
        const magnet = normalPowerUpEntities.get(SpecialEggType.Magnet);
        return magnet ? { x: magnet.container.x, y: magnet.baseY } : null;
      }
      default:
        return null;
    }
  }

  function getCarriedProgressValue() {
    return eggSystem.carriedEggs.reduce(
      (sum, egg) => sum + eggSystem.getEggData(egg).progressionValue,
      0,
    );
  }

  function getGuideCandidates(rivalThreat: boolean): GuideCandidates {
    if (thief?.eggs.length === 0) thief = null;
    // Keep the same egg while it exists, so the arrow does not jump around.
    if (!guideEgg?.visible || guideEgg.parent !== eggLayer) {
      guideEgg = findNearestTutorialEgg();
    }
    const mine = goldMineSystem.getSnapshot();
    const mineAwaits =
      hasCreature() &&
      goldMineSystem.visual.visible &&
      ["READY", "ACTIVE", "EXTRACTING", "FINAL_JACKPOT"].includes(mine.state) &&
      distance(player.position, mine.position) > GOLD_MINE_CONFIG.activationRadius;
    return {
      BUSH: rivalThreat ? getBushPosition(getNearestBush()) : null,
      ENEMY: thief?.container.position ?? null,
      NEST: null, // The immediate nest guide bypasses idle guidance.
      UPGRADE:
        upgradeStation.visible && upgradeStationArmed ? upgradeStation.position : null,
      FUGITIVE: fugitiveSystem.getSnapshot()?.position ?? null,
      GOLD_MINE: mineAwaits ? mine.position : null,
      EGG: guideEgg?.position ?? null,
    };
  }

  // The save has no tutorial data: what was learned follows from the evolution
  // and the upgrades, so older saves work too.
  function resumeLearnedProgress() {
    if (progression.stageIndex < 1) return;
    const tutorial = getActiveTutorialSystem();
    for (const objective of tutorial.config.objectives) {
      tutorial.markObjectiveComplete(objective.id);
    }
    setTutorialTarget(null);
    redIntroChaseCompleted = true;
    hideTutorialCompleted = true;
    magnetTutorialShown = true;
    enemyTutorialShown = true;
    if (progression.stageIndex < UPGRADE_CONFIG.stationLocalEvolution) return;
    if (upgradeLevels.speed > 0 || upgradeLevels.pickupRadius > 0) {
      firstUpgradeCompleted = true;
      upgradeTutorialStep = 3;
    }
    // startGameplay loads the artwork, which then opens the station.
    upgradeUnlockRequested = true;
  }

  function enterSceneRuntime() {
    const design = getActiveLevelDesign();
    levelProgressIndicator.setWorld(getWorldEvolutionConfig(design.worldId));
    activeLevelDesignId = design.worldId;
    if (levelManager.active) worldObjects.enter(levelManager.active);
    const { nest, sign, actorShadow } = getActiveWorld();
    nestSprite.texture = assetRegistry.get(nest.texture);
    if (nest.size) {
      nestSprite.setSize(nest.size.width, nest.size.height);
    } else {
      nestSprite.scale.set(1 / IMAGE_SCALE);
    }
    worldSign.node.visible = sign !== null;
    if (sign?.refreshOnEntry) refreshWorldSignCounter();
    actorShadows.setStyle(actorShadow);
    base.position.copyFrom(design.nest.position);
    // Keep the upgrade station close to the active player's Nest in both worlds.
    upgradeStation.position.set(design.nest.position.x + 300, design.nest.position.y);
    player.position.copyFrom(design.player.initialPosition);
    let restoredFromSave = false;
    if (restoreSavedSession && restoredWorld && levelManager.activeId === savedGame?.activeWorld) {
      player.position.set(restoredWorld.player.x, restoredWorld.player.y);
      // Open on the player instead of travelling there from the start point.
      const cameraTarget = getCameraTarget();
      camera.position.set(cameraTarget.x, cameraTarget.y);
      currency = restoredWorld.currency;
      upgradePoints = restoredWorld.upgradePoints;
      playerCollected = restoredWorld.playerCollected;
      upgradeLevels.speed = Math.max(0, Math.round((restoredWorld.upgrades.speed - BASE_PLAYER_SPEED) / 45));
      upgradeLevels.pickupRadius = Math.max(0, Math.round((restoredWorld.upgrades.pickupRadius - 92) / 18));
      playerSystem.upgrades.speed = restoredWorld.upgrades.speed;
      playerSystem.upgrades.pickupRadius = restoredWorld.upgrades.pickupRadius;
      const trail = layRestoredTrail(player.position, restoredWorld.carried, {
        first: getCarriedEggGap(),
        next: getCarriedEggStackGap(),
      });
      for (const position of trail) {
        const egg = eggSystem.spawnEgg(position, progression.stageIndex);
        eggLayer.removeChild(egg);
        eggSystem.addCarriedEgg(egg);
        egg.scale.set(getCarriedEggScale());
        world.addChildAt(egg, world.getChildIndex(player));
      }
      carried = restoredWorld.carried;
      restoreSavedSession = false;
      restoredFromSave = true;
    }
    enemySystem.resetForScene(design.rivals);
    guardSystem.resetForScene();
    pacingDirector.reset(design.pacing.director);
    playerSystem.redraw();
    retainCreaturePoses();
    getActiveTutorialSystem().enter();
    setTutorialTarget(getActiveTutorialTarget());
    if (restoredFromSave) {
      resumeLearnedProgress();
      const delivery = progression.recordDelivery(0);
      if (delivery.shouldEvolve && hasCreature()) {
        pendingEvolutionIndex = delivery.unlockedIndex;
      }
      ensureNextCards();
      updateUI();
    }
    saveProgress();
    spawnInitialPowerUps();
  }

  for (const [id, level] of levels) {
    const tutorial = getTutorial(id);
    levelManager.attachRuntime(id, createSceneRuntime({
      sceneId: id,
      context: sceneContext,
      design: level.design,
      evolution: getWorldEvolutionConfig(id),
      dependencies: {
        initialize: () => tutorial.initialize(),
        enter: enterSceneRuntime,
        update: (dt) => tutorial.update(dt),
        pause: () => tutorial.pause(),
        resume: () => tutorial.resume(),
        exit: clearSceneOwnedRuntimeState,
        dispose: () => tutorial.dispose(),
      },
    }));
  }

  function saveProgress() {
    const activeWorld = levelManager.activeId;
    const world = activeWorld ? getWorldEvolutionConfig(activeWorld).worldId : null;
    if (!activeWorld || !world) return;
    saveGameState({
      version: 1,
      activeWorld,
      completedWorlds: [...session.campaign.completedWorlds],
      milestones: milestones.reached,
      selections: selection.snapshot(),
      worlds: {
        [activeWorld]: {
          delivered: progression.delivered,
          globalDelivered: progression.globalDelivered,
          stageIndex: progression.stageIndex,
          progressionState: evolving && campaignWorldTransitionActivated && progression.state === "TRANSITIONING"
            ? "EVOLVING" : progression.state,
          player: { x: player.x, y: player.y },
          carried,
          playerCollected,
          currency,
          upgradePoints,
          upgrades: {
            speed: playerSystem.upgrades.speed,
            pickupRadius: playerSystem.upgrades.pickupRadius,
          },
        },
      },
    });
  }

  let saveElapsed = 0;
  window.addEventListener("pagehide", saveProgress);
  window.addEventListener("beforeunload", saveProgress);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveProgress();
  });

  function hideBootCover() {
    bootCover.visible = false;
    header.visible = false;
    hint.visible = false;
  }

  function updateCreatureChoice(dt: number) {
    const worldId = getActiveLevel().id;
    preloadMenu(worldId);
    if (choiceDelay === null) return;
    choiceDelay -= dt;
    if (choiceDelay > 0 || menuResources?.worldId !== worldId) return;
    choiceDelay = null;
    choosing = true;
    // A loaded save opens the menu before the first world frame, which lifts the cover.
    hideBootCover();
    pressedKeys.clear();
    releaseJoystick();
    if (gameplayStarted) poki.gameplayStop();
    milestones.reach(`menu:${worldId}`);
    saveProgress();
    openCreatureMenu(app, menuResources.resources, () => player.toGlobal({ x: 0, y: 0 }), (creature) => {
      if (!selection.choose(worldId, creature)) throw new Error("Invalid creature choice");
      choicePreload.release(creature);
      enemySystem.refreshVisuals();
      milestones.reach(`creature:${worldId}-${creature}`);
      saveProgress();
      menuResources = undefined;
      choosing = false;
      transformingSlime = true;
      const target = progression.recordDelivery(0).unlockedIndex;
      pendingCreatureEvolution = target > 0 ? target + 1 : undefined;
      retainCreaturePoses();
      startEvolutionFeedback(target);
      updateUI();
    });
  }

  app.ticker.add((ticker) => {
    const dt = ticker.deltaMS / 1000;
    if (transformingSlime) {
      updateEvolutionFeedback(dt);
      return;
    }
    if (choosing) return;
    updateCreatureChoice(dt);
    if (choiceDelay !== null || choosing) return;
    levelManager.update(dt);
    if (!evolving) syncActiveLevelDesign();
    updateUpgradeTutorialHand(dt);
    if (upgradeMenuOpen || sdkAdPlaying) return;
    time += dt;
    saveElapsed += dt;
    if (saveElapsed >= 0.75) {
      saveElapsed = 0;
      saveProgress();
    }
    if (portalActivated) {
      portalActivationElapsed += dt;
      const pulse = (Math.sin(portalActivationElapsed * 3.2) + 1) * 0.5;
      const orbit = portalActivationElapsed * 0.9;
      portalActivationGlow
        .clear()
        .circle(0, 0, 66 + pulse * 18)
        .fill({ color: 0x4de7ff, alpha: 0.08 + pulse * 0.1 });
      portalActivationRing
        .clear()
        .ellipse(0, 0, 56 + pulse * 12, 19 + pulse * 5)
        .stroke({ color: 0xa7f6ff, alpha: 0.48 + pulse * 0.38, width: 4 });
      portalActivationSparks.clear();
      for (let i = 0; i < 8; i += 1) {
        const angle = orbit + (i / 8) * Math.PI * 2;
        const radius = 48 + Math.sin(portalActivationElapsed * 2.4 + i) * 8;
        portalActivationSparks
          .star(
            Math.cos(angle) * radius,
            Math.sin(angle) * radius * 0.42,
            4,
            7 + pulse * 3,
            2,
          )
          .fill({ color: i % 2 === 0 ? 0xffffff : 0x63d8ff, alpha: 0.55 + pulse * 0.35 });
      }
    }
    powerUpManager.update(dt);
    specialEggSystem.update(dt, time);
    tryRespawnNormalPowerUps();
    trySpawnContextualPowerUp();
    goldMineSystem.update(dt, time, player.position);
    const goldMineSnapshot = goldMineSystem.getSnapshot();
    if (firstGoldMineSpawned && goldMineSnapshot.state === "EXHAUSTED") {
      eggMineMarkersRetired = true;
    }
    worldSign.setLocked(!progression.isPortalActive && !progression.isPortalCompleted);
    eggMineMarkers.visible =
      hasCreature() &&
      getActiveWorld().showMineMarkers &&
      !eggMineMarkersRetired &&
      !eggMineMarkersDismissed &&
      firstFugitiveDueAt === null &&
      progression.stageIndex >=
        (getActiveLevelDesign().eggMine.firstSpawnLocalEvolution ?? 0);
    for (const marker of eggMineMarkerRuntimes) {
      const pulse = Math.sin(time * 2.6 + marker.phase);
      const lift = Math.max(0, pulse) * 10;
      if (eggMineMarkerDismissElapsed >= 0) {
        const dismissProgress = Math.min(
          1,
          eggMineMarkerDismissElapsed / 0.5,
        );
        const dismissEase = 1 - (1 - dismissProgress) ** 3;
        marker.sprite.position.y =
          marker.baseY - lift - dismissEase * 120;
        marker.sprite.scale.set(
          (1 - pulse * 0.035) * (1 - dismissEase * 0.35),
          (1 + pulse * 0.07) * (1 - dismissEase * 0.35),
        );
        marker.sprite.alpha = 1 - dismissEase;
      } else {
        marker.sprite.position.y = marker.baseY - lift;
        marker.sprite.scale.set(1 - pulse * 0.035, 1 + pulse * 0.07);
        marker.sprite.alpha = 1;
      }
    }
    if (
      !eggMineTutorialShown &&
      eggMineMarkers.visible &&
      eggMineMarkerRuntimes.some(
        (marker) => distance(player.position, marker.sprite.position) < 180,
      )
    ) {
      eggMineTutorialShown = true;
      eggMineMarkerDismissElapsed = 0;
      setTutorialTarget("GOLD_MINE");
    }
    if (eggMineMarkerDismissElapsed >= 0) {
      eggMineMarkerDismissElapsed += dt;
      if (eggMineMarkerDismissElapsed >= 0.5) {
        eggMineMarkersDismissed = true;
        eggMineMarkers.visible = false;
      }
    }
    if (
      getActiveTutorialTarget() === "GOLD_MINE" &&
      goldMineSnapshot.state !== "LOCKED" &&
      distance(player.position, goldMineSnapshot.position) <=
        GOLD_MINE_CONFIG.activationRadius
    ) {
      clearTutorialTarget("GOLD_MINE");
    }
    if (
      goldMineSnapshot.state === "ACTIVE" &&
      lastObservedGoldMineState !== "ACTIVE" &&
      lastObservedGoldMineState !== "EXTRACTING" &&
      lastObservedGoldMineState !== "FINAL_JACKPOT"
    ) {
      pacingDirector.recordReward("GoldMine", "SURPRISE", "HIGH");
      sessionTelemetry.record(time, "GOLD_MINE_ACTIVATED", "MACRO");
    }
    if (
      goldMineSnapshot.state === "EXHAUSTED" &&
      lastObservedGoldMineState !== "EXHAUSTED"
    ) {
      sessionTelemetry.record(time, "GOLD_MINE_COMPLETED", "MACRO");
    }
    lastObservedGoldMineState = goldMineSnapshot.state;
    goldMineWaveStrength = Math.max(0, goldMineWaveStrength - dt * 1.8);
    updateMagnetPulseVfx(dt, time);
    const speedActive =
      powerUpManager.getActive(SpecialEggType.Speed) !== undefined;
    if (speedWasActive && !speedActive && PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[SPEED EGG] Speed Expired");
    }
    speedWasActive = speedActive;
    const rangeActive =
      powerUpManager.getActive(SpecialEggType.Range) !== undefined;
    if (rangeWasActive && !rangeActive && PACING_DIRECTOR_CONFIG.debug) {
      console.debug("[RANGE EGG] Expired");
    }
    rangeWasActive = rangeActive;
    const orbitActive =
      powerUpManager.getActive(SpecialEggType.Orbit) !== undefined;
    const orbitJustActivated = !orbitWasActive && orbitActive;
    if (orbitWasActive !== orbitActive) {
      orbitWasActive = orbitActive;
      orbitTransitionRemaining = SPECIAL_EGG_CONFIG.orbit.transitionDuration;
    }
    const orbitInTransition = orbitTransitionRemaining > 0;
    if (orbitInTransition) {
      orbitTransitionRemaining = Math.max(0, orbitTransitionRemaining - dt);
    }
    const orbitLayoutActive = orbitActive || orbitInTransition;
    if (orbitLayoutActive) {
      const orbitRemaining =
        powerUpManager.getActive(SpecialEggType.Orbit)?.remaining ?? 0;
      const orbitSpeedFactor =
        orbitActive &&
        orbitRemaining <= SPECIAL_EGG_CONFIG.orbit.expirationWarningTime
          ? 0.78
          : 1;
      orbitAngle += SPECIAL_EGG_CONFIG.orbit.orbitSpeed * orbitSpeedFactor * dt;
      const orbitPosition = getOrbitCenterWorldPosition();
      orbitCenter.x += (orbitPosition.x - orbitCenter.x) * Math.min(1, dt * 18);
      orbitCenter.y += (orbitPosition.y - orbitCenter.y) * Math.min(1, dt * 18);
    } else {
      orbitCenter = getOrbitCenterWorldPosition();
    }
    const orbitFollowRate = orbitLayoutActive ? 8 : 12;
    orbitFxStrength = Math.max(
      0,
      orbitFxStrength - dt * (orbitLayoutActive ? 1.6 : 4),
    );
    if (orbitJustActivated) orbitFxStrength = 1;
    orbitFx.clear();
    if (orbitLayoutActive || orbitFxStrength > 0) {
      const orbitRadius =
        45 * getCurrentEggVisualScale() +
        28 +
        SPECIAL_EGG_CONFIG.orbit.orbitPadding +
        18;
      orbitFx.position.set(orbitCenter.x, orbitCenter.y);
      orbitFx.rotation = orbitAngle * 0.7;
      orbitFx.alpha = orbitLayoutActive ? 0.34 : orbitFxStrength * 0.34;
      orbitFx
        .arc(0, 0, orbitRadius, -0.95, 0.45)
        .stroke({ color: SPECIAL_EGG_CONFIG.orbit.tint, width: 3, alpha: 0.8 })
        .arc(0, 0, orbitRadius + 7, 2.1, 3.45)
        .stroke({ color: 0xffffff, width: 2, alpha: 0.72 });
    }
    updateSpeedFeedback(dt, time);
    playerSystem.updatePickupRangeIndicator(dt);
    refreshPowerUpHud();
    if (upgradeStationUnlocked && upgradeSpawnElapsed < 0.8) {
      upgradeSpawnElapsed += dt;
      const spawnProgress = Math.min(1, upgradeSpawnElapsed / 0.8);
      const easedSpawn = 1 - (1 - spawnProgress) ** 3;
      upgradeStation.scale.set(0.1 + easedSpawn * 0.9);
      upgradeStation.alpha = easedSpawn;
    }
    const cheapestUpgrade = Math.min(
      UPGRADE_CONFIG.initialCost +
        upgradeLevels.speed * UPGRADE_CONFIG.costStep,
      UPGRADE_CONFIG.initialCost +
        upgradeLevels.pickupRadius * UPGRADE_CONFIG.costStep,
    );
    const upgradeAvailable = currency >= cheapestUpgrade;
    if (upgradeStationUnlocked) {
      if (!upgradeMenuOpen) {
        upgradeStation.visible = upgradeAvailable;
      }
      upgradeFtueVisible = upgradeAvailable && getActiveWorld().upgradeTutorial;
    }
    if (upgradeFtueVisible) {
      if (upgradeSpawnElapsed >= 0.8) {
        upgradeStation.scale.set(1 + Math.sin(time * 7) * 0.08);
        upgradeStation.rotation = Math.sin(time * 4) * 0.05;
      }
    }
    upgradeAlert.visible = upgradeAvailable;
    if (upgradeAlert.visible) {
      upgradeAlert.scale.set(1 + Math.sin(time * 7) * 0.16);
      upgradeAlert.rotation = Math.sin(time * 11) * 0.08;
    }
    pickupFlash = Math.max(0, pickupFlash - dt);
    eggSystem.updateWorldEggMotion(dt, time);
    const rangeIndicatorActive =
      powerUpManager.getActive(SpecialEggType.Range) !== undefined;
    if (pickupFlash > 0) {
      const progress = 1 - pickupFlash / 0.42;
      pickupIndicator.alpha = rangeIndicatorActive
        ? 0.9 + Math.sin(progress * Math.PI) * 0.1
        : 0.72 + Math.sin(progress * Math.PI) * 0.28;
    } else {
      pickupIndicator.alpha = rangeIndicatorActive ? 0.92 : 0.72;
    }
    playerSystem.move(input.x, input.y, dt, evolving);
    const currentRegionAfterMove = getCurrentRegion(player.y);
    if (
      getRegionRank(currentRegionAfterMove) >
      getRegionRank(highestRegionDiscovered)
    ) {
      highestRegionDiscovered = currentRegionAfterMove;
    }
    updateEggPickupFeedback(dt);
    updateDepositFeedback(dt);
    if (getActiveTutorialTarget() === "BUSH") {
      hideTutorialBush = getNearestBush();
    }
    const hiddenNow = getBushCover(player.position) >= 0.5;
    if (hiddenNow !== playerHidden) {
      const wasHidden = playerHidden;
      playerHidden = hiddenNow;
      updateBushHideFeedback(playerHidden);
      animateCarriedEggsForBush(playerHidden);
      if (
        playerHidden &&
        getActiveTutorialTarget() === "BUSH" &&
        hideTutorialBush &&
        distance(player.position, {
          x: hideTutorialBush.x,
          y: hideTutorialBush.y - hideTutorialBush.height * 0.44,
        }) < Math.max(hideTutorialBush.width, hideTutorialBush.height)
      ) {
        hideTutorialCompleted = true;
        clearTutorialTarget("BUSH");
      }
      if (
        wasHidden &&
        !playerHidden &&
        hideTutorialCompleted &&
        !magnetTutorialShown &&
        getActiveTutorialTarget() === null &&
        normalPowerUpEntities.get(SpecialEggType.Magnet)?.container.visible
      ) {
        magnetTutorialShown = true;
        setTutorialTarget("MAGNET");
      }
    }
    updateCarriedEggBushAnimations(dt);
    const isPlayerMoving = Math.hypot(input.x, input.y) > 0.05;
    if (isPlayerMoving) milestones.reach("tutorial:first-move");
    playerSystem.updateIdleVisual(
      time,
      isPlayerMoving,
      evolving,
      Math.hypot(input.x, input.y),
    );
    handlePlayerRegionTransition();
    updateSessionPacing(dt);
    if (!playerHidden) {
      eggSystem.updateBushReleaseDistance(
        distance(player.position, previousPlayerPosition),
      );
    }
    const upgradeDistance = distance(player.position, upgradeStation.position);
    if (!upgradeStationArmed && upgradeDistance > 160) {
      upgradeStationArmed = true;
      upgradeContactProgress = 0;
      upgradeStationCore.clear();
    }
    if (
      upgradeStationUnlocked &&
      upgradeStationArmed &&
      !upgradeMenuOpen &&
      upgradeDistance < 118
    ) {
      upgradeContactProgress = Math.min(1, upgradeContactProgress + dt / 1.1);
      upgradeStationCore
        .clear()
        .arc(
          0,
          0,
          66,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * upgradeContactProgress,
        )
        .stroke({ color: 0xfff2a6, width: 8 });
      if (upgradeContactProgress >= 1) {
        poki.gameplayStop();
        upgradeMenuOpen = true;
        upgradeStationArmed = false;
        upgradePanel.visible = true;
        upgradeCurrencyHud.visible = true;
        upgradeOverlay.visible = true;
        upgradeFtueVisible = false;
        upgradeStation.rotation = 0;
        upgradeStation.scale.set(1);
        ui.setChildIndex(upgradeOverlay, ui.children.length - 1);
        ui.setChildIndex(upgradePanel, ui.children.length - 1);
        ui.setChildIndex(upgradeCurrencyHud, ui.children.length - 1);
        // Safety net for the normal station flow: the first panel opening
        // always starts the visual tutorial on the left upgrade card.
        if (
          getActiveWorld().upgradeTutorial &&
          upgradeTutorialStep === 0
        ) {
          upgradeTutorialStep = 1;
        }
        refreshUpgradeButtons();
        refreshUpgradeTutorialHand();
      }
    } else if (!upgradeMenuOpen) {
      upgradeContactProgress = Math.max(0, upgradeContactProgress - dt * 2.5);
      upgradeStationCore.clear();
    }
    tryReleaseFirstFugitive();
    fugitiveSystem.update(dt, time);
    updateJackpotBurst(dt);
    updateFugitiveExplosion(dt);
    updateMagnetAttraction(dt, time);
    for (const egg of eggSystem.eggs) {
      if (
        !depositing &&
        eggSystem.canPlayerCollectEgg(egg) &&
        distance(player.position, egg.position) <
          upgrades.pickupRadius *
            powerUpManager.getModifiers().pickupRangeMultiplier
      ) {
        const wasDropped = eggSystem.isDroppedEgg(egg);
        egg.visible = true;
        eggLayer.removeChild(egg);
        eggSystem.addCarriedEgg(egg);
        magnetizedEggs.delete(egg);
        egg.scale.set(getCarriedEggScale());
        beginEggPickupFeedback(egg);
        carried += 1;
        stackVisualController.onEggCollected(carried);
        if (getActiveTutorialTarget() === "EGG") {
          tutorialEggsCollected += 1;
          if (tutorialEggsCollected < CREATURE_CHOICE_EGGS) {
            tutorialEgg = findNearestTutorialEgg(egg);
            setTutorialTarget(tutorialEgg ? "EGG" : "NEST");
          } else {
            tutorialEgg = null;
            setTutorialTarget("NEST");
          }
        }
        if (!wasDropped && !eggRespawnPending) {
          eggRespawnPending = true;
          eggRespawnTimer = eggSystem.randomRespawnDelay(egg.position);
        }
        pickupFlash = 0.42;
        shakeCamera(0.14, 5);
        world.addChildAt(egg, world.getChildIndex(player));
        lastEggPickupTime = time;
        milestones.reach("tutorial:first-egg");
        if (hasCreature()) pacingDirector.request("NEAR_LEVEL_UP");
        updateUI();
      }
    }
    for (const specialEgg of [...specialEggSystem.entities]) {
      if (
        specialEgg.state === "AVAILABLE" &&
        powerUpManager.canActivate(specialEgg.type) &&
        distance(player.position, specialEgg.container.position) <
          upgrades.pickupRadius *
            powerUpManager.getModifiers().pickupRangeMultiplier +
            24
      ) {
        if (specialEggSystem.collect(specialEgg)) {
          if (
            specialEgg.type === SpecialEggType.Magnet &&
            getActiveTutorialTarget() === "MAGNET"
          ) {
            clearTutorialTarget("MAGNET");
          }
          if (normalPowerUpEntities.get(specialEgg.type) === specialEgg) {
            normalPowerUpEntities.delete(specialEgg.type);
            pendingNormalPowerUpRespawns.add(specialEgg.type);
          }
          sessionTelemetry.record(
            time,
            "POWER_UP_COLLECTED",
            "MEDIUM",
            specialEgg.type,
          );
          const wasActive =
            powerUpManager.getActive(specialEgg.type) !== undefined;
          const activated = powerUpManager.activate(
            specialEgg.type,
            PACING_DIRECTOR_CONFIG.debug,
          );
          if (activated) {
            playerSystem.redraw();
            if (specialEgg.type === SpecialEggType.Speed)
              spawnSpeedBurst(wasActive ? 0.75 : 1);
            if (specialEgg.type === SpecialEggType.Range) {
              playerSystem.pulsePickupRangeIndicator();
            }
            if (specialEgg.type === SpecialEggType.Magnet) {
              magnetPulseElapsed = 0;
              emitMagnetPulse(true);
            }
            if (specialEgg.type === SpecialEggType.Orbit) {
              orbitFxStrength = wasActive ? 0.68 : 1;
            }
            if (PACING_DIRECTOR_CONFIG.debug) {
              const definition = powerUpManager.getDefinition(specialEgg.type);
              console.debug(
                `[${specialEgg.type.toUpperCase()} EGG] ${wasActive ? "Refreshed" : "Collected"}`,
              );
              console.debug(
                `[${specialEgg.type.toUpperCase()} EGG] Activated`,
                {
                  multiplier:
                    definition.speedMultiplier ??
                    definition.pickupRangeMultiplier,
                  duration: definition.duration,
                },
              );
            }
          }
          pickupFlash = 0.3;
          shakeCamera(0.22, 7);
          refreshPowerUpHud();
          updateUI();
        }
      }
    }
    const { openingChase } = getActiveWorld();
    const rivalsActive =
      !progression.isPortalCompleted &&
      hasCreature();
    if (
      rivalsActive &&
      !firstEnemySeen &&
      enemies.some(
        (enemy) =>
          enemy.container.visible &&
          distance(enemy.container.position, player.position) < 1200,
      )
    ) {
      firstEnemySeen = true;
      hideTutorialBush = getNearestBush();
    }
    enemySystem.updateVisibility(rivalsActive);
    const introChasePending =
      openingChase && rivalsActive && !redIntroChaseCompleted &&
      progression.stageIndex + 1 < RIVAL_STAGES.king.unlockEvolution;
    const introChaseActive =
      introChasePending &&
      !playerHidden &&
      carried >= OPENING_CHASE.minimumCarriedEggs &&
      enemySystem.canChase(enemies[0]);
    // The opening chase ends only after the red rival steals an egg, or after
    // the player successfully deposits the queue while being chased.
    if (introChaseActive) redIntroChaseHadEggs = true;
    if (
      !redIntroChaseCompleted &&
      redIntroChaseHadEggs &&
      carried === 0 &&
      !depositing
    ) {
      redIntroChaseCompleted = true;
    }
    const minimumEggsToChase = introChasePending
      ? OPENING_CHASE.minimumCarriedEggs
      : 1;
    const normalChaser =
      rivalsActive && !playerHidden && carried >= minimumEggsToChase
        ? (enemies
            .filter(enemySystem.canChase)
            .sort(
              (a, b) =>
                distance(a.container.position, player.position) -
                distance(b.container.position, player.position),
            )[0] ?? null)
        : null;
    const activeChaser = introChaseActive
      ? enemies[0]
      : normalChaser &&
          distance(normalChaser.container.position, player.position) < 1200
        ? normalChaser
        : null;
    const rivalThreat =
      activeChaser !== null &&
      carried >= GUIDANCE_CONFIG.minimumEggsAtRisk &&
      distance(activeChaser.container.position, player.position) <
        GUIDANCE_CONFIG.threatDistance;
    if (
      hideTutorialArmed &&
      !hideTutorialCompleted &&
      rivalThreat &&
      getActiveTutorialTarget() === null
    ) {
      hideTutorialArmed = false;
      hideTutorialBush = getNearestBush();
      setTutorialTarget("BUSH");
    }
    if (hasCreature() && !progression.isPortalCompleted) {
      guardSystem.update(dt, activeChaser !== null);
    }
    if (rivalsActive) {
      enemySystem.updateAI(
        dt,
        activeChaser,
        introChaseActive ? enemies[0] : null,
      );
    }
    if (
      enemies.some(
        (enemy) =>
          enemy.container.visible &&
          distance(player.position, enemy.container.position) < 760,
      )
    ) {
      lastEnemyEncounterTime = time;
    }
    enemySystem.updateDeposits(dt);
    const goldMineActive = ["ACTIVE", "EXTRACTING", "FINAL_JACKPOT"].includes(
      goldMineSystem.getSnapshot().state,
    );
    if (
      !goldMineActive &&
      !eggRespawnPending &&
      eggSystem.countActiveWorldEggs() < eggSystem.activeTarget
    ) {
      eggRespawnPending = true;
      eggRespawnTimer = eggSystem.randomRespawnDelay();
    }
    if (!goldMineActive && eggRespawnPending) {
      eggRespawnTimer = Math.max(0, eggRespawnTimer - dt);
      if (
        eggRespawnTimer <= 0 &&
        eggSystem.spawnDirectorEgg(
          getActiveBushes(),
        )
      ) {
        eggRespawnPending = false;
        if (eggSystem.countActiveWorldEggs() < eggSystem.activeTarget)
          eggRespawnPending = true;
        if (eggRespawnPending) eggRespawnTimer = eggSystem.randomRespawnDelay();
      }
    }
    if (!depositing && rivalsActive && !playerHidden) {
      const recoveredEnemyEgg = enemySystem.resolveStealing();
      if (recoveredEnemyEgg && getActiveTutorialTarget() === "ENEMY") {
        tutorialEnemy = null;
        setTutorialTarget("NEST");
      }
      if (enemyTutorialPending) {
        enemyTutorialPending = false;
        enemyTutorialShown = true;
        tutorialEnemy = enemies[0];
        setTutorialTarget("ENEMY");
      }
      updateUI();
    }
    if (
      !depositing && progression.state !== "TRANSITIONING" &&
      distance(player.position, base.position) < getActiveLevelDesign().nest.interactionRadius &&
      carried > 0
    ) {
      depositing = true;
      depositElapsed = 0;
      depositingEggs = [...eggSystem.carriedEggs];
      depositEggOrigins = depositingEggs.map((egg) => ({ x: egg.x, y: egg.y }));
      depositArrivals = depositingEggs.map(() => false);
      baseVisualDelivered = progression.delivered;
      const depositProgress = depositingEggs.reduce(
        (sum, egg) => sum + eggSystem.getEggData(egg).progressionValue,
        0,
      );
      pendingDelivery = progression.recordDelivery(depositProgress);
      if (pendingDelivery.shouldEvolve && hasCreature()) {
        pendingCreatureEvolution = pendingDelivery.unlockedIndex + 1;
        retainCreaturePoses();
        // A jump destroys the pose the nest is showing, even with the same egg count.
        previewState = undefined;
      }
      const stackSize = depositingEggs.length;
      depositFlightDuration = Math.max(
        DEPOSIT_FEEDBACK.minDuration,
        DEPOSIT_FEEDBACK.maxDuration - Math.min(stackSize, 30) * 0.008,
      );
      depositInterval = Math.max(
        DEPOSIT_FEEDBACK.minEggInterval,
        DEPOSIT_FEEDBACK.initialEggInterval -
          Math.max(0, stackSize - 3) * DEPOSIT_FEEDBACK.acceleration,
      );
      pulseNest(DEPOSIT_FEEDBACK.nestPulseScale - 1);
      shakeCamera(0.28, 5 + Math.min(stackSize, 12) * 0.35);
      redrawBasePreview();
      updateUI();
    }
    if (depositing) {
      depositElapsed += dt;
      for (let i = 0; i < depositingEggs.length; i += 1) {
        const egg = depositingEggs[i];
        const origin = depositEggOrigins[i];
        const startTime = i * depositInterval;
        const progress = Math.max(
          0,
          Math.min(1, (depositElapsed - startTime) / depositFlightDuration),
        );
        const eased = 1 - (1 - progress) ** 3;
        egg.x = origin.x + (base.x - origin.x) * eased;
        egg.y =
          origin.y +
          (base.y - origin.y) * eased -
          Math.sin(progress * Math.PI) * 18 * (1 - Math.min(1, i / 12));
        egg.scale.set(
          0.67 *
            (1 - eased * 0.35) *
            (progress < 0.15 ? 1 + progress * 0.8 : 1),
        );
        if (progress >= 1 && !depositArrivals[i]) {
          depositArrivals[i] = true;
          baseVisualDelivered += 1;
          const isFinalEgg = i === depositingEggs.length - 1;
          pulseNest(
            isFinalEgg
              ? DEPOSIT_FEEDBACK.finalPulseScale - 1
              : DEPOSIT_FEEDBACK.nestPulseScale - 1,
          );
          playDepositSound(i + 1, depositingEggs.length, isFinalEgg);
          spawnDepositImpact(depositingEggs.length, isFinalEgg);
          redrawBasePreview();
          updateUI();
        }
      }
      if (
        depositElapsed >=
        depositFlightDuration +
          Math.max(0, depositingEggs.length - 1) * depositInterval
      ) {
        const depositedCount = depositingEggs.length;
        const delivery = pendingDelivery!;
        lastDepositTime = time;
        milestones.reach("tutorial:first-delivery");
        if (progression.delivered > 0) {
          firstDepositCompleted = true;
          clearTutorialTarget("NEST");
        }
        playerCollected += depositedCount;
        const depositTotals = depositingEggs.reduce(
          (totals, egg) => {
            const data = eggSystem.getEggData(egg);
            totals.coins += data.coinValue;
            totals.progress += data.progressionValue;
            if (data.type === "COIN") totals.coinEggs += 1;
            return totals;
          },
          { coins: 0, progress: 0, coinEggs: 0 },
        );
        currency += depositTotals.coins;
        spawnCurrencyJuice(depositTotals.coins, depositTotals.coinEggs);
        upgradePoints += depositTotals.progress;
        sessionTelemetry.record(
          time,
          "DEPOSIT",
          "MACRO",
          `${depositedCount} eggs`,
        );
        carried = 0;
        baseVisualDelivered = progression.delivered;
        for (const egg of depositingEggs) eggSystem.releaseEgg(egg);
        eggSystem.takeAllCarriedEggs();
        depositingEggs = [];
        depositEggOrigins = [];
        depositArrivals = [];
        depositing = false;
        if (shouldOpenCreatureChoice(delivery.delivered, selection.player(levelManager.activeId))) {
          choiceDelay = CREATURE_MENU_DELAY;
          pendingDelivery = null;
          saveProgress();
          updateUI();
          return;
        }
        if (delivery.shouldEvolve) {
          pendingEvolutionIndex = delivery.unlockedIndex;
          evolutionDelayRemaining = DEPOSIT_FEEDBACK.evolutionDelay;
        } else {
          progression.completeEvolution(delivery.unlockedIndex);
          refreshWorldSignCounter();
          redrawPlayer();
          redrawBasePreview();
          updateUI();
        }
        pendingDelivery = null;
        updateUI();
      }
    }
    // A delivery that jumps to the last evolution, or a restored save, can already
    // hold every egg the portal asks for: it opens without one more delivery.
    if (!depositing && !evolving && pendingEvolutionIndex === null && progression.completePortal()) {
      enemySystem.clear();
      guardSystem.clear();
      // Reaching the egg count, not the portal reveal, completes the current world.
      // The transition is queued once and cannot be duplicated by input.
      milestones.reach(`portal:${getActiveLevelDesign().worldId}`);
      campaignManager.completeCurrentWorld();
      progression.beginTransition();
      pendingPortalTransition = true;
      evolutionDelayRemaining = DEPOSIT_FEEDBACK.evolutionDelay;
    }
    if (!depositing && pendingPortalTransition) {
      evolutionDelayRemaining -= dt;
      const nextWorld = campaignManager.getNextWorldId();
      const waitingForNextWorld = nextWorld !== null &&
        !assetRegistry.isLoaded(WORLD_LEVELS[nextWorld].data.manifest);
      if (waitingForNextWorld) preloadNextWorld();
      if (evolutionDelayRemaining <= 0 && !waitingForNextWorld) {
        pendingPortalTransition = false;
        startEvolutionFeedback(progression.stages.length);
      }
    }
    if (!depositing && !pendingPortalTransition && pendingEvolutionIndex !== null) {
      evolutionDelayRemaining -= dt;
      if (evolutionDelayRemaining <= 0) {
        const nextEvolutionIndex = pendingEvolutionIndex;
        pendingEvolutionIndex = null;
        startEvolutionFeedback(nextEvolutionIndex);
      }
    }
    if (!depositing && !playerHidden) {
      stackVisualController.update(
        dt,
        carried,
        orbitLayoutActive ? "ORBIT" : "TRAIL",
      );
      for (let i = 0; i < eggSystem.carriedEggs.length; i += 1) {
        const egg = eggSystem.carriedEggs[i];
        if (
          eggSystem.eggsInHideAnimation.has(egg) ||
          pickupAnimatingEggs.has(egg)
        )
          continue;
        if (eggSystem.shouldHoldBushEgg(egg, i)) {
          const compactTarget = eggSystem.getBushCompactTarget(egg, time);
          if (compactTarget) {
            const compactFollow = Math.min(1, dt * 13);
            egg.x += (compactTarget.x - egg.x) * compactFollow;
            egg.y += (compactTarget.y - egg.y) * compactFollow;
            continue;
          }
        }
        const leader = i === 0 ? player : eggSystem.carriedEggs[i - 1];
        const dx = leader.x - egg.x;
        const dy = leader.y - egg.y;
        const d = Math.hypot(dx, dy);
        const trailTarget =
          d > 0.001
            ? {
                x: leader.x -
                  (dx / d) * (i === 0 ? getCarriedEggGap() : getCarriedEggStackGap()),
                y: leader.y -
                  (dy / d) * (i === 0 ? getCarriedEggGap() : getCarriedEggStackGap()),
              }
            : { x: egg.x, y: egg.y };

        let target = trailTarget;
        if (!orbitLayoutActive && d > 0.001) {
          const sway = stackVisualController.trailSway(i, time);
          target = {
            x: trailTarget.x - (dy / d) * sway,
            y: trailTarget.y + (dx / d) * sway,
          };
        }
        if (orbitLayoutActive) {
          const orbitTarget = getOrbitSlotPosition(
            i,
            eggSystem.carriedEggs.length,
            time,
          );
          if (!orbitActive) {
            const orbitBlend = Math.min(
              1,
              orbitTransitionRemaining /
                SPECIAL_EGG_CONFIG.orbit.transitionDuration,
            );
            target = {
              x: trailTarget.x + (orbitTarget.x - trailTarget.x) * orbitBlend,
              y: trailTarget.y + (orbitTarget.y - trailTarget.y) * orbitBlend,
            };
          } else {
            target = orbitTarget;
          }
        }

        const follow = Math.min(1, dt * orbitFollowRate);
        egg.x += (target.x - egg.x) * follow;
        egg.y += (target.y - egg.y) * follow;
      }
      stackVisualController.applyEggVisuals(
        eggSystem.carriedEggs,
        getCarriedEggScale(),
        time,
        (egg) => pickupAnimatingEggs.has(egg) || stackReactions.has(egg),
      );
      if (orbitLayoutActive) {
        // Use the character's visual ground/depth line. Keep
        // upper orbiting eggs behind the whole player container and lower
        // eggs in front of it, so the sprite really occludes the rear eggs.
        const depthLineY = getOrbitCenterWorldPosition().y;
        const behindPlayer = eggSystem.carriedEggs.filter(
          (egg) => egg.parent === world && egg.y < depthLineY,
        );
        const inFrontOfPlayer = eggSystem.carriedEggs.filter(
          (egg) => egg.parent === world && egg.y >= depthLineY,
        );
        for (const egg of behindPlayer) {
          world.setChildIndex(egg, world.getChildIndex(player));
        }
        for (const egg of inFrontOfPlayer) {
          world.setChildIndex(
            egg,
            Math.min(
              world.children.length - 1,
              world.getChildIndex(player) + 1,
            ),
          );
        }
      }
    } else {
      stackVisualController.update(dt, carried, depositing ? "TRAIL" : "BUSH");
    }
    cameraShakeTime = Math.max(0, cameraShakeTime - dt);
    cameraPunchTime = Math.max(0, cameraPunchTime - dt);
    const shake =
      cameraShakeTime > 0
        ? cameraShakeStrength * (cameraShakeTime / cameraShakeDuration)
        : 0;
    const punch =
      cameraPunchTime > 0
        ? cameraPunchStrength * (cameraPunchTime / cameraPunchDuration)
        : 0;
    const shakeX = shake ? (Math.random() * 2 - 1) * shake : 0;
    const shakeY = shake ? (Math.random() * 2 - 1) * shake : 0;
    const cameraTarget = getCameraTarget(shakeX, shakeY);
    camera.scale.set(CAMERA_ZOOM * (1 + punch));
    camera.x += (cameraTarget.x - camera.x) * Math.min(1, dt * 7);
    camera.y += (cameraTarget.y - camera.y) * Math.min(1, dt * 7);
    const cameraReady =
      player.parent === world &&
      player.visible &&
      Math.abs(camera.x - cameraTarget.x) < 0.5 &&
      Math.abs(camera.y - cameraTarget.y) < 0.5;
    // Near the map edge the camera stops and the player is off centre, so only
    // the camera decides when the cover goes away.
    if (!bootCover.destroyed && cameraReady) {
      bootReadyFrames += 1;
      if (bootReadyFrames >= 1) hideBootCover();
    }
    updateEvolutionFeedback(dt);
    updatePostEvolutionOpportunity(dt);
    if (hasCreature()) pacingDirector.update(dt);
    tryRespawnGoldMine();
    const telemetryDirectorState = pacingDirector.getDebugState().state;
    if (telemetryDirectorState) {
      const visibleEggs = eggSystem
        .getActiveWorldEggs()
        .filter((egg) => isVisibleOpportunityPosition(egg.position)).length;
      const nearbyEggs = eggSystem
        .getActiveWorldEggs()
        .filter((egg) => distance(player.position, egg.position) < 1150).length;
      const mineState = goldMineSystem.getSnapshot().state;
      const activeMajorEvent =
        fugitiveSystem.active ||
        ["ACTIVE", "EXTRACTING", "FINAL_JACKPOT"].includes(mineState) ||
        evolving;
      sessionTelemetry.update(time, {
        activity: telemetryDirectorState.playerIntent,
        intent: telemetryDirectorState.playerIntent,
        intensity: Math.min(
          1,
          (carried > 0 ? 0.3 : 0) +
            telemetryDirectorState.nearbyEnemyCount * 0.15 +
            telemetryDirectorState.activePowerUps.length * 0.2 +
            (fugitiveSystem.active ? 0.9 : 0) +
            (["ACTIVE", "EXTRACTING", "FINAL_JACKPOT"].includes(mineState)
              ? 1
              : 0) +
            (depositing ? 0.6 : 0) +
            (evolving ? 1 : 0),
        ),
        visibleEggs,
        nearbyEggs,
        visibleOpportunities:
          specialEggSystem.entities.filter((entity) =>
            isVisibleOpportunityPosition(entity.container.position),
          ).length + (postEvolutionOpportunity ? 1 : 0),
        activeMajorEvent,
        returning: telemetryDirectorState.playerIntent === "RETURNING_HOME",
        depositing,
      });
    }
    if (PACING_DIRECTOR_CONFIG.debug) {
      const debug = pacingDirector.getDebugState();
      const state = debug.state;
      const carriedValue = eggSystem.carriedEggs.reduce(
        (summary, egg) => {
          const data = eggSystem.getEggData(egg);
          return {
            coinEggs: summary.coinEggs + (data.type === "COIN" ? 1 : 0),
            coinValue: summary.coinValue + data.coinValue,
          };
        },
        { coinEggs: 0, coinValue: 0 },
      );
      const stackDebug = stackVisualController.getSnapshot(
        carriedValue.coinEggs,
        carriedValue.coinValue,
      );
      pacingDebugText.text = state
        ? (() => {
            const mine = goldMineSystem.getSnapshot();
            return `PACING DIRECTOR\nPhase: ${sessionPhase}\nSession Time: ${time.toFixed(1)}s\nFirst Cluster: ${firstClusterDelivered ? "DONE" : "PENDING"}\nFirst Power-Up: ${firstPowerUpDelivered ? "DONE" : "PENDING"}\nPower-Ups Delivered: ${powerUpsDelivered}\nPower-Up Dry: ${(time - lastPowerUpDeliveredTime).toFixed(1)}s\nRegion: ${state.currentRegion}\nIntent: ${state.playerIntent}\nActivity: ${state.activityScore.toFixed(2)}\nCarried: ${state.carriedEggs}\nRemaining: ${state.remainingToLevel}\nOpportunity: ${debug.activeOpportunity?.type ?? "none"}\nTarget: ${debug.activeOpportunity?.targetRegion ?? "-"}\nZone: ${selectedOpportunityZoneId ?? "-"}\nNo opportunity: ${debug.noOpportunityElapsed.toFixed(1)}s\nChannel: ${debug.currentChannel}\nBusyness: ${debug.busyness}\nSurprise readiness: ${debug.surpriseReadiness.toFixed(2)}\nTime since surprise: ${debug.timeSinceSurprise.toFixed(1)}s\nRecovery: ${debug.recoveryActive ? `${debug.recoveryRemaining.toFixed(1)}s` : "inactive"}\nRecent rewards: ${debug.recentRewards.map((reward) => `${reward.type}/${reward.category}`).join(", ") || "-"}\nCandidate weights: ${debug.candidateScores.map((candidate) => `${candidate.candidate}:${candidate.finalWeight}`).join(", ") || "-"}\nGuaranteed/Surprise: ${debug.guaranteedCount}/${debug.surpriseCount}\nHigh intensity: ${debug.highIntensityEvents}\nLongest dry: ${debug.longestDryPeriod.toFixed(1)}s\nWorld Eggs: ${eggSystem.getActiveWorldEggs().length}\nVisible Eggs: ${eggSystem.getActiveWorldEggs().filter((egg) => isVisibleOpportunityPosition(egg.position)).length}\nNearby Eggs: ${eggSystem.getActiveWorldEggs().filter((egg) => distance(player.position, egg.position) < 1150).length}\nPopulation Spawn: ${lastPopulationSpawnTime.toFixed(1)}s\nOffscreen margin: ${PACING_DIRECTOR_CONFIG.offscreenSpawnMargin}\nPowerUps: ${state.activePowerUps.join(", ") || "inactive"}\nGOLD MINE: ${mine.state}\nUnlocked: ${goldMineUnlockRequested}\nFirst Eligible: ${Number.isFinite(goldMineFirstEligibleAt) ? goldMineFirstEligibleAt.toFixed(1) : "-"}\nIntroduced: ${goldMineIntroduced}\nWave: ${Math.min(mine.waveIndex + 1, mine.waveCount)}/${mine.waveCount}\nNext payout: ${mine.nextPayoutIn.toFixed(1)}s\nProduced: ${mine.normalEggsProduced} normal / ${mine.coinEggsProduced} coin\nInterest: ${mine.interestStrength.toFixed(2)}\nCooldown: ${mine.cooldownRemaining.toFixed(1)}s\nRespawn Eligible: ${mine.readyToRespawn}\nDirector Eligible: ${pacingDirector.canStartHighIntensity()}\nPosition: ${mine.position.x.toFixed(0)},${mine.position.y.toFixed(0)}\n\nSTACK VISUAL\nStack Size: ${stackDebug.stackSize}\nTier: ${stackDebug.tier.id}\nNext Milestone: ${stackDebug.nextMilestone ?? "-"}\nPickup Momentum: ${stackDebug.pickupMomentum.toFixed(2)}\nRecent Pickup Rate: ${stackDebug.recentPickupRate.toFixed(2)}\nRipple Active: ${stackDebug.rippleActive}\nParticle Intensity: ${stackDebug.particleIntensity.toFixed(2)}\nCurrent Layout: ${stackDebug.layout}\nCoin Eggs Carried: ${stackDebug.coinEggsCarried}\nPotential Coin Value: ${stackDebug.potentialCoinValue}`;
          })()
        : "PACING DIRECTOR\nwaiting";
      pacingDebugText.text += `\n\nBUSH STACK\nState: ${eggSystem.getBushLayoutState()}\nCarried Eggs: ${eggSystem.carriedEggs.length}\nCompact Eggs: ${eggSystem.carriedEggs.filter((egg, index) => eggSystem.shouldHoldBushEgg(egg, index)).length}\nReleased Eggs: ${eggSystem.getBushReleasedCount()}\nRelease Origin: ${JSON.stringify(eggSystem.getBushReleaseOrigin())}\nDistance Since Exit: ${eggSystem.getBushReleaseDistance().toFixed(1)}\nAnchor: ${JSON.stringify(eggSystem.getBushAnchor())}`;
    }
    previousPlayerPosition = { x: player.x, y: player.y };
    if (nestPreviewJuiceActive) {
      nestPreviewJuiceElapsed += dt;
      const previewProgress = Math.min(1, nestPreviewJuiceElapsed / 0.7);
      const previewEased = 1 - (1 - previewProgress) ** 3;
      const overshoot = Math.sin(previewProgress * Math.PI) * 0.14;
      basePreview.scale.set(0.08 + previewEased * 0.92 + overshoot);
      if (previewProgress >= 1) {
        basePreview.scale.set(1);
        nestPreviewJuiceActive = false;
      }
    }
    for (let i = currencyBursts.length - 1; i >= 0; i -= 1) {
      const burst = currencyBursts[i];
      burst.elapsed += dt;
      if (burst.elapsed < 0) continue;
      const progress = Math.min(1, burst.elapsed / 0.7);
      const eased = 1 - (1 - progress) ** 3;
      const target = currencyBadge.toGlobal({ x: 0, y: 0 });
      burst.sprite.position.set(
        burst.start.x + (target.x - burst.start.x) * eased,
        burst.start.y + (target.y - burst.start.y) * eased,
      );
      burst.sprite.scale.set(1 + Math.sin(progress * Math.PI) * 0.5);
      burst.sprite.alpha = 1 - progress * 0.25;
      if (progress >= 1) {
        burst.sprite.destroy();
        currencyBursts.splice(i, 1);
      }
    }
    if (
      getActiveTutorialTarget() === "EGG" &&
      (!tutorialEgg || !tutorialEgg.visible || tutorialEgg.parent !== eggLayer)
    ) {
      tutorialEgg = findNearestTutorialEgg();
    }
    const baseScreen = base.toGlobal({ x: 0, y: 0 });
    const playerScreen = player.toGlobal({ x: 0, y: -105 });
    const guideAvailable = !depositing && !evolving;
    const carriedProgress = guideAvailable && carried > 0 ? getCarriedProgressValue() : 0;
    const nestUrgent = carriedProgress > 0 && shouldGuideNest(
      getWorldEvolutionConfig(getActiveLevelDesign().worldId),
      progression.delivered,
      carriedProgress,
    );
    const tutorialPosition = !nestUrgent && (guideAvailable || getActiveTutorialTarget() !== "NEST")
      ? getTutorialTargetPosition(rivalThreat)
      : null;
    const isIdle =
      time - Math.max(lastEggPickupTime, lastDepositTime, lastPurchaseTime, lastEvolutionTime) >=
      GUIDANCE_CONFIG.idleDelay;
    const { guideTargets } = getActiveWorldGuidance();
    const guideTarget =
      !nestUrgent && !tutorialPosition && isIdle && guideAvailable &&
      guideTargets.some((type) => type !== "NEST")
        ? chooseGuideTarget(getGuideCandidates(rivalThreat), guideTargets)
        : null;
    if (!guideTarget) guideEgg = null;
    const indicatorType = nestUrgent
      ? "NEST"
      : tutorialPosition ? getActiveTutorialTarget() : (guideTarget?.type ?? null);
    const indicatorPosition = nestUrgent
      ? base.position
      : tutorialPosition ?? guideTarget?.position ?? null;
    const nestIndicatorActive = indicatorType === "NEST";
    if (nestIndicatorActive && !nestGuidanceWasActive) {
      nestGuidanceActivationCount += 1;
    }
    nestGuidanceWasActive = nestIndicatorActive;
    const useLegacyNestIndicator =
      nestIndicatorActive &&
      (getActiveWorld().legacyNestIndicator ||
        nestGuidanceActivationCount >= 2);
    const targetScreen = indicatorPosition
      ? world.toGlobal(indicatorPosition)
      : baseScreen;
    // The upgrade target indicator must never render over the upgrade screen.
    const hasIndicator = !upgradeMenuOpen && indicatorType !== null;
    directionalArrowTrail.update(
      {
        visible: hasIndicator && !useLegacyNestIndicator,
        target: indicatorPosition,
        type: indicatorType,
      },
      player.position.x,
      player.position.y,
      dt,
    );
    baseIndicator.visible = hasIndicator;
    baseArrow.visible = useLegacyNestIndicator;
    baseIndicatorText.visible = nestIndicatorActive;
    tutorialIndicatorLabel.visible = indicatorType !== null && !nestIndicatorActive;
    if (indicatorType) tutorialIndicatorLabel.text = INDICATOR_LABELS[indicatorType];
    if (hasIndicator) {
      const centerX = window.innerWidth / 2;
      const centerY = window.innerHeight / 2;
      const dx = targetScreen.x - centerX;
      const dy = targetScreen.y - centerY;
      const targetOnScreen =
        targetScreen.x > 0 &&
        targetScreen.x < window.innerWidth &&
        targetScreen.y > 0 &&
        targetScreen.y < window.innerHeight;
      if (!targetOnScreen) {
        const edgeX = Math.max(1, centerX - 48);
        const edgeY = Math.max(1, centerY - 48);
        const edgeScale = Math.min(
          edgeX / Math.max(1, Math.abs(dx)),
          edgeY / Math.max(1, Math.abs(dy)),
        );
        baseIndicator.position.set(
          centerX + dx * edgeScale,
          centerY + dy * edgeScale,
        );
      } else {
        const playerToBaseX = targetScreen.x - playerScreen.x;
        const playerToBaseY = targetScreen.y - playerScreen.y;
        const distanceToBase = Math.hypot(playerToBaseX, playerToBaseY);
        const directionX =
          distanceToBase > 1 ? playerToBaseX / distanceToBase : 0;
        const directionY =
          distanceToBase > 1 ? playerToBaseY / distanceToBase : -1;
        const indicatorDistance = Math.min(
          120,
          Math.max(76, distanceToBase * 0.35),
        );
        baseIndicator.position.set(
          Math.max(
            44,
            Math.min(
              window.innerWidth - 44,
              playerScreen.x + directionX * indicatorDistance,
            ),
          ),
          Math.max(
            44,
            Math.min(
              window.innerHeight - 44,
              playerScreen.y + directionY * indicatorDistance,
            ),
          ),
        );
      }
      layoutIndicator(targetScreen);
    }
    if (carriedProgress > 0) world.toGlobal(player.position, progressPlayerScreen);
    let orbitHeight = 0;
    if (orbitLayoutActive && carriedProgress > 0) {
      world.toGlobal(orbitCenter, progressOrbitScreen);
      orbitHeight = Math.max(0, progressPlayerScreen.y - progressOrbitScreen.y) +
        getOuterOrbitRadius(eggSystem.carriedEggs.length) *
        SPECIAL_EGG_CONFIG.orbit.ellipseY * camera.scale.y;
    }
    levelProgressIndicator.update(
      progression.delivered, carriedProgress, dt,
      progressPlayerScreen.x, progressPlayerScreen.y,
      playerSystem.playerEvolution.height * camera.scale.y / 2, orbitHeight,
      window.innerWidth, window.innerHeight,
    );
  });
  // Runs after the game loop above, once every actor is in its final place.
  app.ticker.add(updateActorShadows);
}

void bootstrap().catch((error: unknown) => {
  console.error("Monster.IO failed to start", error);
  const game = document.querySelector("#game");
  if (game) {
    game.setAttribute("data-boot-error", "true");
  }
});
