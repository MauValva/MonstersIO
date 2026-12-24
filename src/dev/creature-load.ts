import { Assets, type Application } from "pixi.js";
import { getCreatureAnimationPath } from "../assets";
import { decodeCreatureAnimation } from "../systems/creatures/creature-pack";
import { CreatureView, loadCreatureResource } from "../systems/creatures/creature-view";

const BENCHMARK = { maxCopies: 40, warmup: 60, samples: 300, width: 960, height: 640, dt: 1 / 60 };

export function readLoadCount(params: URLSearchParams): number | undefined {
  if (!params.has("load")) return;
  const count = Number(params.get("load"));
  if (!Number.isInteger(count) || count < 1 || count > BENCHMARK.maxCopies) {
    throw new Error(`Use load entre 1 e ${BENCHMARK.maxCopies}.`);
  }
  return count;
}

async function measureResource(bicho: string, evo: number) {
  const directory = `./assets/creatures/${bicho}`;
  const stem = `${directory}/evo${evo}`;
  const animation = getCreatureAnimationPath(stem);
  const started = performance.now();
  // Assets deduplicates the atlas request with the player's loader.
  const [resource, imageReady] = await Promise.all([
    loadCreatureResource(directory, evo),
    Assets.load(`${stem}.webp`).then(() => performance.now()),
  ]);
  const networkReady = [animation, `${stem}.json`].map((path) => {
    const entry = performance.getEntriesByName(new URL(path, location.href).href, "resource").at(-1);
    if (!entry) throw new Error(`Sem Resource Timing para ${path}`);
    return entry.startTime + entry.duration;
  });
  const loadMs = Math.max(imageReady, ...networkReady) - started;

  // Replay only the decode, outside the critical path and without timing the second fetch.
  const response = await fetch(animation, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Falha ao ler ${animation}: HTTP ${response.status}`);
  const raw = await response.arrayBuffer();
  const decodeStarted = performance.now();
  await decodeCreatureAnimation(raw);
  return { resource, loadMs, decodeMs: performance.now() - decodeStarted };
}

function statistics(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    mean: samples.reduce((sum, value) => sum + value, 0) / samples.length,
    p95: sorted[Math.ceil(0.95 * sorted.length) - 1],
  };
}

function measureFrames(app: Application, views: CreatureView[], speed: number) {
  return new Promise<{ update: number[]; render: number[] }>((resolve) => {
    const update: number[] = [];
    const render: number[] = [];
    const motion = { speed, turn: 0 };
    let frame = 0;
    function tick(): void {
      const beforeUpdate = performance.now();
      for (const view of views) view.update(BENCHMARK.dt, motion);
      const beforeRender = performance.now();
      app.render();
      const afterRender = performance.now();
      if (frame++ >= BENCHMARK.warmup) {
        update.push(beforeRender - beforeUpdate);
        render.push(afterRender - beforeRender);
      }
      if (update.length < BENCHMARK.samples) requestAnimationFrame(tick);
      else resolve({ update, render });
    }
    requestAnimationFrame(tick);
  });
}

export async function showLoad(app: Application, bicho: string, evo: number, count: number): Promise<void> {
  const status = document.createElement("p");
  app.canvas.before(status);
  status.textContent = `${bicho} · evo ${evo} · ${count} cópias · medindo…`;
  const { resource, loadMs, decodeMs } = await measureResource(bicho, evo);
  const { width, height } = BENCHMARK;
  app.renderer.resize(width, height);
  const columns = Math.ceil(Math.sqrt(count * width / height));
  const cellWidth = width / columns;
  const cellHeight = height / Math.ceil(count / columns);
  const scale = Math.min(1, Math.min(cellWidth, cellHeight) / resource.data.size);
  const views = Array.from({ length: count }, (_, index) => {
    const view = new CreatureView(resource);
    view.seek("walk", index / count, 0);
    view.container.scale.set(scale);
    view.container.position.set((index % columns + 0.5) * cellWidth, (Math.floor(index / columns) + 0.5) * cellHeight);
    app.stage.addChild(view.container);
    return view;
  });
  const frames = await measureFrames(app, views, resource.data.walk.speed ?? 120);
  const update = statistics(frames.update);
  const render = statistics(frames.render);
  const metrics = {
    loadMs: loadMs.toFixed(3), decodeMs: decodeMs.toFixed(3),
    updateMeanMs: update.mean.toFixed(3), updateP95Ms: update.p95.toFixed(3),
    renderMeanMs: render.mean.toFixed(3), renderP95Ms: render.p95.toFixed(3),
  };
  status.textContent = `${bicho} · evo ${evo} · ${count} cópias · CPU ms/quadro (média/p95): `
    + `update ${metrics.updateMeanMs}/${metrics.updateP95Ms} · render ${metrics.renderMeanMs}/${metrics.renderP95Ms} · `
    + `carga (rede + imagem) ${metrics.loadMs} ms · decode da animação (repetição) ${metrics.decodeMs} ms`;
  Object.assign(app.canvas.dataset, metrics);
}
