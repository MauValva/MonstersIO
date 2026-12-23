import type { Container, Graphics, Sprite } from "pixi.js";
import { getRivalArtDirectory, PLAYER_BEE_EVOLUTIONS } from "../../assets";
import { getRivalArtStages, type RivalStage } from "../../config/rival-stages";
import { RIVAL_STAGE_EVOLUTIONS } from "../../config/world-creatures";
import {
  createAnimatedCreature, forgetAnimatedCreatureResource, loadAnimatedCreature,
} from "../creatures/animated-creature";
import { getRivalCast } from "../creatures/rival-cast";

const GRASS_WORLD = "grass-world";
const grassCast = getRivalCast(GRASS_WORLD);
const KING_ART_SCALE = 1.1;
// Anchor the upright crown just above the lion's head, in units of its nominal size.
const KING_HEAD_OFFSET = 0.28;
const KING_CROWN_LIFT = 0.16;

type RivalArt = { container: Container; art: Sprite; cloud: Sprite; crown: Graphics };
type AnimatedView = ReturnType<typeof createAnimatedCreature>;
type ResourceCache = {
  load: typeof loadAnimatedCreature;
  forget: typeof forgetAnimatedCreatureResource;
};

export function createRivalView(
  { container, art, cloud, crown }: RivalArt,
  index: number,
  resources: ResourceCache = { load: loadAnimatedCreature, forget: forgetAnimatedCreatureResource },
) {
  const creature = grassCast[index];
  const directory = getRivalArtDirectory(creature);
  const artStages = getRivalArtStages(index);
  const motion = { heading: 0, turn: 0 };
  let stage: RivalStage | undefined;
  let requestId = 0;
  let view: AnimatedView | undefined;
  let showLegacyCloud = cloud.visible;
  let kingSize = 0;
  let cached: number[] = [];

  function positionCrown() {
    const dx = Math.sin(motion.heading) * kingSize * KING_HEAD_OFFSET;
    const dy = -Math.cos(motion.heading) * kingSize * KING_HEAD_OFFSET;
    crown.position.set(dx / container.scale.x, (dy - kingSize * KING_CROWN_LIFT) / container.scale.y);
  }

  function syncScale(currentStage: RivalStage) {
    crown.visible = currentStage === "king";
    if (view) {
      // The art carries its own evolution sizes, like the bee at 1x.
      const scale = currentStage === "king" ? KING_ART_SCALE : 1;
      view.container.scale.set(scale / container.scale.x);
      if (currentStage === "king") positionCrown();
    } else {
      crown.position.set(0, art.y - art.height / 2);
    }
  }

  function clearView() {
    if (!view) return;
    view.destroy();
    view = undefined;
    art.visible = true;
    cloud.visible = showLegacyCloud;
  }

  function retain(evolutions: number[]) {
    for (const evolution of cached) {
      if (!evolutions.includes(evolution)) resources.forget(directory, evolution);
    }
    cached = evolutions;
  }

  async function show(currentStage: RivalStage, evolution: number, id: number) {
    const resource = await resources.load(directory, evolution);
    if (!resource || id !== requestId) return;
    view = createAnimatedCreature(resource, motion);
    kingSize = resource.data.size * KING_ART_SCALE;
    container.addChildAt(view.container, container.getChildIndex(crown));
    showLegacyCloud = cloud.visible;
    art.visible = false;
    cloud.visible = false;
    syncScale(currentStage);
  }

  function reset() {
    requestId += 1;
    stage = undefined;
    clearView();
    retain([]);
    motion.heading = 0;
    motion.turn = 0;
  }

  function refresh(world: string | undefined, currentStage: RivalStage) {
    const stageIndex = artStages.indexOf(currentStage);
    if (world !== GRASS_WORLD || !creature || stageIndex < 0) {
      if (stage !== undefined) {
        reset();
        syncScale(currentStage);
      }
      return;
    }
    if (stage === currentStage) return;
    stage = currentStage;
    requestId += 1;
    clearView();
    syncScale(currentStage);

    const evolution = RIVAL_STAGE_EVOLUTIONS[currentStage];
    const nextStage = artStages[stageIndex + 1];
    const next = nextStage ? RIVAL_STAGE_EVOLUTIONS[nextStage] : undefined;
    retain(next === undefined ? [evolution] : [evolution, next]);
    void show(currentStage, evolution, requestId).catch((error: unknown) => {
      console.error(`Failed to create rival ${creature} evolution ${evolution}`, error);
    });
    if (next !== undefined) void resources.load(directory, next);
  }

  return {
    refresh,
    reset,
    syncScale,
    update(dt: number, dx: number, dy: number) {
      view?.update(dt, dx, dy);
      if (view && stage === "king") positionCrown();
    },
    getShadow(first: number, last: number) {
      if (!view || stage === undefined) return;
      const progress = (RIVAL_STAGE_EVOLUTIONS[stage] - 1) / (PLAYER_BEE_EVOLUTIONS - 1);
      return view.getShadow(first + (last - first) * progress);
    },
  };
}
