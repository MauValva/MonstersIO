import type { Container, Graphics, Sprite } from "pixi.js";
import { getRivalArtDirectory, PLAYER_CREATURE_EVOLUTIONS } from "../../assets";
import { getRivalArtStages, type RivalStage } from "../../config/rival-stages";
import { ANIMATED_RIVAL_WORLDS, RIVAL_STAGE_EVOLUTIONS, type Creature } from "../../config/world-creatures";
import {
  createAnimatedCreature, forgetAnimatedCreatureResource, loadAnimatedCreature,
} from "../creatures/animated-creature";
import { getRivalCast } from "../creatures/rival-cast";

const animatedCasts = new Map<string, readonly Creature[]>(
  ANIMATED_RIVAL_WORLDS.map((world) => [world, getRivalCast(world)]),
);
const KING_ART_SCALE = 1.1;
// Anchor the upright crown just above the lion's head, in units of its nominal size.
const KING_HEAD_OFFSET = 0.28;
const KING_CROWN_LIFT = 0.16;

type RivalArt = { container: Container; art: Sprite; cloud: Sprite; crown: Graphics };
type AnimatedView = ReturnType<typeof createAnimatedCreature>;
type RivalRequest = { world: string; stage: RivalStage; directory: string; evolutions: number[] };
type ResourceCache = {
  load: typeof loadAnimatedCreature;
  forget: typeof forgetAnimatedCreatureResource;
};

export function createRivalView(
  { container, art, cloud, crown }: RivalArt,
  index: number,
  resources: ResourceCache = { load: loadAnimatedCreature, forget: forgetAnimatedCreatureResource },
) {
  const artStages = getRivalArtStages(index);
  const motion = { heading: 0, turn: 0 };
  let request: RivalRequest | undefined;
  let view: AnimatedView | undefined;
  let showLegacyCloud = cloud.visible;
  let kingSize = 0;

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

  function retain(next?: RivalRequest) {
    if (!request) return;
    for (const evolution of request.evolutions) {
      if (request.directory !== next?.directory || !next.evolutions.includes(evolution)) {
        resources.forget(request.directory, evolution);
      }
    }
  }

  async function show(current: RivalRequest) {
    const { directory, stage, evolutions: [evolution] } = current;
    const resource = await resources.load(directory, evolution);
    if (!resource || current !== request) return;
    view = createAnimatedCreature(resource, motion);
    kingSize = resource.data.size * KING_ART_SCALE;
    container.addChildAt(view.container, container.getChildIndex(crown));
    art.visible = false;
    cloud.visible = false;
    syncScale(stage);
  }

  function reset() {
    clearView();
    retain();
    request = undefined;
    motion.heading = 0;
    motion.turn = 0;
  }

  function refresh(world: string | undefined, currentStage: RivalStage) {
    if (request?.world === world && request?.stage === currentStage) return;
    const stageIndex = artStages.indexOf(currentStage);
    const creature = world === undefined ? undefined : animatedCasts.get(world)?.[index];
    if (world === undefined || !creature || stageIndex < 0) {
      if (request) {
        reset();
        syncScale(currentStage);
      }
      return;
    }
    if (request && request.world !== world) reset();
    clearView();
    syncScale(currentStage);

    const directory = getRivalArtDirectory(creature);
    const evolution = RIVAL_STAGE_EVOLUTIONS[currentStage];
    const nextStage = artStages[stageIndex + 1];
    const next = nextStage ? RIVAL_STAGE_EVOLUTIONS[nextStage] : undefined;
    const current = { world, stage: currentStage, directory, evolutions: next === undefined ? [evolution] : [evolution, next] };
    retain(current);
    request = current;
    void show(current).catch((error: unknown) => {
      console.error(`Failed to create rival ${creature} evolution ${evolution}`, error);
    });
    if (next !== undefined) void resources.load(directory, next);
  }

  return {
    refresh,
    reset,
    syncScale,
    setLegacyCloudVisible(visible: boolean) {
      showLegacyCloud = visible;
      cloud.visible = !view && visible;
    },
    update(dt: number, dx: number, dy: number) {
      view?.update(dt, dx, dy);
      if (view && request?.stage === "king") positionCrown();
    },
    getShadow(first: number, last: number) {
      if (!view || !request) return;
      const progress = (RIVAL_STAGE_EVOLUTIONS[request.stage] - 1) / (PLAYER_CREATURE_EVOLUTIONS - 1);
      return view.getShadow(first + (last - first) * progress);
    },
  };
}
