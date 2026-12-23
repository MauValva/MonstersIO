// Shared by the loader and production build: originals stay in public/assets.
export const ORIGINAL_ASSETS = {
  waterWorldGround: './assets/Arts/Environment/Tile_Ground_WatrerWorld.png',
  waterWorldPlayerNest: './assets/Arts/Environment/WaterWorld/PlayerNest.png',
  worldAtlas: './assets/Arts/Environment/EggMineWaterWorld.png',
  player: './assets/Arts/Player/Player_EvoMonster.png',
  upgradeUi: './assets/Arts/UI/UI_Upgrades.png',
  upgradeBase: './assets/Arts/Environment/UpgradeBase.png',
  eggs: './assets/Arts/Eggs/spr_Eggs.png',
  features: './assets/Arts/Eggs/Features.png',
  hud: './assets/Arts/UI/UI_HUD.png',
  evolutionUi: './assets/Arts/UI/UI_Evolution.png',
} as const;

// Revert any derivative independently by deleting its override below.
export const GAME_ASSETS = {
  ...ORIGINAL_ASSETS,
  upgradeBase: './assets/Optimized/UpgradeBase.png',
  eggs: './assets/Optimized/spr_Eggs.png',
} as const;

export const WATER_WORLD_EVOLUTION_ASSETS = [
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_01.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_02.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_03.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_04.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_05.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_06.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_07.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_08.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_09.png',
  './assets/Arts/Player/WaterWorld/WaterWorld_Evolution_10.png',
] as const;

export const WATER_WORLD_RIVAL_ASSETS = {
  octopus: './assets/Arts/Environment/WaterWorld/Enemy_Octopus.png',
  shark: './assets/Arts/Environment/WaterWorld/Enemy_Shark.png',
  nest01: './assets/Arts/Environment/WaterWorld/EnemyNest_01.png',
  nest02: './assets/Arts/Environment/WaterWorld/EnemyNest_02.png',
  cloud: './assets/Arts/Environment/WaterWorld/WaterCloud.png',
} as const;

export const WATER_WORLD_HIDEOUT_ASSET =
  './assets/Arts/Environment/WaterWorld/WaterRockBush.png';
export const LAVA_WORLD_PLAQUE_ASSET =
  './assets/Arts/Environment/WaterWorld/LavaWorld_Plaque.png';
export const LAVA_WORLD_PORTAL_ASSET =
  './assets/Arts/Environment/WaterWorld/LavaPortal.png';

export const GRASS_WORLD_PLAYER_NEST_ASSET =
  './assets/Arts/Environment/GrassWorld/v3/ninho.webp';
export const GRASS_WORLD_PORTAL_ASSET =
  './assets/Arts/Environment/GrassWorld/v3/portal.webp';

export const GRASS_WORLD_SCENE_ASSETS = {
  cloud: './assets/Arts/Environment/GrassWorld/GrassCloud.png',
  enemyBat: './assets/Arts/Environment/GrassWorld/Enemy_Bat.png',
  enemyRed: './assets/Arts/Environment/GrassWorld/Enemy_Red.png',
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
