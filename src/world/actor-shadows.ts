import { Color, ColorMatrixFilter, Container, Matrix, Sprite, type ColorMatrix } from "pixi.js";
import { SHADOW_ALPHA, SHADOW_COLOR } from "./world-scenery";

export type ShadowCaster = {
  sprite: Sprite;
  /** How far the shadow falls below the sprite, in world units. */
  drop: number;
};

export type PosedShadowCaster = {
  source: Container;
  shadow: Container;
  drop: number;
};

/** Paints everything in one color, so overlapping shadows do not get darker. */
function createShadowFilter() {
  const [red, green, blue] = new Color(SHADOW_COLOR).toArray();
  const filter = new ColorMatrixFilter();
  const matrix: ColorMatrix = [
    0, 0, 0, 0, red,
    0, 0, 0, 0, green,
    0, 0, 0, 0, blue,
    0, 0, 0, SHADOW_ALPHA, 0,
  ];
  filter.matrix = matrix;
  return filter;
}

/** Ground shadows that follow moving sprites, whatever container they are in. */
export function createActorShadows(world: Container) {
  const layer = new Container();
  layer.filters = [createShadowFilter()];
  const posedLayer = layer.addChild(new Container());
  const shadows: Sprite[] = [];
  const matrix = new Matrix();

  /** Places the shadow under its caster; false when the caster is not on show. */
  function follow(shadow: Container, source: Container, drop: number) {
    matrix.identity();
    let alpha = 1;
    for (let node: Container | null = source; node !== world; node = node.parent) {
      if (!node?.visible) return false;
      node.updateLocalTransform();
      matrix.prepend(node.localTransform);
      alpha *= node.alpha;
    }
    matrix.translate(0, drop);
    shadow.setFromMatrix(matrix);
    shadow.alpha = alpha;
    return true;
  }

  function update(casters: readonly ShadowCaster[], posed: readonly PosedShadowCaster[] = []) {
    let used = 0;
    for (const { sprite, drop } of casters) {
      const shadow = shadows[used] ??= layer.addChild(new Sprite());
      if (!follow(shadow, sprite, drop)) continue;
      shadow.texture = sprite.texture;
      shadow.anchor.copyFrom(sprite.anchor);
      used += 1;
    }
    for (const shadow of posedLayer.children) shadow.visible = false;
    for (const { source, shadow, drop } of posed) {
      if (!follow(shadow, source, drop)) continue;
      if (shadow.parent !== posedLayer) posedLayer.addChild(shadow);
      shadow.visible = true;
    }
    for (let i = posedLayer.children.length - 1; i >= 0; i -= 1) {
      if (!posedLayer.children[i].visible) posedLayer.removeChildAt(i);
    }
    shadows.forEach((shadow, index) => {
      shadow.visible = index < used;
    });
    layer.visible = used > 0 || posedLayer.children.length > 0;
  }

  return { layer, update };
}
