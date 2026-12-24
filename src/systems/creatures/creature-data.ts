export const CREATURE_CHANNELS = ["x", "y", "rot", "sx", "sy", "alpha"] as const;

export const EXTRA_CREATURE_CLIPS = ["warn", "chase", "close"] as const;
type ExtraCreatureClip = typeof EXTRA_CREATURE_CLIPS[number];
export type CreatureClipName = "idle" | "walk" | ExtraCreatureClip;
export type CreatureCurve = readonly (readonly [number, number])[];

type PartBase = {
  name: string;
  parentIndex: number;
  pivot: readonly [number, number];
};

export type CreaturePart = PartBase & (
  | { type: "group" }
  | { type: "rigid"; frame: string; rect: readonly [number, number, number, number] }
  | { type: "mesh"; uv: Float32Array; tris: Uint32Array }
);

export type CreatureMesh = {
  /** Absolute positions in 1x pixels, shape-major, with interleaved x/y. */
  xy: Float32Array;
  stride: number;
  pose: Uint32Array;
};

type ClipPart = {
  curves: readonly (CreatureCurve | undefined)[];
  spin: number;
  mesh?: CreatureMesh;
};

export type CreatureClip = {
  dur: number;
  loop: boolean;
  parts: readonly ClipPart[];
};

type TurnPart = {
  channels: readonly number[];
  mesh?: Float32Array;
};

export type CreatureData = {
  name: string;
  evo: number;
  size: number;
  atlas: string;
  atlasSize: readonly [number, number];
  fps: number;
  unit: number;
  /** Parts stay in draw order; all clip and turn data uses the same indices. */
  parts: readonly CreaturePart[];
  matrixOrder: readonly number[];
  idle: CreatureClip;
  walk: CreatureClip & { speed: number | null; rate: number };
  turn: readonly TurnPart[];
} & Partial<Record<ExtraCreatureClip, CreatureClip>>;

export function getCreatureClip(data: CreatureData, name: CreatureClipName): CreatureClip {
  const clip = data[name];
  if (!clip) throw new Error(`Creature "${data.name}" has no movement "${name}"`);
  return clip;
}

function invalid(path: string, expected: string): never {
  throw new Error(`Creature animation: ${path} must be ${expected}`);
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(path, "an object");
  }
  return value as Record<string, unknown>;
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) invalid(path, "a nonempty array");
  return value;
}

function label(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0) invalid(path, "a nonempty string");
  return value;
}

function number(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) invalid(path, "a finite number");
  return value;
}

function positive(value: unknown, path: string): number {
  const result = number(value, path);
  if (result <= 0) invalid(path, "positive");
  return result;
}

function tuple(value: unknown, length: 2, path: string): [number, number];
function tuple(value: unknown, length: 4, path: string): [number, number, number, number];
function tuple(value: unknown, length: number, path: string): number[] {
  const entries = list(value, path);
  if (entries.length !== length) invalid(path, `an array of ${length} numbers`);
  return entries.map((entry, index) => number(entry, `${path}[${index}]`));
}

function indices(value: unknown, limit: number, path: string): Uint32Array {
  return Uint32Array.from(list(value, path), (entry, index) => {
    if (typeof entry !== "number" || !Number.isInteger(entry) || entry < 0 || entry >= limit) {
      invalid(`${path}[${index}]`, `an integer in [0, ${limit})`);
    }
    return entry;
  });
}

function readParts(value: unknown, atlasSize: CreatureData["atlasSize"]): CreaturePart[] {
  const rows = list(value, "parts").map((row, index) => object(row, `parts[${index}]`));
  const indexByName = new Map<string, number>();
  rows.forEach((row, index) => {
    const name = label(row.name, `parts[${index}].name`);
    if (indexByName.has(name)) invalid(`parts[${index}].name`, "unique");
    indexByName.set(name, index);
  });
  return rows.map((row, index) => {
    const path = `parts[${index}]`;
    const parentIndex = row.parent === null ? -1
      : indexByName.get(label(row.parent, `${path}.parent`));
    if (parentIndex === undefined) invalid(`${path}.parent`, "an existing part name");
    const base = {
      name: label(row.name, `${path}.name`),
      parentIndex,
      pivot: tuple(row.pivot, 2, `${path}.pivot`),
    };
    if (!Object.hasOwn(row, "type")) return { ...base, type: "group" };
    if (row.type === "rigid") {
      return {
        ...base,
        type: "rigid",
        frame: label(row.frame, `${path}.frame`),
        rect: tuple(row.rect, 4, `${path}.rect`),
      };
    }
    if (row.type !== "mesh") invalid(`${path}.type`, "rigid, mesh or omitted");
    const rawUv = list(row.uv, `${path}.uv`);
    if (rawUv.length % 2 !== 0) invalid(`${path}.uv`, "pairs of coordinates");
    const uv = Float32Array.from(rawUv, (entry, i) =>
      number(entry, `${path}.uv[${i}]`) / atlasSize[i % 2]);
    const tris = indices(row.tris, uv.length / 2, `${path}.tris`);
    if (tris.length % 3 !== 0) invalid(`${path}.tris`, "triples of indices");
    return { ...base, type: "mesh", uv, tris };
  });
}

function getMatrixOrder(parts: readonly CreaturePart[]): number[] {
  const order: number[] = [];
  const visiting = new Set<number>();
  const visited = new Set<number>();

  function visit(index: number): void {
    if (visiting.has(index)) invalid(`parts[${index}].parent`, "acyclic");
    if (visited.has(index)) return;
    visiting.add(index);
    const parentIndex = parts[index].parentIndex;
    if (parentIndex >= 0) visit(parentIndex);
    visiting.delete(index);
    visited.add(index);
    order.push(index);
  }

  parts.forEach((_, index) => visit(index));
  return order;
}

function readCurve(value: unknown, path: string): CreatureCurve {
  let previous = -Infinity;
  return list(value, path).map((entry, i) => {
    const key = tuple(entry, 2, `${path}[${i}]`);
    if (key[0] < 0 || key[0] > 1 || key[0] <= previous) {
      invalid(`${path}[${i}][0]`, "strictly increasing within [0, 1]");
    }
    previous = key[0];
    return key;
  });
}

function readChannels<T>(
  entries: Record<string, unknown>, name: string, path: string,
  read: (value: unknown, path: string) => T, fallback: T,
): T[] {
  if (!Object.hasOwn(entries, name)) return CREATURE_CHANNELS.map(() => fallback);
  const partPath = `${path}.${name}`;
  const channels = object(entries[name], partPath);
  for (const key of Object.keys(channels)) {
    if (!CREATURE_CHANNELS.some((channel) => channel === key)) {
      invalid(`${partPath}.${key}`, "a known channel");
    }
  }
  return CREATURE_CHANNELS.map((channel) => Object.hasOwn(channels, channel)
    ? read(channels[channel], `${partPath}.${channel}`)
    : fallback);
}

function coordinateRow(value: unknown, stride: number, path: string): unknown[] {
  if (!Array.isArray(value) || value.length !== stride) {
    invalid(path, `an array of ${stride} coordinates`);
  }
  return value;
}

type ReadPackedPositions = (value: unknown, stride: number, unit: number, path: string) => Float32Array | undefined;

function readMesh(
  value: unknown, stride: number, unit: number, path: string, readPacked?: ReadPackedPositions,
): CreatureMesh {
  const data = object(value, path);
  const packed = readPacked?.(data.xy, stride, unit, `${path}.xy`);
  if (packed) return { xy: packed, stride, pose: indices(data.pose, packed.length / stride, `${path}.pose`) };
  const rows = list(data.xy, `${path}.xy`);
  const xy = new Float32Array(rows.length * stride);
  const totals = new Float64Array(stride);
  rows.forEach((entry, shape) => {
    const rowPath = `${path}.xy[${shape}]`;
    const row = coordinateRow(entry, stride, rowPath);
    for (let i = 0; i < stride; i++) {
      const delta = row[i];
      if (typeof delta !== "number" || !Number.isSafeInteger(delta)) {
        invalid(`${rowPath}[${i}]`, "an integer delta");
      }
      totals[i] += delta;
      xy[shape * stride + i] = totals[i] * unit;
    }
  });
  return { xy, stride, pose: indices(data.pose, rows.length, `${path}.pose`) };
}

/** Opacity applies only to the part's own drawing, so a group cannot have it. */
function checkAlpha(channels: unknown, part: CreaturePart, path: string): void {
  if (channels === undefined || !Object.hasOwn(object(channels, path), "alpha")) return;
  if (part.type === "group") invalid(path, "omitted on a part that draws nothing");
  const curve = readCurve(object(channels, path).alpha, path);
  if (curve.some(([, value]) => value < 0 || value > 1)) invalid(path, "within [0, 1]");
}

function readClip(
  data: Record<string, unknown>, path: CreatureClipName,
  parts: readonly CreaturePart[], unit: number, readPacked?: ReadPackedPositions,
): CreatureClip {
  const dur = positive(data.dur, `${path}.dur`);
  const loop = Object.hasOwn(data, "loop") ? data.loop : true;
  if (typeof loop !== "boolean") invalid(`${path}.loop`, "a boolean");
  const curves = object(data.curves, `${path}.curves`);
  const spin = Object.hasOwn(data, "spin") ? object(data.spin, `${path}.spin`) : {};
  const mesh = object(data.mesh, `${path}.mesh`);
  for (const part of parts) checkAlpha(curves[part.name], part, `${path}.curves.${part.name}.alpha`);
  return {
    dur,
    loop,
    parts: parts.map((part) => ({
      curves: readChannels(curves, part.name, `${path}.curves`, readCurve, undefined),
      spin: Object.hasOwn(spin, part.name) ? number(spin[part.name], `${path}.spin.${part.name}`) : 0,
      mesh: part.type === "mesh"
        ? readMesh(mesh[part.name], part.uv.length, unit, `${path}.mesh.${part.name}`, readPacked)
        : undefined,
    })),
  };
}

function readTurn(value: unknown, parts: readonly CreaturePart[], unit: number): TurnPart[] {
  const data = object(value, "turn");
  const curves = object(data.curves, "turn.curves");
  const meshes = object(data.mesh, "turn.mesh");
  return parts.map((part) => {
    const channels = readChannels(curves, part.name, "turn.curves", number, 0);
    if (part.type !== "mesh" || !Object.hasOwn(meshes, part.name)) return { channels };
    const path = `turn.mesh.${part.name}`;
    const row = coordinateRow(meshes[part.name], part.uv.length, path);
    const mesh = Float32Array.from(row, (entry, i) => number(entry, `${path}[${i}]`) * unit);
    return { channels, mesh };
  });
}

/** Decode once per asset and share the result across instances. */
export function decodeCreatureData(value: unknown, readPacked?: ReadPackedPositions): CreatureData {
  const data = object(value, "animation");
  const atlasSize = tuple(data.atlasSize, 2, "atlasSize");
  if (atlasSize[0] <= 0 || atlasSize[1] <= 0) invalid("atlasSize", "positive on both axes");
  const unit = positive(data.unit, "unit");
  const parts = readParts(data.parts, atlasSize);
  const walk = object(data.walk, "walk");
  const extra: Partial<Record<ExtraCreatureClip, CreatureClip>> = {};
  for (const name of EXTRA_CREATURE_CLIPS) {
    if (Object.hasOwn(data, name)) extra[name] = readClip(object(data[name], name), name, parts, unit, readPacked);
  }
  return {
    name: label(data.name, "name"),
    evo: positive(data.evo, "evo"),
    size: positive(data.size, "size"),
    atlas: label(data.atlas, "atlas"),
    atlasSize,
    fps: positive(data.fps, "fps"),
    unit,
    parts,
    matrixOrder: getMatrixOrder(parts),
    idle: readClip(object(data.idle, "idle"), "idle", parts, unit, readPacked),
    walk: {
      ...readClip(walk, "walk", parts, unit, readPacked),
      speed: walk.speed === null ? null : number(walk.speed, "walk.speed"),
      rate: positive(walk.rate, "walk.rate"),
    },
    turn: readTurn(data.turn, parts, unit),
    ...extra,
  };
}
