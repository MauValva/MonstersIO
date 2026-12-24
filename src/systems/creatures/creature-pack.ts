import { decodeCreatureData, EXTRA_CREATURE_CLIPS } from "./creature-data";

// CANM v1: magic, uint8 version, uint32 LE JSON length, UTF-8 JSON, then mesh blocks.
// Each marker stores [columns, rows, byte length]. Blocks follow the mesh walk below.
// Values are column-major zigzag uint32 varints, relative to an earlier column in the same row.
const MAGIC = 0x43414e4d; // CANM, big-endian
const VERSION = 1;
const VERSION_OFFSET = 4;
const LENGTH_OFFSET = 5;
const HEADER_BYTES = 9;
const INTEGER_LIMIT = 2 ** 30; // Two values in this range always have an int32 difference.
const CLIPS = ["idle", "walk", ...EXTRA_CREATURE_CLIPS, "turn"] as const;

type RecordValue = Record<string, unknown>;
type Layout = { matrix: boolean; step: number };
type Visit = (owner: RecordValue, key: string, layout: Layout) => void;

function record(value: unknown): RecordValue | undefined {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) return value as RecordValue;
}

function visitMeshArrays(value: unknown, visit: Visit) {
  const data = record(value);
  if (!data) return;
  const names = new Set<string>();
  if (Array.isArray(data.parts)) {
    for (const entry of data.parts) {
      const part = record(entry);
      if (part?.type !== "mesh") continue;
      if (typeof part.name === "string") names.add(part.name);
      visit(part, "uv", { matrix: false, step: 2 });
      visit(part, "tris", { matrix: false, step: 1 });
    }
  }
  for (const name of CLIPS) {
    const meshes = record(record(data[name])?.mesh);
    if (!meshes) continue;
    for (const key of names) {
      if (!Object.hasOwn(meshes, key)) continue;
      if (name === "turn") {
        visit(meshes, key, { matrix: false, step: 2 });
      } else {
        const mesh = record(meshes[key]);
        if (!mesh) continue;
        visit(mesh, "xy", { matrix: true, step: 2 });
        visit(mesh, "pose", { matrix: false, step: 1 });
      }
    }
  }
}

function exactInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value)
    && value >= -INTEGER_LIMIT && value < INTEGER_LIMIT && !Object.is(value, -0);
}

function encodeBlock(rows: unknown[][], columns: number, step: number) {
  const bytes = new Uint8Array(rows.length * columns * 5);
  let offset = 0;
  for (let column = 0; column < columns; column++) {
    for (const row of rows) {
      const value = row[column];
      if (!exactInteger(value)) return;
      const previous = column < step ? 0 : row[column - step] as number;
      const delta = value - previous;
      let encoded = ((delta << 1) ^ (delta >> 31)) >>> 0;
      while (encoded >= 128) {
        bytes[offset++] = 128 | (encoded & 127);
        encoded >>>= 7;
      }
      bytes[offset++] = encoded;
    }
  }
  return bytes.subarray(0, offset);
}

export function packCreatureAnimation(value: unknown): Uint8Array {
  const markers = new Map<unknown[], { packed: number[] }>();
  const blocks: Uint8Array[] = [];
  visitMeshArrays(value, (owner, key, { matrix, step }) => {
    const values = owner[key];
    if (!Array.isArray(values) || values.length === 0) return;
    const rows: unknown[][] = matrix ? values : [values];
    const columns = Array.isArray(rows[0]) ? rows[0].length : 0;
    if (columns === 0 || !rows.every((row) => Array.isArray(row) && row.length === columns)) return;
    const bytes = encodeBlock(rows, columns, step);
    if (!bytes) return;
    markers.set(values, { packed: [columns, rows.length, bytes.length] });
    blocks.push(bytes);
  });

  // The build runs on Node. JSON.stringify normally drops the sign of zero.
  const { rawJSON } = JSON as typeof JSON & { rawJSON: (text: string) => unknown };
  const json = new TextEncoder().encode(JSON.stringify(value, (_, entry: unknown) =>
    Array.isArray(entry) && markers.has(entry) ? markers.get(entry)
      : Object.is(entry, -0) ? rawJSON("-0") : entry));
  const output = new Uint8Array(HEADER_BYTES + json.length + blocks.reduce((sum, bytes) => sum + bytes.length, 0));
  const header = new DataView(output.buffer);
  header.setUint32(0, MAGIC);
  header.setUint8(VERSION_OFFSET, VERSION);
  header.setUint32(LENGTH_OFFSET, json.length, true);
  output.set(json, HEADER_BYTES);
  let offset = HEADER_BYTES + json.length;
  for (const bytes of blocks) {
    output.set(bytes, offset);
    offset += bytes.length;
  }
  return output;
}

function invalid(message: string): never {
  throw new Error(`Creature pack: ${message}`);
}

class MeshBlock {
  readonly columns: number;
  readonly rows: number;
  private readonly step: number;
  private readonly bytes: Uint8Array;

  constructor(columns: number, rows: number, step: number, bytes: Uint8Array) {
    this.columns = columns;
    this.rows = rows;
    this.step = step;
    this.bytes = bytes;
  }

  read(output: Float32Array | number[], unit?: number): void {
    const { bytes, columns, rows, step } = this;
    const previous = new Int32Array(rows * step);
    let offset = 0;
    for (let column = 0; column < columns; column++) {
      const lane = (column % step) * rows;
      let total = 0;
      for (let row = 0, index = column; row < rows; row++, index += columns) {
        let encoded = bytes[offset++];
        if (encoded === undefined) invalid("truncated varint");
        if (encoded >= 128) {
          encoded &= 127;
          for (let shift = 7; ; shift += 7) {
            const byte = bytes[offset++];
            if (byte === undefined) invalid("truncated varint");
            if (shift === 28 && byte > 15) invalid("varint exceeds 32 bits");
            encoded |= (byte & 127) << shift;
            if (byte < 128) break;
          }
        }
        const value = previous[lane + row] + ((encoded >>> 1) ^ -(encoded & 1));
        if (value < -INTEGER_LIMIT || value >= INTEGER_LIMIT) invalid("integer out of range");
        previous[lane + row] = value;
        if (unit === undefined) output[index] = value;
        else {
          total += value;
          output[index] = total * unit;
        }
      }
    }
    if (offset !== bytes.length) invalid("extra bytes in mesh block");
  }
}

function unpackDocument(input: ArrayBuffer | Uint8Array): unknown {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < HEADER_BYTES) invalid("truncated header");
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(0) !== MAGIC) invalid("invalid signature");
  if (header.getUint8(VERSION_OFFSET) !== VERSION) invalid("unsupported version");
  let offset = HEADER_BYTES + header.getUint32(LENGTH_OFFSET, true);
  if (offset > bytes.length) invalid("truncated JSON header");
  const document: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(HEADER_BYTES, offset)));
  visitMeshArrays(document, (owner, key, { matrix, step }) => {
    const marker = record(owner[key]);
    if (!marker || !Object.hasOwn(marker, "packed")) return;
    const dimensions = marker.packed;
    if (!Array.isArray(dimensions) || dimensions.length !== 3
      || !dimensions.every((value) => Number.isSafeInteger(value) && value > 0)) invalid("invalid mesh block dimensions");
    const [columns, rows, length] = dimensions as [number, number, number];
    if ((!matrix && rows !== 1) || columns * rows > length) invalid("invalid mesh block size");
    if (length > bytes.length - offset) invalid("truncated mesh block");
    const block = new MeshBlock(columns, rows, step, bytes.subarray(offset, offset + length));
    offset += length;
    if (matrix) owner[key] = block;
    else {
      const values = new Array<number>(columns);
      block.read(values);
      owner[key] = values;
    }
  });
  if (offset !== bytes.length) invalid("extra bytes after mesh blocks");
  return document;
}

export async function decompressCreatureAnimation(input: ArrayBuffer): Promise<Uint8Array> {
  const bytes = new Uint8Array(input);
  // An HTTP server may have already removed the gzip wrapper.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  if (typeof DecompressionStream === "function") {
    const stream = new Blob([input]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const { gunzipSync } = await import("fflate");
  return gunzipSync(bytes);
}

export async function decodeCreatureAnimation(input: ArrayBuffer) {
  return decodePackedCreature(await decompressCreatureAnimation(input));
}

export function decodePackedCreature(input: ArrayBuffer | Uint8Array) {
  return decodeCreatureData(unpackDocument(input), (value, stride, unit, path) => {
    if (!(value instanceof MeshBlock)) return;
    if (value.columns !== stride) invalid(`${path} must have ${stride} columns`);
    const positions = new Float32Array(value.rows * stride);
    value.read(positions, unit);
    return positions;
  });
}
