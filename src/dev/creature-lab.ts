import { Application, Text } from "pixi.js";
import { readLoadCount, showLoad } from "./creature-load";
import type { CreatureClipName } from "../systems/creatures/creature-data";
import { CreatureView, loadCreatureResource } from "../systems/creatures/creature-view";

const SPECIES = ["abelha", "axolote", "polvo", "sapo-dragao"] as const;
const PLAYBACK_EVOLUTIONS = [1, 10];
const MAX_EVOLUTION = 10;
const BACKGROUND = 0x7ab242;
const CIRCLE_RADIUS = 30;
const CELL_PADDING = CIRCLE_RADIUS + 12;

type LabCreature = Awaited<ReturnType<typeof loadLabCreature>>;
type Capture = {
  bicho: (typeof SPECIES)[number];
  evo: number;
  clip: CreatureClipName;
  t: number;
  turn: number;
  zoom: number;
};

function readCapture(params: URLSearchParams): Capture | undefined {
  if (!params.has("bicho")) return;
  const bicho = SPECIES.find((name) => name === params.get("bicho"));
  const evo = Number(params.get("evo") ?? "1");
  const clip = params.get("clip") ?? "idle";
  const t = Number(params.get("t") ?? "0");
  const turn = Number(params.get("turn") ?? "0");
  const zoom = Number(params.get("zoom") ?? "1");
  if (!bicho || !Number.isInteger(evo) || evo < 1 || evo > MAX_EVOLUTION || (clip !== "idle" && clip !== "walk") || !Number.isFinite(t)
    || !Number.isFinite(turn) || Math.abs(turn) > 1 || ![1, 2, 4].includes(zoom)) {
    throw new Error("Use ?bicho=abelha&evo=1&clip=idle&t=0.25&turn=0&zoom=2");
  }
  return { bicho, evo, clip, t, turn, zoom };
}

async function loadLabCreature(bicho: string, evo: number) {
  const resource = await loadCreatureResource(`./assets/creatures/${bicho}`, evo);
  return { view: new CreatureView(resource), size: resource.data.size, label: `${bicho} · evo ${evo}` };
}

function showCapture(app: Application, creature: LabCreature, capture: Capture): void {
  const { view } = creature;
  view.seek(capture.clip, capture.t, capture.turn);
  view.container.scale.set(capture.zoom);
  app.stage.addChild(view.container);
  function render(): void {
    const { innerWidth, innerHeight } = window;
    app.renderer.resize(innerWidth, innerHeight);
    view.container.position.set(innerWidth / 2, innerHeight / 2);
    app.render();
  }
  window.addEventListener("resize", render);
  render();
}

function showPlayback(app: Application, creatures: LabCreature[]): void {
  const controls = document.querySelector<HTMLFormElement>("#controls")!;
  const speed = document.querySelector<HTMLInputElement>("#speed")!;
  const turn = document.querySelector<HTMLInputElement>("#turn")!;
  const zoom = document.querySelector<HTMLSelectElement>("#zoom")!;
  const circle = document.querySelector<HTMLInputElement>("#circle")!;
  const speedValue = document.querySelector<HTMLOutputElement>("#speed-value")!;
  const turnValue = document.querySelector<HTMLOutputElement>("#turn-value")!;
  const motion = { speed: 0, turn: 0 };
  const cells = creatures.map((creature) => {
    const label = new Text({ text: creature.label, style: { fill: 0x211d2b, fontSize: 15 } });
    label.anchor.set(0.5, 0);
    app.stage.addChild(creature.view.container, label);
    return { ...creature, label, centerX: 0 };
  });
  const maxSize = Math.max(...creatures.map(({ size }) => size));
  let angle = 0;
  let scale = 1;
  let centerY = 0;

  function layout(): void {
    scale = Number(zoom.value);
    centerY = 32 + (maxSize / 2 + CELL_PADDING) * scale;
    let left = 0;
    for (const cell of cells) {
      const width = Math.ceil(Math.max(cell.label.width + 16, (cell.size + 2 * CELL_PADDING) * scale));
      cell.centerX = left + width / 2;
      cell.label.position.set(cell.centerX, 8);
      cell.view.container.scale.set(scale);
      left += width;
    }
    app.renderer.resize(left, Math.ceil(centerY * 2 - 24));
  }

  speed.oninput = () => { motion.speed = speed.valueAsNumber; speedValue.value = speed.value; };
  turn.oninput = () => { motion.turn = turn.valueAsNumber; turnValue.value = turn.value; };
  zoom.onchange = layout;
  controls.hidden = false;
  layout();

  app.ticker.add((ticker) => {
    const dt = ticker.deltaMS / 1000;
    const movingInCircle = circle.checked;
    if (movingInCircle) angle = (angle + dt * motion.speed / CIRCLE_RADIUS) % (2 * Math.PI);
    const offsetX = movingInCircle ? Math.sin(angle) * CIRCLE_RADIUS * scale : 0;
    const offsetY = movingInCircle ? -Math.cos(angle) * CIRCLE_RADIUS * scale : 0;
    for (const cell of cells) {
      cell.view.container.position.set(cell.centerX + offsetX, centerY + offsetY);
      // From the top of the circle the tangent points right, while the artwork points up.
      cell.view.container.rotation = movingInCircle ? angle + Math.PI / 2 : 0;
      cell.view.update(dt, motion);
    }
  });
  app.start();
}

async function main(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const capture = readCapture(params);
  const count = readLoadCount(params);
  if (count !== undefined && !capture) throw new Error("Informe o bicho no modo de carga.");
  const app = new Application();
  await app.init({ autoStart: false, background: BACKGROUND, preference: "webgl", antialias: false });
  document.querySelector("#stage")!.append(app.canvas);
  if (capture && count !== undefined) {
    await showLoad(app, capture.bicho, capture.evo, count);
  } else if (capture) {
    showCapture(app, await loadLabCreature(capture.bicho, capture.evo), capture);
  } else {
    const creatures = await Promise.all(SPECIES.flatMap((bicho) =>
      PLAYBACK_EVOLUTIONS.map((evo) => loadLabCreature(bicho, evo))));
    showPlayback(app, creatures);
  }
  app.canvas.dataset.ready = "true";
}

main().catch((error: unknown) => {
  console.error(error);
  const message = document.querySelector<HTMLParagraphElement>("#error")!;
  message.textContent = String(error);
  message.hidden = false;
});

