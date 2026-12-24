import { Application, Assets, TilingSprite } from "pixi.js";
import { CREATURE_MENU_POSES, GRASS_WORLD_SCENERY_ASSETS } from "../assets";
import type { Creature } from "../config/world-creatures";
import { openCreatureMenu, preloadCreatureMenu } from "../ui/creature-menu";

async function main() {
  const params = new URLSearchParams(location.search);
  const names = (params.get("bichos") ?? "abelha,leao,rinoceronte").split(",");
  const creatures = names.filter((name): name is Creature => Object.hasOwn(CREATURE_MENU_POSES, name));
  if (creatures.length !== 3 || new Set(creatures).size !== 3) throw new Error("Informe três bichos distintos.");
  const app = new Application();
  await app.init({ resizeTo: window, autoDensity: true, resolution: devicePixelRatio, preference: "webgl" });
  document.querySelector("#stage")!.append(app.canvas);
  const [texture, resources] = await Promise.all([
    Assets.load(GRASS_WORLD_SCENERY_ASSETS.chao),
    preloadCreatureMenu([creatures[0], creatures[1], creatures[2]]),
  ]);
  const ground = new TilingSprite({ texture });
  app.stage.addChild(ground);
  app.ticker.add(() => {
    ground.width = app.screen.width;
    ground.height = app.screen.height;
  });
  openCreatureMenu(app, resources, () => ({ x: app.screen.width / 2, y: app.screen.height / 2 }),
    (name) => { app.canvas.dataset.chosen = name; });
  app.canvas.dataset.ready = "true";
}

main().catch(console.error);
