import { CREATURE_CHANNELS, EXTRA_CREATURE_CLIPS, getCreatureClip } from "./creature-data";
import type { CreatureClipName, CreatureCurve, CreatureData } from "./creature-data";

type PoseBuffer = Float32Array | Float64Array;

const CHANNEL_COUNT = CREATURE_CHANNELS.length;
const ROTATION_CHANNEL = CREATURE_CHANNELS.indexOf("rot");
const ALPHA_CHANNEL = CREATURE_CHANNELS.indexOf("alpha");
const MATRIX_SIZE = 6;
const DEFAULT_CHANNELS = [0, 0, 0, 1, 1, 1] as const;

export function clampClipCycles(cycles: number): number {
  return Math.max(0, Math.min(cycles, 1));
}

export function sampleCurve(curve: CreatureCurve, t: number): number {
  let left = 0;
  let right = curve.length - 1;
  if (t <= curve[left][0]) return curve[left][1];
  if (t >= curve[right][0]) return curve[right][1];

  while (right - left > 1) {
    const mid = Math.floor((left + right) / 2);
    if (t < curve[mid][0]) right = mid;
    else left = mid;
  }
  const start = curve[left][0];
  const startValue = curve[left][1];
  const end = curve[right][0];
  const endValue = curve[right][1];
  return startValue + (endValue - startValue) * ((t - start) / (end - start));
}

/** Writes [x, y, rot (degrees), sx, sy, alpha] per part. cycles is total time divided by clip dur. */
export function sampleChannels(
  data: CreatureData, clipName: CreatureClipName, cycles: number, turn: number, out: PoseBuffer,
): void {
  const clip = getCreatureClip(data, clipName);
  const spinCycles = clip.loop ? cycles : clampClipCycles(cycles);
  const phase = clip.loop ? cycles - Math.floor(cycles) : spinCycles;
  for (let i = 0; i < clip.parts.length; i++) {
    const part = clip.parts[i];
    const turnChannels = data.turn[i].channels;
    const offset = i * CHANNEL_COUNT;
    for (let channel = 0; channel < CHANNEL_COUNT; channel++) {
      const curve = part.curves[channel];
      const value = curve === undefined ? DEFAULT_CHANNELS[channel] : sampleCurve(curve, phase);
      out[offset + channel] = value + turnChannels[channel] * turn
        + (channel === ROTATION_CHANNEL ? part.spin * spinCycles : 0);
    }
  }
}

/** Opacity of the part's own drawing; its children do not inherit it. */
export function partAlpha(channels: PoseBuffer, partIndex: number): number {
  return channels[partIndex * CHANNEL_COUNT + ALPHA_CHANNEL];
}

/** Rebase spin once at transition start so crossing 180° mid-blend cannot flip the path. */
export function alignSpinForBlend(data: CreatureData, from: PoseBuffer, to: PoseBuffer): void {
  for (let part = 0; part < data.parts.length; part++) {
    if (data.idle.parts[part].spin === 0 && data.walk.parts[part].spin === 0
      && !EXTRA_CREATURE_CLIPS.some((name) => (data[name]?.parts[part].spin ?? 0) !== 0)) continue;
    const i = part * CHANNEL_COUNT + ROTATION_CHANNEL;
    const delta = to[i] - from[i];
    const shortest = ((delta + 180) % 360 + 360) % 360 - 180;
    from[i] = to[i] - shortest;
  }
}

/** Blends equally sized channel or vertex buffers. out may alias either input; weight is in [0, 1]. */
export function blendPose(from: PoseBuffer, to: PoseBuffer, weight: number, out: PoseBuffer): void {
  if (weight === 0 || weight === 1) {
    out.set(weight === 0 ? from : to);
    return;
  }
  for (let i = 0; i < from.length; i++) {
    out[i] = from[i] + (to[i] - from[i]) * weight;
  }
}

/** Writes [a, b, c, d, tx, ty] per part, from sampled or blended channels, in draw order. */
export function buildMatrices(data: CreatureData, channels: PoseBuffer, out: PoseBuffer): void {
  for (let i = 0; i < data.matrixOrder.length; i++) {
    const index = data.matrixOrder[i];
    const part = data.parts[index];
    const channel = index * CHANNEL_COUNT;
    const matrix = index * MATRIX_SIZE;
    const px = part.pivot[0];
    const py = part.pivot[1];
    const radians = channels[channel + 2] * (Math.PI / 180);
    const cosine = Math.cos(radians);
    const sine = Math.sin(radians);
    const sx = channels[channel + 3];
    const sy = channels[channel + 4];
    const a = cosine * sx;
    const b = sine * sx;
    const c = -sine * sy;
    const d = cosine * sy;
    const tx = px + channels[channel] - a * px - c * py;
    const ty = py + channels[channel + 1] - b * px - d * py;

    if (part.parentIndex < 0) {
      out[matrix] = a;
      out[matrix + 1] = b;
      out[matrix + 2] = c;
      out[matrix + 3] = d;
      out[matrix + 4] = tx;
      out[matrix + 5] = ty;
      continue;
    }

    const parent = part.parentIndex * MATRIX_SIZE;
    const pa = out[parent];
    const pb = out[parent + 1];
    const pc = out[parent + 2];
    const pd = out[parent + 3];
    out[matrix] = pa * a + pc * b;
    out[matrix + 1] = pb * a + pd * b;
    out[matrix + 2] = pa * c + pc * d;
    out[matrix + 3] = pb * c + pd * d;
    out[matrix + 4] = pa * tx + pc * ty + out[parent + 4];
    out[matrix + 5] = pb * tx + pd * ty + out[parent + 5];
  }
}

/** Writes local x/y in 1x pixels. partIndex must select a mesh; apply its matrix when drawing. */
export function sampleVertices(
  data: CreatureData, clipName: CreatureClipName, partIndex: number,
  cycles: number, turn: number, out: PoseBuffer,
): void {
  const clip = getCreatureClip(data, clipName);
  const mesh = clip.parts[partIndex].mesh;
  if (mesh === undefined) throw new Error(`Creature part ${partIndex} is not a mesh`);
  const turnMesh = data.turn[partIndex].mesh;
  const count = mesh.pose.length;
  const frame = clip.loop
    ? (cycles - Math.floor(cycles)) * count
    : clampClipCycles(cycles) * (count - 1);
  const frameIndex = Math.floor(frame);
  const weight = frame - frameIndex;
  const start = mesh.pose[frameIndex % count] * mesh.stride;
  const next = clip.loop ? (frameIndex + 1) % count : Math.min(frameIndex + 1, count - 1);
  const end = mesh.pose[next] * mesh.stride;
  for (let i = 0; i < mesh.stride; i++) {
    const from = mesh.xy[start + i];
    const to = mesh.xy[end + i];
    out[i] = from + (to - from) * weight + (turnMesh === undefined ? 0 : turnMesh[i] * turn);
  }
}
