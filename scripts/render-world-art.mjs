// Renders a world's SVG scenery into the WebP files the game loads, and keeps
// a copy of the SVG sources in art/. Usage:
//   node scripts/render-world-art.mjs <source folder> <world>
import path from "node:path";
import { copyFile, mkdir, readFile, readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WORLD_FOLDERS = {
  grass: "GrassWorld/v3",
};
const WEBP = { quality: 88, alphaQuality: 95, effort: 6 };
// Pixels per world unit. The repeating ground is large, so it stays at 1x.
const TILE_SCALE = 1;
const PIECE_SCALE = 1.5;
const SHADOW_SCALE = 1;
const TILES = new Set(["chao", "fora"]);
const REQUIRED = ["chao", "fora", "borda-1", "borda-2", "canto", "esconderijo", "ninho", "portal"];
// Pieces that stand on the ground and cast a shadow.
const CASTS_SHADOW = /^(esconderijo|ninho|portal|enfeite-.+)$/;
// Pieces split in two, so actors can pass between the parts.
const SPLIT_LAYERS = { esconderijo: ["base", "copa"] };

const [sourceArgument, world] = process.argv.slice(2);
if (!sourceArgument || !Object.hasOwn(WORLD_FOLDERS, world ?? "")) {
  throw new Error(
    `Usage: node scripts/render-world-art.mjs <source folder> <${Object.keys(WORLD_FOLDERS).join("|")}>`,
  );
}
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.resolve(sourceArgument);
const output = path.join(projectRoot, "public/assets/Arts/Environment", WORLD_FOLDERS[world]);
const archive = path.join(projectRoot, "art", WORLD_FOLDERS[world]);

/** The renderer does not read CSS variables, so their values are written in place. */
function inlineVariables(svg, name) {
  let inlined = svg;
  for (const [, variable, value] of svg.matchAll(/--([\w-]+):\s*([^;}]+)[;}]/g)) {
    inlined = inlined.replaceAll(`var(--${variable})`, value.trim());
  }
  if (inlined.includes("var(--")) throw new Error(`${name}: CSS variable without a value`);
  return inlined;
}

function hideGroup(svg, id, name) {
  const hidden = svg.replace(new RegExp(`(<g\\b[^>]*\\bid="${id}")`), '$1 display="none"');
  if (hidden === svg) throw new Error(`${name}: group "${id}" not found`);
  return hidden;
}

function render(svg, name, scale) {
  const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1].split(/[\s,]+/).map(Number);
  if (viewBox?.length !== 4) throw new Error(`${name}: viewBox not found`);
  const width = Math.round(viewBox[2] * scale);
  const height = Math.round(viewBox[3] * scale);
  const sized = svg.replace(/<svg\b[^>]*>/, (tag) =>
    `${tag.replace(/\s(width|height|preserveAspectRatio)="[^"]*"/g, "").slice(0, -1)} width="${width}" height="${height}" preserveAspectRatio="none">`);
  return sharp(Buffer.from(sized)).ensureAlpha();
}

async function save(image, fileName) {
  const file = path.join(output, `${fileName}.webp`);
  const { width, height } = await image.webp(WEBP).toFile(file);
  const { size } = await stat(file);
  console.log(`${fileName}.webp ${width}x${height} ${(size / 1024).toFixed(1)} KB`);
  return size;
}

async function silhouette(svg, name) {
  const { data, info } = await render(svg, name, SHADOW_SCALE).raw().toBuffer({ resolveWithObject: true });
  for (let index = 0; index < data.length; index += 4) data.fill(255, index, index + 3);
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
}

const names = (await readdir(source))
  .filter((file) => file.endsWith(".svg"))
  .map((file) => path.basename(file, ".svg"));
const missing = REQUIRED.filter((name) => !names.includes(name));
if (missing.length > 0) throw new Error(`Missing in ${source}: ${missing.join(", ")}`);

await mkdir(output, { recursive: true });
await mkdir(archive, { recursive: true });
let total = 0;
for (const name of names) {
  const file = path.join(source, `${name}.svg`);
  const archived = path.join(archive, `${name}.svg`);
  if (file !== archived) await copyFile(file, archived);
  const svg = inlineVariables(await readFile(file, "utf8"), name);
  const scale = TILES.has(name) ? TILE_SCALE : PIECE_SCALE;
  const layers = SPLIT_LAYERS[name];
  if (layers) {
    for (const layer of layers) {
      const visible = layers
        .filter((other) => other !== layer)
        .reduce((result, other) => hideGroup(result, other, name), svg);
      total += await save(render(visible, name, scale), `${name}-${layer}`);
    }
  } else {
    total += await save(render(svg, name, scale), name);
  }
  if (CASTS_SHADOW.test(name)) total += await save(await silhouette(svg, name), `${name}-sombra`);
}
console.log(`Total: ${(total / 1024).toFixed(0)} KB in ${output}`);
