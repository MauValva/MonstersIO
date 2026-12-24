import { Container } from "pixi.js";
import type { SceneContext } from "../game/scene-context";
import type { WorldLevelDesignConfig } from "./world-level-design";
import type { SceneRuntime } from "./scene-runtime";
import type { SceneAssetManifest } from "../assets/scene-asset-types";
import type { WorldObjectArt } from "../world/world-objects";
import type { FixedShadowStyle } from "../world/world-scenery";
import type { SceneTutorialConfig } from "../config/scene-tutorial-config";

export const REGISTERED_WORLD_IDS = ["grass-world", "water-world", "desert-world", "ice-world"] as const;
export type LevelId = (typeof REGISTERED_WORLD_IDS)[number];

type SpriteSize = { width: number; height: number };

export type WorldData = {
  manifest: SceneAssetManifest;
  playerFallback: string;
  rivalVisuals: {
    enemyFrames: readonly string[];
    enemyNestFrames: readonly string[];
    preserveAspectRatio: boolean;
    nestSize: number;
    hideCloud: boolean;
    cloudTextures?: readonly (string | null)[];
  };
  nest: {
    texture: string;
    size?: SpriteSize;
    previewGroundY(stageIndex: number, stageScale: number, previewY: number): number;
  };
  /** Sizes in world units. Without `nestPreviewWidth`, the nest never previews the portal. */
  portal: { texture: string; size?: SpriteSize; nestPreviewWidth?: number };
  actorShadow?: FixedShadowStyle;
  tutorial: SceneTutorialConfig;
  sign: { evolutionCount: number; refreshOnEntry: boolean; alwaysLocked: boolean };
  openingChase: boolean;
  rivalsUnlockStageIndex: number;
  upgradeTutorial: boolean;
  eggVisualScale?(stageIndex: number): number;
  lateEggSpawn?: {
    fromStageIndex: number;
    extraEggs: number;
    extraPerZone: number;
    unchangedZone: string;
  };
  firstFugitiveFromRegions: boolean;
  fugitiveBatchStageIndex?: number;
  showMineMarkers: boolean;
  unlockMineOnEvolution: boolean;
  legacyNestIndicator: boolean;
};

export type Level = {
  id: LevelId;
  root: Container;
  design: WorldLevelDesignConfig;
  assetManifest: SceneAssetManifest;
  /** Dependency boundary for the scene; gameplay systems remain in main for now. */
  context?: SceneContext;
  /** Runtime lifecycle is attached after shared gameplay services are built. */
  runtime?: SceneRuntime;
  /** Optional now because current scenes are synchronously constructed. */
  load?(): void;
  /** Loads images only this world uses. Safe to call again; entering also calls it. */
  loadScenery?(): Promise<void>;
  /** Art of the sign, mine and upgrade base; null or absent means the art is not ready. */
  getObjectArt?(): WorldObjectArt | null;
  enter(): void;
  exit(): void;
  update(dt: number): void;
  pause?(): void;
  resume?(): void;
  /** Releases scene-owned resources; does not stop the shared game loop. */
  dispose?(): void;
  /** Legacy cleanup name kept while callers migrate to dispose(). */
  destroy(): void;
};
