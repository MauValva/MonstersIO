// Usage: npm run test:evolution-jump -- [build folder] [capture folder]
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFile, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const root = path.resolve(process.argv[2] ?? "dist");
const captures = process.argv[3];
if (captures) mkdirSync(captures, { recursive: true });
const chromePath = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const cases = [
  { stageIndex: 1, target: 2, delivered: 15, carried: 1 },
  { stageIndex: 1, target: 3, delivered: 15, carried: 15, delay: true },
  // The nest already shows the next pose when the delivery jumps past it.
  { stageIndex: 5, target: 9, delivered: 69, carried: 119, previewed: 7 },
];
const save = ({ stageIndex, delivered, carried }) => JSON.stringify({
  version: 1,
  activeWorld: "grass-world",
  completedWorlds: [],
  worlds: {
    "grass-world": {
      delivered, globalDelivered: delivered, stageIndex, progressionState: "EVOLVING",
      player: { x: 3000, y: 3500 }, carried, playerCollected: 16, currency: 0, upgradePoints: 0,
      upgrades: { speed: 280, pickupRadius: 92 },
    },
  },
});

// The application hook lets the probe track which atlas was baked into each
// offscreen pose. Read the actual scene sprites, never the preview or player.
function installProbe(previewed) {
  const poses = new WeakMap();
  function atlas(node) {
    const label = node.texture?.source.label ?? "";
    const match = label.match(/\/abelha\/evo(\d+)\.webp$/);
    return match ? Number(match[1]) : node.children.map(atlas).find(Boolean);
  }
  globalThis.__PIXI_APP_INIT__ = (app) => {
    const render = app.renderer.render.bind(app.renderer);
    const start = app.ticker.start.bind(app.ticker);
    if (previewed) {
      app.ticker.stop();
      app.ticker.start = () => {};
    }
    app.renderer.render = (options) => {
      if (options.target) {
        const evolution = atlas(options.container);
        if (evolution) poses.set(options.target.source, evolution);
        if (previewed && evolution === previewed) {
          app.ticker.start = start;
          setTimeout(start); // After the nest takes the pose.
        }
      }
      return render(options);
    };
    globalThis.waitForEvolution = (reveal) => new Promise((resolve, reject) => {
      const deadline = performance.now() + 45000;
      function inspect() {
        const children = app.stage.children;
        const overlay = children.findIndex((child) =>
          child.visible && child.eventMode === "static" && child.cursor === "pointer" &&
          children[children.indexOf(child) + 1]?.children.length === 7);
        if (overlay >= 0) {
          const scene = children[overlay + 1];
          const monsters = scene.children[3].children[0];
          const [previous, next] = monsters.children;
          const level = scene.children[6].children[0].children[1];
          const introReady = previous.visible && children[overlay].alpha >= 0.49 && monsters.scale.x >= 1.06;
          if (reveal ? next.visible && level.visible && level.alpha >= 0.8 : introReady) {
            app.ticker.stop();
            resolve({
              art: [previous, next].map((sprite) => poses.get(sprite.texture.source) ?? "legacy"),
              level: level.text,
            });
            return;
          }
        }
        if (performance.now() >= deadline) reject(new Error("Evolution scene did not reach the expected phase"));
        else requestAnimationFrame(inspect);
      }
      inspect();
    });
    globalThis.resumeEvolution = () => app.ticker.start();
  };
}

const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
const server = createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const file = path.resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
  if (!file.startsWith(root + path.sep)) {
    response.writeHead(403).end();
    return;
  }
  readFile(file, (error, data) => {
    response.writeHead(error ? 404 : 200, {
      "content-type": types[path.extname(file)] ?? "application/octet-stream",
    });
    response.end(data);
  });
});
const profile = mkdtempSync(path.join(tmpdir(), "monsters-io-evolution-"));
const chrome = spawn(chromePath, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  "--no-first-run", "--mute-audio", "--enable-unsafe-swiftshader", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
let browserPid = chrome.pid;
let browser;
let page;

async function connect(url, onEvent = () => {}) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error(`Could not connect to ${url}`));
  });
  const waiting = new Map();
  let nextId = 0;
  const send = (method, params = {}, timeoutMs = 50000) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => {
      waiting.delete(id);
      reject(new Error(`Timed out: ${method}`));
    }, timeoutMs);
    waiting.set(id, ({ result, error }) => {
      clearTimeout(timeout);
      if (error) reject(new Error(error.message));
      else resolve(result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
    } else onEvent(message, send);
  };
  return { send, close: () => socket.close() };
}

try {
  const browserUrl = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Chrome did not start")), 15000);
    chrome.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    let stderr = "";
    chrome.stderr.on("data", (data) => {
      stderr += data;
      const url = stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1];
      if (url) {
        clearTimeout(timeout);
        resolve(url);
      }
    });
  });
  browser = await connect(browserUrl);
  const { processInfo } = await browser.send("SystemInfo.getProcessInfo");
  browserPid = processInfo.find(({ type }) => type === "browser").id;
  const { host } = new URL(browserUrl);
  const tabs = await (await fetch(`http://${host}/json`)).json();
  const sdk = Buffer.from(
    `window.PokiSDK = { init: async () => {}, gameLoadingFinished() {},
      gameplayStart() {}, gameplayStop() {}, measure() {} };`,
  ).toString("base64");
  const errors = [];
  let hold = false;
  let heldRequest;
  page = await connect(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl,
    ({ method, params }, send) => {
      if (method === "Runtime.exceptionThrown") {
        errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      }
      if (method !== "Fetch.requestPaused") return;
      const { requestId, request } = params;
      if (request.url.includes("game-cdn.poki.com")) {
        send("Fetch.fulfillRequest", {
          requestId, responseCode: 200,
          responseHeaders: [{ name: "content-type", value: "text/javascript" }], body: sdk,
        }).catch((error) => errors.push(error.message));
      } else if (hold) heldRequest = requestId;
      else send("Fetch.continueRequest", { requestId }).catch((error) => errors.push(error.message));
    });
  const { send } = page;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Fetch.enable", { patterns: [
    { urlPattern: "*game-cdn.poki.com*" }, { urlPattern: "*/abelha/evo4.anim.*" },
  ] });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 836, height: 470, deviceScaleFactor: 1, mobile: false,
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression, awaitPromise: true, returnByValue: true,
    });
    if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
    return result.value;
  };
  const capture = async (name) => {
    if (!captures) return;
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(path.join(captures, `${name}.png`), Buffer.from(data, "base64"));
  };
  for (const test of cases) {
    const { stageIndex, target, delay } = test;
    const name = `${stageIndex}-to-${target}`;
    hold = Boolean(delay);
    heldRequest = undefined;
    errors.length = 0;
    const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (location.protocol === "http:") {
        localStorage.setItem("monster-io-pixi.save.v1", ${JSON.stringify(save(test))});
        (${installProbe})(${test.previewed ?? 0});
      }`,
    });
    try {
      await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/?case=${name}` });
      const intro = await evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function wait() {
          if (window.waitForEvolution) waitForEvolution(false).then(resolve, reject);
          else if (performance.now() > deadline) reject(new Error("Pixi did not initialize"));
          else requestAnimationFrame(wait);
        }
        wait();
      })`);
      await capture(`${name}-intro`);
      hold = false;
      if (heldRequest) await send("Fetch.continueRequest", { requestId: heldRequest });
      const reveal = await evaluate("resumeEvolution(); waitForEvolution(true)");
      await capture(`${name}-reveal`);
      const passed = intro.art[0] === target && reveal.art[0] === target &&
        reveal.art[1] === target + 1 && reveal.level === `Level ${target + 1}` &&
        (!delay || (heldRequest && intro.art[1] === "legacy")) && errors.length === 0;
      console.log(`${passed ? "ok  " : "FAIL"} ${name}: intro ${intro.art.join("/")}, ` +
        `reveal ${reveal.art.join("/")} (${reveal.level})`, ...errors);
      if (!passed) process.exitCode = 1;
    } catch (error) {
      console.error(`FAIL ${name}: ${error.message}`, ...errors);
      process.exitCode = 1;
    } finally {
      await send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    }
  }
} finally {
  page?.close();
  server.close();
  server.closeAllConnections();
  if (browser) {
    try {
      await browser.send("Browser.close", {}, 2000);
    } catch (error) {
      console.warn(`Chrome did not acknowledge shutdown: ${error.message}`);
    }
  }
  browser?.close();
  if (process.platform === "win32") await sleep(2000); // Let Windows release the profile files.
  if (browserPid && chrome.exitCode === null) {
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", browserPid, "/T", "/F"]);
    else chrome.kill();
  }
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.warn(`Temporary profile left behind: ${error.message}`);
  }
}
