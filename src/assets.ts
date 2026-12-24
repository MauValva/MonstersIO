import { getRivalArtStages } from "./config/rival-stages";
import { ANIMATED_RIVAL_WORLDS, RIVAL_STAGE_EVOLUTIONS, type Creature } from "./config/world-creatures";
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
  // Static idle bee shown until the animated bee is ready.
  playerFallback: './assets/creatures/abelha/evo1-idle.webp',
  upgradeBase: './assets/Optimized/UpgradeBase.webp',
  eggs: './assets/Optimized/spr_Eggs.webp',
} as const;

export const PLAYER_BEE_DIRECTORY = './assets/creatures/abelha';
export const PLAYER_BEE_EVOLUTIONS = 10;
export const PLAYER_BEE_ASSETS = Array.from({ length: PLAYER_BEE_EVOLUTIONS }, (_, index) => {
  const stem = `${PLAYER_BEE_DIRECTORY}/evo${index + 1}`;
  return [`${stem}.anim.json`, `${stem}.json`, `${stem}.webp`];
}).flat();

export function getRivalArtDirectory(creature: Creature) {
  return `./assets/creatures/${creature}`;
}

export const RIVAL_ART_ASSETS = [...new Set(ANIMATED_RIVAL_WORLDS.flatMap((world) =>
  getRivalCast(world).flatMap((creature, index) =>
    getRivalArtStages(index).flatMap((stage) => {
      const stem = `${getRivalArtDirectory(creature)}/evo${RIVAL_STAGE_EVOLUTIONS[stage]}`;
      return [`${stem}.anim.json`, `${stem}.json`, `${stem}.webp`];
    }),
  ),
))].filter((path) => !PLAYER_BEE_ASSETS.includes(path));

export const GUARD_CRAB_DIRECTORY = "./assets/creatures/caranguejo";
export const GUARD_CRAB_ASSETS = [".webp", ".json", ".anim.json"].map(
  (extension) => `${GUARD_CRAB_DIRECTORY}/evo1${extension}`,
);

export const WATER_WORLD_EVOLUTION_ASSETS = [
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_01.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_02.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_03.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_04.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_05.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_06.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_07.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_08.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_09.webp',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_10.webp',
] as const;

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
  'detalhe-1',
  'detalhe-2',
  'detalhe-3',
] as const;

export const GRASS_WORLD_SCENERY_ASSETS = sceneryAssets('GrassWorld/v3', [
  ...SCENERY_NAMES,
  'enfeite-cogumelos',
  'enfeite-cogumelos-sombra',
  'enfeite-pedra',
  'enfeite-pedra-sombra',
  'enfeite-poca',
  'enfeite-poca-sombra',
  'enfeite-toco',
  'enfeite-toco-sombra',
  'enfeite-tronco',
  'enfeite-tronco-sombra',
]);

export const WATER_WORLD_SCENERY_ASSETS = /* @__PURE__ */ sceneryAssets('WaterWorld/v3', [
  ...SCENERY_NAMES,
  'enfeite-ancora',
  'enfeite-ancora-sombra',
  'enfeite-bau',
  'enfeite-bau-sombra',
  'enfeite-coral',
  'enfeite-coral-sombra',
  'enfeite-cracas',
  'enfeite-cracas-sombra',
  'enfeite-estrela',
  'enfeite-estrela-sombra',
  'ninho',
  'ninho-sombra',
  'portal',
  'portal-sombra',
]);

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
  'pedra-grande',
  'pedra-grande-sombra',
  'pedra-media',
  'pedra-media-sombra',
  'placa-base',
  'placa-cadeado',
  'placa-sombra',
] as const;

export const GRASS_WORLD_OBJECT_ASSETS = sceneryAssets('GrassWorld/v3/objetos', WORLD_OBJECT_NAMES);
export const WATER_WORLD_OBJECT_ASSETS = /* @__PURE__ */ sceneryAssets('WaterWorld/v3/objetos', WORLD_OBJECT_NAMES);
