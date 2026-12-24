import { Application, Container, Graphics, Sprite, Texture, Ticker } from "pixi.js";
import { CREATURE_MENU_POSES, CREATURE_MENU_SHELLS } from "../assets";
import type { Creature } from "../config/world-creatures";

const menu = {
  width: 200, height: 240, top: 40, bottom: 10, maxScale: 1.7,
  margin: 12, horizontalPadding: 40, gap: 0.09, minGap: 8,
  veil: 0x071a33, opacity: 0.62, fade: 120,
  area: 9400, maxHeight: 125, center: 143, shadow: 6, shadowColor: "#6fb3a3",
  entry: 240, stagger: 60, start: 0.6, overshoot: 1.04, settle: 0.75,
  lock: 400, highlight: 100, lift: 8, open: 17, bob: 3, cycle: 800,
  press: 60, shrink: 0.94, flight: 350, jump: 80,
};

type Trio = readonly [Creature, Creature, Creature];
type Point = { x: number; y: number };
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const fullHeight = menu.height + menu.top + menu.bottom;

async function load(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}

async function loadPose(name: Creature) {
  const image = new Image();
  image.src = CREATURE_MENU_POSES[name];
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, image.width, image.height).data;
  let area = 0;
  for (let index = 3; index < pixels.length; index += 4) if (pixels[index]) area++;
  if (!area) throw new Error(`Pose vazia: ${name}`);
  const scale = Math.min(Math.sqrt(menu.area / area), menu.maxHeight / image.height);
  return { name, image, scale };
}

async function loadShell(path: string) {
  const svg = new DOMParser().parseFromString(await (await load(path)).text(), "image/svg+xml");
  const lid = svg.querySelector("#tampa")!;
  const windowPath = new Path2D(svg.querySelector("#janela path")!.getAttribute("d")!);
  const offset = svg.querySelector("#cartao")!.getAttribute("transform");
  lid.remove();
  const body = svg.documentElement.outerHTML;
  svg.querySelectorAll("g").forEach((group) => group.remove());
  lid.removeAttribute("transform");
  svg.documentElement.append(lid);
  return { body, lid: svg.documentElement.outerHTML, windowPath, shift: Number(offset?.match(/-?\d+/)?.[0] ?? 0) };
}

export async function preloadCreatureMenu(creatures: Trio) {
  const [shells, poses] = await Promise.all([
    Promise.all(CREATURE_MENU_SHELLS.map(loadShell)),
    Promise.all(creatures.map(loadPose)),
  ]);
  return { shells, poses };
}

type Resources = Awaited<ReturnType<typeof preloadCreatureMenu>>;

function raster(svg: string, density: number) {
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace(
    "<svg ", `<svg width="${Math.ceil(menu.width * density)}" height="${Math.ceil(fullHeight * density)}" `,
  ));
  return image;
}

function makeCard(pose: Resources["poses"][number], windowPath: Path2D) {
  const root = new Container();
  const body = new Sprite();
  const lid = new Sprite();
  const animal = new Sprite(Texture.from(pose.image));
  animal.anchor.set(0.5);
  const canvas = document.createElement("canvas");
  canvas.width = menu.width;
  canvas.height = menu.height;
  const context = canvas.getContext("2d")!;
  context.clip(windowPath);
  const width = pose.image.width * pose.scale;
  const height = pose.image.height * pose.scale;
  context.drawImage(pose.image, (menu.width - width) / 2, menu.center + menu.shadow - height / 2, width, height);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = menu.shadowColor;
  context.fillRect(0, 0, menu.width, menu.height);
  const shadow = new Sprite(Texture.from(canvas));
  root.addChild(body, shadow, animal, lid);
  root.pivot.set(menu.width / 2, menu.height);
  return { root, body, lid, shadow, animal, pose, focus: 0 };
}

function entry(time: number) {
  const progress = clamp(time / menu.entry);
  return progress < menu.settle
    ? menu.start + (menu.overshoot - menu.start) * (1 - (1 - progress / menu.settle) ** 2)
    : 1 + (menu.overshoot - 1) * (1 - progress) / (1 - menu.settle);
}

export function openCreatureMenu(
  app: Application, resources: Resources, destination: () => Point, onChoice: (creature: Creature) => void,
  pointer?: Point,
) {
  const layer = new Container();
  const veil = new Graphics();
  layer.addChild(veil);
  const cards = resources.poses.map((pose) => makeCard(pose, resources.shells[0].windowPath));
  for (const card of cards) layer.addChild(card.root);
  app.stage.addChild(layer);
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  let selected = -1;
  let focus = pointer ? -1 : matchMedia("(hover: hover)").matches ? 1 : -1;
  let elapsed = 0;
  let chosenAt = 0;
  let scale = 0;
  let density = 0;
  let textures: Texture[] = [];
  let width = 0;
  let height = 0;
  let generation = 0;

  function hit(point: Point) {
    return cards.findIndex(({ root }) => Math.abs(point.x - root.x) <= menu.width * scale / 2
      && point.y <= root.y && point.y >= root.y - menu.height * scale);
  }

  function choose(index: number) {
    if (index < 0 || selected >= 0 || elapsed < menu.lock) return;
    selected = index;
    chosenAt = elapsed;
    layer.addChild(cards[index].root);
  }

  function key(event: KeyboardEvent) {
    event.stopImmediatePropagation();
    if (!["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "Enter", "NumpadEnter", "Space"].includes(event.code)) return;
    event.preventDefault();
    if (event.type !== "keydown" || event.repeat || elapsed < menu.lock || selected >= 0) return;
    const direction = ["ArrowLeft", "KeyA"].includes(event.code) ? -1
      : ["ArrowRight", "KeyD"].includes(event.code) ? 1 : 0;
    pointer = undefined;
    if (direction) focus = ((focus < 0 ? 1 : focus) + direction + cards.length) % cards.length;
    if (["Enter", "NumpadEnter", "Space"].includes(event.code)) choose(focus < 0 ? 1 : focus);
  }

  function input(event: PointerEvent) {
    event.stopImmediatePropagation();
    if (selected >= 0) return;
    if (event.pointerType === "mouse") {
      pointer = { x: event.clientX, y: event.clientY };
      focus = hit(pointer);
    } else {
      pointer = undefined;
      focus = -1;
    }
    if (event.type === "pointerdown" && event.button === 0) choose(hit({ x: event.clientX, y: event.clientY }));
  }

  async function redraw() {
    const version = ++generation;
    const images = resources.shells.flatMap(({ body, lid }) => [raster(body, density), raster(lid, density)]);
    await Promise.all(images.map((image) => image.decode()));
    if (version !== generation) return;
    const previous = textures;
    textures = images.map((image) => Texture.from(image));
    previous.forEach((texture) => texture.destroy(true));
  }

  function layout() {
    const screen = app.screen;
    const nextScale = Math.floor(menu.width * Math.min(menu.maxScale,
      (screen.width - menu.horizontalPadding) / (menu.width * cards.length),
      (screen.height - 2 * menu.margin) / fullHeight)) / menu.width;
    const nextDensity = nextScale * app.renderer.resolution;
    if (screen.width === width && screen.height === height && nextDensity === density) return;
    width = screen.width;
    height = screen.height;
    scale = nextScale;
    const gap = Math.max(menu.minGap, Math.round(menu.width * scale * menu.gap));
    const base = Math.max(height / 2 + menu.height * scale / 2, menu.margin + (menu.height + menu.top) * scale);
    cards.forEach(({ root }, index) => root.position.set(width / 2 + (index - 1) * (menu.width * scale + gap), base));
    veil.clear().rect(0, 0, width, height).fill(menu.veil);
    if (pointer) focus = hit(pointer);
    if (density !== nextDensity) {
      density = nextDensity;
      redraw().catch(console.error);
    }
  }

  function animate(delta: number) {
    const press = clamp((elapsed - chosenAt) / menu.press);
    const flight = clamp((elapsed - chosenAt - menu.press) / menu.flight);
    cards.forEach((card, index) => {
      const chosen = selected === index;
      const active = selected < 0 && index === focus;
      const target = active ? 1 : 0;
      card.focus += Math.sign(target - card.focus) * Math.min(Math.abs(target - card.focus), delta / menu.highlight);
      const state = chosen ? 2 : card.focus > 0 ? 1 : 0;
      const factor = entry(elapsed - menu.stagger * index) * (selected < 0 || chosen ? 1 : 1 - flight);
      card.root.scale.set(scale * factor);
      card.root.visible = factor > 0 && textures.length > 0;
      if (!card.root.visible) return;
      card.body.texture = textures[state * 2];
      card.lid.texture = textures[state * 2 + 1];
      for (const sprite of [card.body, card.lid]) {
        sprite.width = menu.width;
        sprite.height = fullHeight;
      }
      const { shift } = resources.shells[state];
      const y = chosen ? shift * press : -menu.lift * card.focus;
      card.body.y = -menu.top + y - shift;
      card.lid.y = -menu.top + y - card.focus * (menu.open + menu.bob * Math.sin(elapsed * Math.PI * 2 / menu.cycle))
        - (chosen ? menu.jump * flight : 0);
      card.shadow.y = y;
      card.shadow.alpha = chosen ? 1 - flight : 1;
      card.animal.position.set(menu.width / 2, menu.center + y);
      card.animal.scale.set(card.pose.scale * (chosen ? 1 - (1 - menu.shrink) * press : 1));
      if (chosen) {
        const point = destination();
        card.animal.x += (point.x - card.root.x) * flight / scale;
        card.animal.y += (point.y - card.root.y + (menu.height - card.animal.y) * scale) * flight / scale;
        card.body.alpha = card.lid.alpha = 1 - flight;
      }
    });
    veil.alpha = menu.opacity * clamp(elapsed / menu.fade) * (selected < 0 ? 1 : 1 - flight);
    if (selected >= 0 && flight === 1) finish();
  }

  function finish() {
    generation++;
    listeners.abort();
    app.ticker.remove(update);

    textures.forEach((texture) => texture.destroy(true));
    for (const card of cards) {
      card.animal.texture.destroy(true);
      card.shadow.texture.destroy(true);
    }
    layer.destroy({ children: true });
    onChoice(cards[selected].pose.name);
  }

  function update(ticker: Ticker) {
    layout();
    if (!textures.length) return;
    elapsed += ticker.elapsedMS;
    animate(ticker.elapsedMS);
  }

  layout();
  for (const type of ["keydown", "keyup", "keypress"] as const) window.addEventListener(type, key, options);
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const) {
    window.addEventListener(type, input, options);
  }
  app.ticker.add(update);
}
