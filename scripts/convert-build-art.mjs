import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import sharp from "sharp";

const publicRoot = new URL("../public/", import.meta.url);
const losslessOptions = { lossless: true, effort: 6, exact: true };
// Quality per sheet, approved by the art director at on-screen size. Alpha stays lossless.
const LOSSY_SHEET_QUALITY = {
  "assets/Arts/UI/UI_Evolution.png": 90,
  "assets/Arts/UI/UI_Upgrades.png": 95,
  "assets/Arts/UI/UI_HUD.png": 90,
  "assets/Arts/Eggs/Features.png": 80,
  "assets/Optimized/spr_Eggs.png": 80,
  "assets/Optimized/UpgradeBase.png": 80,
};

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

function hasSameAlpha(before, after) {
  for (let index = 3; index < before.length; index += 4) {
    if (before[index] !== after[index]) return false;
  }
  return true;
}

async function convertAsset(path, extension) {
  const pngPath = path.replace(/\.(png|webp)$/, ".png");
  const png = await readPng(pngPath, extension);
  if (!png) return null;

  const quality = LOSSY_SHEET_QUALITY[pngPath.replace(/^\.\//, "")];
  const encodeOptions = quality
    ? { quality, alphaQuality: 100, smartSubsample: true, effort: 6 }
    : losslessOptions;
  const webp = await sharp(png).webp(encodeOptions).toBuffer();
  const [before, after] = await Promise.all([decodeRgba(png), decodeRgba(webp)]);
  assert.ok(
    before.info.width === after.info.width
      && before.info.height === after.info.height
      && before.info.channels === 4 && after.info.channels === 4
      && (quality ? hasSameAlpha(before.data, after.data) : before.data.equals(after.data)),
    (quality ? "Transparência" : "RGBA") + " diferente após converter " + pngPath,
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
    if (extension !== ".png" && extension !== ".webp") continue;
    const sizes = await convertAsset(path, extension);
    if (!sizes) continue;
    count++;
    before += sizes.before;
    after += sizes.after;
  }
  console.log(count + " imagens conferidas: " + before + " bytes PNG → " + after + " bytes WebP");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
