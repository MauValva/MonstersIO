import { Assets, Container, Matrix, Mesh, MeshGeometry, Rectangle, Sprite, Texture } from "pixi.js";
import { getCreatureAnimationPath } from "../../assets";
import { CREATURE_CHANNELS, getCreatureClip } from "./creature-data";
import type { CreatureClipName, CreatureData } from "./creature-data";
import { decodeCreatureAnimation } from "./creature-pack";
import { alignSpinForBlend, blendPose, buildMatrices, clampClipCycles, partAlpha, sampleChannels, sampleVertices } from "./creature-pose";

const BLEND_SECONDS = 0.15;

export interface CreatureResource {
  readonly data: CreatureData;
  readonly atlas: Texture;
  readonly frames: ReadonlyMap<string, Texture>;
}

type AtlasFrames = Record<string, { frame: { x: number; y: number; w: number; h: number } }>;

async function fetchAsset(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
  return response;
}

/** Pass the same loaded resource to every instance of this evolution. */
export async function loadCreatureResource(directory: string, evolution: number): Promise<CreatureResource> {
  const stem = `${directory.replace(/\/$/, "")}/evo${evolution}`;
  const [data, manifest, atlas] = await Promise.all([
    fetchAsset(getCreatureAnimationPath(stem)).then(async (response) => decodeCreatureAnimation(await response.arrayBuffer())),
    fetchAsset(`${stem}.json`).then((response) => response.json()),
    Assets.load<Texture>(`${stem}.webp`),
  ]);
  const [width, height] = data.atlasSize;
  if (atlas.source.pixelWidth !== width || atlas.source.pixelHeight !== height) {
    throw new Error(`Unexpected atlas dimensions for ${stem}`);
  }

  // Subtextures use atlas pixels; each sprite's rect sets its dimensions in 1x pixels.
  const frames = new Map<string, Texture>();
  const atlasFrames = (manifest as { frames?: AtlasFrames } | null)?.frames;
  for (const part of data.parts) {
    if (part.type !== "rigid" || frames.has(part.frame)) continue;
    const frame = atlasFrames?.[part.frame]?.frame;
    if (!frame || ![frame.x, frame.y, frame.w, frame.h].every(Number.isFinite)
      || frame.x < 0 || frame.y < 0 || frame.w <= 0 || frame.h <= 0
      || frame.x + frame.w > width || frame.y + frame.h > height) {
      throw new Error(`Invalid atlas frame "${part.frame}" for ${stem}`);
    }
    frames.set(part.frame, new Texture({
      source: atlas.source,
      frame: new Rectangle(frame.x, frame.y, frame.w, frame.h),
    }));
  }
  return { data, atlas, frames };
}

type DrawPart = { node: Container; matrixIndex: number } & (
  | { type: "rigid" }
  | { type: "mesh"; geometry: MeshGeometry; from: Float32Array; target: Float32Array }
);

function makeDrawPart(resource: CreatureResource, index: number): DrawPart | undefined {
  const part = resource.data.parts[index];
  const matrixIndex = index * 6;
  if (part.type === "group") return;
  if (part.type === "rigid") {
    const texture = resource.frames.get(part.frame);
    if (!texture) throw new Error(`Missing atlas frame "${part.frame}"`);
    const sprite = new Sprite(texture);
    const [x, y, width, height] = part.rect;
    sprite.position.set(x, y);
    sprite.width = width;
    sprite.height = height;
    const node = new Container();
    node.addChild(sprite);
    return { type: "rigid", node, matrixIndex };
  }
  const geometry = new MeshGeometry({
    positions: new Float32Array(part.uv.length),
    uvs: part.uv,
    indices: part.tris,
  });
  return {
    type: "mesh", matrixIndex, geometry,
    node: new Mesh({ geometry, texture: resource.atlas }),
    from: new Float32Array(part.uv.length),
    target: new Float32Array(part.uv.length),
  };
}

export class CreatureView {
  readonly container = new Container();
  private readonly data: CreatureData;
  private readonly drawParts: (DrawPart | undefined)[];
  private readonly matrix = new Matrix();
  private readonly matrices: Float64Array;
  private readonly channels: Float64Array;
  private readonly fromChannels: Float64Array;
  private readonly targetChannels: Float64Array;
  private clip: CreatureClipName = "idle";
  private cycles = 0;
  private blendDuration = 0;
  private blendElapsed = 0;

  constructor(resource: CreatureResource) {
    this.data = resource.data;
    this.drawParts = this.data.parts.map((_, index) => makeDrawPart(resource, index));
    this.matrices = new Float64Array(this.drawParts.length * 6);
    this.channels = new Float64Array(this.drawParts.length * CREATURE_CHANNELS.length);
    this.fromChannels = new Float64Array(this.channels.length);
    this.targetChannels = new Float64Array(this.channels.length);
    for (const part of this.drawParts) {
      if (part) this.container.addChild(part.node);
    }
    this.seek("idle", 0, 0);
  }

  /** Apply an exact pose (t in cycles), without a transition. */
  seek(clip: CreatureClipName, t: number, turn: number): void {
    const motion = getCreatureClip(this.data, clip);
    this.clip = clip;
    this.cycles = motion.loop ? t : clampClipCycles(t);
    this.blendDuration = 0;
    this.draw(turn);
  }

  /** Advance by dt seconds, with speed in 1x px/s and turn in [-1, 1]. */
  update(dt: number, { speed, turn }: { speed: number; turn: number }): void {
    const clip = speed > 0 ? "walk" : "idle";
    const naturalSpeed = this.data.walk.speed;
    const rhythm = clip === "walk" && naturalSpeed !== null ? speed / naturalSpeed : 1;
    this.advance(dt, clip, rhythm, turn, BLEND_SECONDS);
  }

  /** Play a named clip; a negative rhythm reverses it without restarting the current clip. */
  play(dt: number, clip: CreatureClipName, { rhythm = 1, blendSeconds = 0 } = {}): void {
    if (!Number.isFinite(rhythm) || !Number.isFinite(blendSeconds) || blendSeconds < 0) {
      throw new Error("Creature playback needs a finite rhythm and nonnegative finite blendSeconds");
    }
    this.advance(dt, clip, rhythm, 0, blendSeconds);
  }

  private advance(dt: number, clip: CreatureClipName, rhythm: number, turn: number, blendSeconds: number): void {
    const motion = getCreatureClip(this.data, clip);
    if (this.clip !== clip) {
      const start = !motion.loop && rhythm < 0 ? 1 : 0;
      this.startBlend(clip, turn, start, blendSeconds);
    }
    this.cycles += dt * rhythm / motion.dur;
    if (!motion.loop) this.cycles = clampClipCycles(this.cycles);
    this.blendElapsed = Math.min(this.blendElapsed + dt, this.blendDuration);
    this.draw(turn);
  }

  private startBlend(clip: CreatureClipName, turn: number, start: number, duration: number): void {
    // Start from the visible pose, including when the previous transition is interrupted.
    this.fromChannels.set(this.channels);
    sampleChannels(this.data, clip, start, turn, this.targetChannels);
    alignSpinForBlend(this.data, this.fromChannels, this.targetChannels);
    for (const part of this.drawParts) {
      if (part?.type === "mesh") part.from.set(part.geometry.positions);
    }
    this.clip = clip;
    this.cycles = start;
    this.blendDuration = duration;
    this.blendElapsed = 0;
  }

  private draw(turn: number): void {
    const weight = this.blendDuration === 0 ? 1 : this.blendElapsed / this.blendDuration;
    sampleChannels(this.data, this.clip, this.cycles, turn, this.targetChannels);
    blendPose(this.fromChannels, this.targetChannels, weight, this.channels);
    buildMatrices(this.data, this.channels, this.matrices);
    for (let index = 0; index < this.drawParts.length; index++) {
      const part = this.drawParts[index];
      if (!part) continue;
      const i = part.matrixIndex;
      const m = this.matrices;
      this.matrix.set(m[i], m[i + 1], m[i + 2], m[i + 3], m[i + 4], m[i + 5]);
      part.node.setFromMatrix(this.matrix);
      part.node.alpha = partAlpha(this.channels, index);
      if (part.type === "mesh") {
        sampleVertices(this.data, this.clip, index, this.cycles, turn, part.target);
        blendPose(part.from, part.target, weight, part.geometry.positions);
        part.geometry.getBuffer("aPosition").update();
      }
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
    for (const part of this.drawParts) {
      if (part?.type === "mesh") part.geometry.destroy(true);
    }
    this.drawParts.length = 0;
  }
}

