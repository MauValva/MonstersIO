import { Matrix, Rectangle, RenderTexture, Texture, type Renderer } from "pixi.js";
import { PLAYER_CREATURE_EVOLUTIONS } from "../../assets";
import type { Creature } from "../../config/world-creatures";
import { CreatureView, type CreatureResource } from "../creatures/creature-view";

function getArtFrame(renderer: Renderer, target: RenderTexture, resolution: number) {
  const { pixels, width, height } = renderer.extract.pixels(target);
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!pixels[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) throw new Error("The idle creature pose rendered empty");
  return new Rectangle(
    left / resolution,
    top / resolution,
    (right - left + 1) / resolution,
    (bottom - top + 1) / resolution,
  );
}

export function renderPose(renderer: Renderer, resource: CreatureResource): Texture {
  const view = new CreatureView(resource);
  let target: RenderTexture | undefined;
  try {
    // CreatureView starts in idle at t = 0 with zero heading and turn.
    const bounds = view.container.getLocalBounds();
    if (bounds.width <= 0 || bounds.height <= 0) throw new Error("The idle creature pose has no bounds");
    const [atlasWidth, atlasHeight] = resource.data.atlasSize;
    // The packed atlas and the assembled creature have different aspect ratios.
    // Spend the same pixel budget on the pose, not the atlas's individual axes.
    const pixelBudget = atlasWidth * atlasHeight;
    const scale = Math.sqrt(pixelBudget / (bounds.width * bounds.height));
    const width = Math.max(1, Math.min(pixelBudget, Math.floor(bounds.width * scale)));
    const height = Math.max(1, Math.min(Math.floor(pixelBudget / width), Math.floor(bounds.height * scale)));
    const resolution = Math.min(width / bounds.width, height / bounds.height);
    target = RenderTexture.create({ width, height });
    renderer.render({
      container: view.container,
      target,
      transform: new Matrix(resolution, 0, 0, resolution, -bounds.x * resolution, -bounds.y * resolution),
      clearColor: [0, 0, 0, 0],
    });
    const frame = getArtFrame(renderer, target, resolution);
    const source = target.source;
    source.resolution = resolution;
    const pose = new Texture({ source, frame });
    target.destroy();
    return pose;
  } catch (error) {
    target?.destroy(true);
    throw error;
  } finally {
    view.destroy();
  }
}

export function createPlayerCreaturePoses(
  renderer: Renderer,
  getResources: (creature: Creature | undefined, evolutions: ReadonlySet<number>) =>
    ReadonlyMap<number, Promise<CreatureResource | undefined>>,
  onReady: () => void,
) {
  const poses = new Map<string, { texture?: Texture }>();
  const key = (creature: Creature, evolution: number) => `${creature}/${evolution}`;

  function prepare(id: string, resource: Promise<CreatureResource | undefined>) {
    if (poses.has(id)) return;
    const pose: { texture?: Texture } = {};
    poses.set(id, pose);
    void resource.then((loaded) => {
      if (poses.get(id) !== pose) return;
      if (!loaded) {
        poses.delete(id);
        return;
      }
      pose.texture = renderPose(renderer, loaded);
      onReady();
    }).catch((error: unknown) => {
      console.error(`Failed to prepare idle creature ${id}`, error);
    });
  }

  function retain(creature?: Creature, current?: number, target?: number) {
    const evolutions = new Set<number>();
    if (creature && current !== undefined) {
      // A jump presents the two poses around its destination, not intermediate stages.
      evolutions.add(target === undefined ? current : target - 1);
      const next = target ?? current + 1;
      if (next <= PLAYER_CREATURE_EVOLUTIONS) evolutions.add(next);
    }
    const retained = new Set(creature ? [...evolutions].map((evolution) => key(creature, evolution)) : []);
    for (const [id, pose] of poses) {
      if (retained.has(id)) continue;
      pose.texture?.destroy(true);
      poses.delete(id);
    }
    const resources = getResources(creature, evolutions);
    if (creature) {
      for (const [evolution, resource] of resources) prepare(key(creature, evolution), resource);
    }
  }

  return { retain, get: (creature: Creature, evolution: number) => poses.get(key(creature, evolution))?.texture };
}
