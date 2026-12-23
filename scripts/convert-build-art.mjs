import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import sharp from "sharp";

const publicRoot = new URL("../public/", import.meta.url);
const encodeOptions = { lossless: true, effort: 6, exact: true };

async function readPng(path, extension) {
  try {
    return await readFile(new URL(path, publicRoot));
  } catch (error) {
    // Native WebP assets in the build need no conversion.
    if (extension === ".webp" && error.code === "ENOENT") return null;
    throw error;
  }
}

function decodeRgba(image) {
  return sharp(image).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

async function convertAsset(path, extension) {
  const pngPath = path.replace(/\.(png|webp)$/, ".png");
  const png = await readPng(pngPath, extension);
  if (!png) return null;

  const webp = await sharp(png).webp(encodeOptions).toBuffer();
  const [before, after] = await Promise.all([decodeRgba(png), decodeRgba(webp)]);
  assert.ok(
    before.info.width === after.info.width
      && before.info.height === after.info.height
      && before.info.channels === 4 && after.info.channels === 4
      && before.data.equals(after.data),
    "RGBA diferente após converter " + pngPath,
  );

  await writeFile(new URL(pngPath.replace(/\.png$/, ".webp"), publicRoot), webp);
  return { before: png.length, after: webp.length };
}

async function buildPaths() {
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (context.parentURL?.endsWith(".ts") && specifier.startsWith(".") && !extname(specifier)) {
        return nextResolve(specifier + ".ts", context);
      }
      return nextResolve(specifier, context);
    },
  });
  try {
    const { BUILD_ASSET_PATHS } = await import("../vite.config.ts");
    return BUILD_ASSET_PATHS;
  } finally {
    hooks.deregister();
  }
}

async function main() {
  let count = 0;
  let before = 0;
  let after = 0;
  for (const path of new Set(await buildPaths())) {
    const extension = extname(path);
    if ((extension !== ".png" && extension !== ".webp") || /\/Player_EvoMonster\.(png|webp)$/.test(path)) {
      continue;
    }
    const sizes = await convertAsset(path, extension);
    if (!sizes) continue;
    count++;
    before += sizes.before;
    after += sizes.after;
  }
  console.log(count + " imagens com RGBA idêntico: " + before + " bytes PNG → " + after + " bytes WebP");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
