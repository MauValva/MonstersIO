import { Container, Sprite, Texture, TilingSprite } from "pixi.js";
import { PLAYABLE_BOUNDS, WORLD } from "../config/game-config";
import type { Point } from "../game/types";
import type { ScatteredItem } from "./scatter";
import type { Bush } from "./world-scene";

/** Side of one border piece, in world units. */
const PIECE_SIZE = 304;
/**
 * The drawn map is a whole number of pieces, so its edge sits 22 to 37 units
 * outside PLAYABLE_BOUNDS. The gameplay limits do not change.
 */
const MAP_COLUMNS = 19;
const MAP_ROWS = 26;
export const SHADOW_COLOR = 0x0b3a3c;
export const SHADOW_ALPHA = 0.55;
/** How far a shadow falls below its object, in world units. */
export const SHADOW_DROP = {
  hideout: 17,
  ornament: 11,
  nest: 11,
  /** Sign, mine, mine warning and upgrade base. */
  object: 11,
  portal: 18,
  egg: 7,
  /** From the first to the last evolution: a bigger creature is higher. */
  creature: { first: 8, last: 14 },
};
/** Scenery images hold 1.5 pixels per world unit. */
export const IMAGE_SCALE = 1.5;

const HIDEOUT_ANCHOR = { x: 0.5, y: 0.88 };
const HIDEOUT_SIZE_MULTIPLIER = 1.15;

const mapCenter = {
  x: (PLAYABLE_BOUNDS.left + PLAYABLE_BOUNDS.right) / 2,
  y: (PLAYABLE_BOUNDS.top + PLAYABLE_BOUNDS.bottom) / 2,
};
export const DRAWN_MAP = {
  left: mapCenter.x - (MAP_COLUMNS * PIECE_SIZE) / 2,
  right: mapCenter.x + (MAP_COLUMNS * PIECE_SIZE) / 2,
  top: mapCenter.y - (MAP_ROWS * PIECE_SIZE) / 2,
  bottom: mapCenter.y + (MAP_ROWS * PIECE_SIZE) / 2,
};

export type GroundTextures = {
  ground: Texture;
  outside: Texture;
  /** Alternating border pieces, drawn as the right side of the map. */
  borders: readonly Texture[];
  /** Drawn as the bottom right corner. */
  corner: Texture;
};

export type HideoutTextures = { base: Texture; cover: Texture; shadow: Texture };

export type FixedShadowStyle = { color: number; alpha: number };

function createShadow(texture: Texture, style: FixedShadowStyle) {
  const shadow = new Sprite(texture);
  shadow.tint = style.color;
  shadow.alpha = style.alpha;
  return shadow;
}

export function drawGround(layer: Container, textures: GroundTextures) {
  const outside = new TilingSprite({
    texture: textures.outside,
    width: WORLD.width,
    height: WORLD.bottom - WORLD.top,
  });
  outside.position.set(0, WORLD.top);
  const ground = new TilingSprite({
    texture: textures.ground,
    width: MAP_COLUMNS * PIECE_SIZE,
    height: MAP_ROWS * PIECE_SIZE,
  });
  ground.position.set(DRAWN_MAP.left, DRAWN_MAP.top);
  layer.addChild(outside, ground);

  const place = (texture: Texture, x: number, y: number, quarterTurns: number) => {
    const piece = new Sprite(texture);
    piece.anchor.set(0.5);
    piece.position.set(x, y);
    piece.setSize(PIECE_SIZE);
    piece.rotation = (quarterTurns * Math.PI) / 2;
    layer.addChild(piece);
  };
  const { left, right, top, bottom } = DRAWN_MAP;
  const border = (index: number) => textures.borders[index % textures.borders.length];
  for (let index = 1; index < MAP_ROWS; index += 1) {
    place(border(index), right, top + index * PIECE_SIZE, 0);
    place(border(index + 1), left, top + index * PIECE_SIZE, 2);
  }
  for (let index = 1; index < MAP_COLUMNS; index += 1) {
    place(border(index), left + index * PIECE_SIZE, bottom, 1);
    place(border(index + 1), left + index * PIECE_SIZE, top, 3);
  }
  place(textures.corner, right, bottom, 0);
  place(textures.corner, left, bottom, 1);
  place(textures.corner, left, top, 2);
  place(textures.corner, right, top, 3);
}

/** Flat marks on the floor (no shadow) or standing ornaments (with shadow). */
export function drawScatteredItems(
  layer: Container,
  items: readonly ScatteredItem[],
  textures: Readonly<Record<string, Texture>>,
  shadows?: { layer: Container; textures: Readonly<Record<string, Texture>>; style: FixedShadowStyle },
) {
  for (const item of items) {
    const direction = item.mirrored ? -1 : 1;
    const sprite = new Sprite(textures[item.kind]);
    sprite.anchor.set(0.5);
    sprite.position.set(item.x, item.y);
    sprite.scale.set(direction / IMAGE_SCALE, 1 / IMAGE_SCALE);
    layer.addChild(sprite);
    if (!shadows) continue;
    const shadow = createShadow(shadows.textures[item.kind], shadows.style);
    shadow.anchor.set(0.5);
    shadow.position.set(item.x, item.y + SHADOW_DROP.ornament);
    shadow.scale.x = direction;
    shadows.layer.addChild(shadow);
  }
}

/**
 * Hideouts split in a base under the actors and a cover over them. They exist
 * before their images load, because gameplay reads their position and size.
 */
export function createLayeredHideouts(
  layers: { shadows: Container; bases: Container; covers: Container },
  positions: readonly Point[],
  /** Height divided by width of the art. */
  proportion: number,
  shadowStyle: FixedShadowStyle,
  coverProportion?: number,
) {
  const hideouts = positions.map(({ x, y }) => {
    const sizeVariation = 0.82 + Math.random() * 0.36;
    const width = (150 + Math.random() * 45) * sizeVariation * HIDEOUT_SIZE_MULTIPLIER;
    const height = width * proportion;
    // Keep the legacy hit area even when the new art has different proportions.
    const coveredWidth = coverProportion === undefined
      ? width
      : Math.min(width, (140 + Math.random() * 55) * sizeVariation *
        HIDEOUT_SIZE_MULTIPLIER / coverProportion);
    const flipX = Math.random() < 0.5 ? 1 : -1;
    const shadow = createShadow(Texture.EMPTY, shadowStyle);
    const base = new Sprite(Texture.EMPTY);
    const cover = new Sprite(Texture.EMPTY);
    for (const sprite of [shadow, base, cover]) {
      sprite.anchor.set(HIDEOUT_ANCHOR.x, HIDEOUT_ANCHOR.y);
      sprite.position.set(x, y);
    }
    shadow.position.y += SHADOW_DROP.hideout;
    layers.shadows.addChild(shadow);
    layers.bases.addChild(base);
    layers.covers.addChild(cover);
    const bush: Bush = {
      sprites: [base, cover],
      shadow, x, y, flipX,
      width: coveredWidth,
      height: coverProportion === undefined ? height : coveredWidth * coverProportion,
      visualSize: { width, height },
    };
    return { bush, shadow, base, cover };
  });
  const setTextures = (textures: HideoutTextures) => {
    for (const { shadow, base, cover } of hideouts) {
      shadow.texture = textures.shadow;
      base.texture = textures.base;
      cover.texture = textures.cover;
    }
  };
  return { bushes: hideouts.map(({ bush }) => bush), setTextures };
}
