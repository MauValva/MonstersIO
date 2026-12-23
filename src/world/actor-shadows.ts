import { Color, ColorMatrixFilter, Container, Matrix, Sprite, type ColorMatrix } from "pixi.js";
import { SHADOW_ALPHA, SHADOW_COLOR, type FixedShadowStyle } from "./world-scenery";

export type ShadowCaster = {
  sprite: Sprite;
  /** How far the shadow falls below the sprite, in world units. */
  drop: number;
};

/** Paints everything in one color, so overlapping shadows do not get darker. */
function shadowMatrix({ color, alpha }: FixedShadowStyle): ColorMatrix {
  const [red, green, blue] = new Color(color).toArray();
  return [
    0, 0, 0, 0, red,
    0, 0, 0, 0, green,
    0, 0, 0, 0, blue,
    0, 0, 0, alpha, 0,
  ];
}

/** Ground shadows that follow moving sprites, whatever container they are in. */
export function createActorShadows(
  world: Container,
  style: FixedShadowStyle = { color: SHADOW_COLOR, alpha: SHADOW_ALPHA },
) {
  const layer = new Container();
  const filter = new ColorMatrixFilter();
  const setStyle = (next: FixedShadowStyle = style) => { filter.matrix = shadowMatrix(next); };
  setStyle(style);
  layer.filters = [filter];
  const shadows: Sprite[] = [];
  const matrix = new Matrix();

  /** Places the shadow under its caster; false when the caster is not on show. */
  function follow(shadow: Sprite, { sprite, drop }: ShadowCaster) {
    matrix.identity();
    let alpha = 1;
    for (let node: Container | null = sprite; node !== world; node = node.parent) {
      if (!node?.visible) return false;
      node.updateLocalTransform();
      matrix.prepend(node.localTransform);
      alpha *= node.alpha;
    }
    matrix.translate(0, drop);
    shadow.texture = sprite.texture;
    shadow.anchor.copyFrom(sprite.anchor);
    shadow.setFromMatrix(matrix);
    shadow.alpha = alpha;
    return true;
  }

  function update(casters: readonly ShadowCaster[]) {
    let used = 0;
    for (const caster of casters) {
      shadows[used] ??= layer.addChild(new Sprite());
      if (follow(shadows[used], caster)) used += 1;
    }
    shadows.forEach((shadow, index) => {
      shadow.visible = index < used;
    });
    layer.visible = used > 0;
  }

  return { layer, update, setStyle };
}
