import { getRivalArtStages } from "./config/rival-stages";
import { ANIMATED_PLAYER_WORLDS, ANIMATED_RIVAL_WORLDS, RIVAL_STAGE_EVOLUTIONS, WORLD_CREATURES, type Creature } from "./config/world-creatures";
import { getRivalCast } from "./systems/creatures/rival-cast";

// Shared by the loader and production build: originals stay in public/assets.
export const ORIGINAL_ASSETS = {
  upgradeUi: './assets/Arts/UI/UI_Upgrades.webp',
  upgradeBase: './assets/Arts/Environment/UpgradeBase.png',
  eggs: './assets/Arts/Eggs/spr_Eggs.png',
  features: './assets/Arts/Eggs/Features.webp',
  hud: './assets/Arts/UI/UI_HUD.webp',
  evolutionUi: './assets/Arts/UI/UI_Evolution.webp',
} as const;

// Revert any derivative independently by deleting its override below.
export const GAME_ASSETS = {
  ...ORIGINAL_ASSETS,
  playerFallback: getPlayerFallbackPath(WORLD_CREATURES["grass-world"][0]),
  upgradeBase: './assets/Optimized/UpgradeBase.webp',
  eggs: './assets/Optimized/spr_Eggs.webp',
} as const;

export const PLAYER_CREATURE_EVOLUTIONS = 10;
export const CREATURE_ANIMATION_EXTENSION = ".anim.bin";

export function getCreatureAnimationPath(stem: string) {
  return stem + CREATURE_ANIMATION_EXTENSION;
}

export function getPlayerFallbackPath(creature: Creature) {
  return `${getRivalArtDirectory(creature)}/evo1-idle.webp`;
}

export const SLIME_DIRECTORY = "./assets/creatures/slime";
export const PLAYER_CREATURE_ASSETS = [
  ...[".webp", ".json", CREATURE_ANIMATION_EXTENSION].map((extension) => `${SLIME_DIRECTORY}/evo1${extension}`),
  ...ANIMATED_PLAYER_WORLDS.flatMap((world) => {
    const directory = getRivalArtDirectory(WORLD_CREATURES[world][0]);
    return Array.from({ length: PLAYER_CREATURE_EVOLUTIONS }, (_, index) => {
      const stem = `${directory}/evo${index + 1}`;
      return [getCreatureAnimationPath(stem), `${stem}.json`, `${stem}.webp`];
    }).flat();
  }),
];

export function getRivalArtDirectory(creature: Creature) {
  return `./assets/creatures/${creature}`;
}

const rivalFallbacks = (world: "desert-world" | "ice-world" | "lava-world") => getRivalCast(world).map((creature, index) =>
  index === 0
    ? `${getRivalArtDirectory(creature)}/evo${RIVAL_STAGE_EVOLUTIONS.hatchling}-idle.webp`
    : getPlayerFallbackPath(creature));

export const DESERT_WORLD_RIVAL_FALLBACKS = rivalFallbacks("desert-world");
export const ICE_WORLD_RIVAL_FALLBACKS = rivalFallbacks("ice-world");
export const LAVA_WORLD_RIVAL_FALLBACKS = rivalFallbacks("lava-world");

const animatedRivalAssets = ANIMATED_RIVAL_WORLDS.flatMap((world) =>
  getRivalCast(world).flatMap((creature, index) =>
    getRivalArtStages(index).flatMap((stage) => {
      const stem = `${getRivalArtDirectory(creature)}/evo${RIVAL_STAGE_EVOLUTIONS[stage]}`;
      return [getCreatureAnimationPath(stem), `${stem}.json`, `${stem}.webp`];
    }),
  ),
);
export const RIVAL_ART_ASSETS = [...new Set([...animatedRivalAssets, ...DESERT_WORLD_RIVAL_FALLBACKS, ...ICE_WORLD_RIVAL_FALLBACKS, ...LAVA_WORLD_RIVAL_FALLBACKS])]
  .filter((path) => !PLAYER_CREATURE_ASSETS.includes(path));

export const GUARD_CRAB_DIRECTORY = "./assets/creatures/caranguejo";
export const GUARD_CRAB_ASSETS = [".webp", ".json", CREATURE_ANIMATION_EXTENSION].map(
  (extension) => `${GUARD_CRAB_DIRECTORY}/evo1${extension}`,
);

export const WATER_WORLD_RIVAL_ASSETS = {
  octopus: './assets/Arts/Environment/WaterWorld/Enemy_Octopus.webp',
  shark: './assets/Arts/Environment/WaterWorld/Enemy_Shark.webp',
  cloud: './assets/Arts/Environment/WaterWorld/WaterCloud.webp',
} as const;

export const GRASS_WORLD_PLAYER_NEST_ASSET =
  './assets/Arts/Environment/GrassWorld/v3/ninho.webp';
export const GRASS_WORLD_PORTAL_ASSET =
  './assets/Arts/Environment/GrassWorld/v3/portal.webp';

export const GRASS_WORLD_SCENE_ASSETS = {
  cloud: './assets/Arts/Environment/GrassWorld/GrassCloud.webp',
  enemyBat: './assets/Arts/Environment/GrassWorld/Enemy_Bat.webp',
  enemyRed: './assets/Arts/Environment/GrassWorld/Enemy_Red.webp',
} as const;

const sceneryAssets = <Name extends string>(folder: string, names: readonly Name[]) =>
  Object.fromEntries(
    names.map((name) => [name, `./assets/Arts/Environment/${folder}/${name}.webp`]),
  ) as Record<Name, string>;

// Common layers rendered by scripts/render-world-art.mjs.
const SCENERY_NAMES = [
  'chao',
  'fora',
  'borda-1',
  'borda-2',
  'canto',
  'esconderijo-base',
  'esconderijo-copa',
  'esconderijo-sombra',
] as const;

export const GRASS_WORLD_SCENERY_ASSETS = sceneryAssets('GrassWorld/v3', SCENERY_NAMES);

const FULL_SCENERY_NAMES = [
  ...SCENERY_NAMES,
  'ninho',
  'ninho-sombra',
  'portal',
  'portal-sombra',
] as const;

export const WATER_WORLD_SCENERY_ASSETS = /* @__PURE__ */ sceneryAssets('WaterWorld/v3', FULL_SCENERY_NAMES);
export const DESERT_WORLD_SCENERY_ASSETS = /* @__PURE__ */ sceneryAssets('DesertWorld/v3', FULL_SCENERY_NAMES);
export const ICE_WORLD_SCENERY_ASSETS = /* @__PURE__ */ sceneryAssets('IceWorld/v3', FULL_SCENERY_NAMES);
export const LAVA_WORLD_SCENERY_ASSETS = /* @__PURE__ */ sceneryAssets('LavaWorld/v3', FULL_SCENERY_NAMES);

const WORLD_OBJECT_NAMES = [
  'base-melhorias',
  'base-melhorias-sombra',
  'mina-aviso',
  'mina-aviso-sombra',
  'mina-base',
  'mina-ouro',
  'mina-sombra',
  'ninho-inimigo-1',
  'ninho-inimigo-1-sombra',
  'ninho-inimigo-2',
  'ninho-inimigo-2-sombra',
  'placa-base',
  'placa-cadeado',
  'placa-sombra',
] as const;

export const GRASS_WORLD_OBJECT_ASSETS = sceneryAssets('GrassWorld/v3/objetos', WORLD_OBJECT_NAMES);
export const WATER_WORLD_OBJECT_ASSETS = /* @__PURE__ */ sceneryAssets('WaterWorld/v3/objetos', WORLD_OBJECT_NAMES);
export const DESERT_WORLD_OBJECT_ASSETS = /* @__PURE__ */ sceneryAssets('DesertWorld/v3/objetos', WORLD_OBJECT_NAMES);
export const ICE_WORLD_OBJECT_ASSETS = /* @__PURE__ */ sceneryAssets('IceWorld/v3/objetos', WORLD_OBJECT_NAMES);
export const LAVA_WORLD_OBJECT_ASSETS = /* @__PURE__ */ sceneryAssets('LavaWorld/v3/objetos', WORLD_OBJECT_NAMES.filter((name) => !name.startsWith('placa-')));

const menuDirectory = "./assets/ui/creature-menu";
export const CREATURE_MENU_SHELLS = ["normal", "destaque", "apertado"].map(
  (state) => `${menuDirectory}/b-${state}.svg`,
);
export const CREATURE_MENU_POSES = Object.fromEntries(
  Object.values(WORLD_CREATURES).flat().map((creature) => [creature, `${menuDirectory}/${creature}.webp`]),
) as Record<Creature, string>;
