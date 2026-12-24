// Continues a saved game from many map points and fails if the screen stays blank.
// Usage: npm run build, then node scripts/verify-save-resume.mjs [build folder] [WxH]
// Needs Google Chrome; set CHROME to its path when it is not in the default one.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFile, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const root = process.argv[2] ?? "dist";
const [width, height] = (process.argv[3] ?? "836x470").split("x").map(Number);
const CHROME =
  process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SAVE_KEY = "monster-io-pixi.save.v1";
const VISIBLE_WITHIN_MS = 4000;
const LOADED_WITHIN_MS = 20000;
const CROSSED_WITHIN_MS = 15000;
const CROSSING_SETTLES_MS = 2500;
// A blank screen is one flat colour; any real frame varies far more than this.
const BLANK_DEVIATION = 2;

const POINTS = {
  start: [3000, 3300],
  nest: [3000, 3500],
  "far from start": [3000, 900],
  bush: [2450, 2549],
  "left edge": [250, 0],
  "right edge": [5900, 0],
  "top edge": [3000, -3900],
  "bottom edge": [2000, 3900],
  "top left corner": [250, -3900],
  "bottom right corner": [5900, 3900],
};
const worldOrder = ["grass-world", "water-world", "desert-world", "ice-world", "lava-world"];
const cases = worldOrder.flatMap((world) => [
  ...Object.entries(POINTS).map(([name, point]) => ({
    world, name, point: world === "grass-world" ? point : ({
      start: [3100, 320], nest: [3100, 0], bush: [1880, 620],
    }[name] ?? point), stage: 3,
  })),
  { world, name: "portal open", point: world === "grass-world" ? [3000, 3500] : [3100, 0],
    stage: 9, state: "PORTAL_ACTIVE", delivered: world === "grass-world" ? 188 : 194 },
]);
// Carried eggs beside the nest must not be delivered while the portal is crossed.
for (const [index, world] of worldOrder.entries()) {
  cases.push({
    world, name: "portal crossing with eggs", point: index === 0 ? [3000, 3500] : [3100, 0],
    stage: 9, state: "TRANSITIONING", delivered: 230, arrivesIn: worldOrder[(index + 1) % worldOrder.length],
  });
}

const createSave = ({ world, point: [x, y], stage, state = "EVOLVING", delivered = 40 }) =>
  JSON.stringify({
    version: 1,
    activeWorld: world,
    completedWorlds: worldOrder.slice(0, worldOrder.indexOf(world)),
    worlds: {
      [world]: {
        delivered, globalDelivered: delivered + 230 * worldOrder.indexOf(world), stageIndex: stage, progressionState: state,
        player: { x, y }, carried: 2, playerCollected: 16, currency: 0, upgradePoints: 0,
        upgrades: { speed: 280, pickupRadius: 92 },
      },
    },
  });

const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
const server = createServer((request, response) => {
  const name = decodeURIComponent(request.url.split("?")[0]).replace(/\/$/, "/index.html");
  readFile(path.join(root, name), (error, data) => {
    response.writeHead(error ? 404 : 200, {
      "content-type": TYPES[path.extname(name)] ?? "application/octet-stream",
    });
    response.end(data);
  });
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const profile = mkdtempSync(path.join(tmpdir(), "monsters-io-save-"));
const chrome = spawn(CHROME, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  "--no-first-run", "--mute-audio", "--enable-unsafe-swiftshader", "about:blank",
]);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const errors = [];
let failures = 0;
// Chrome may hand over to a new process, so the one to stop is asked of Chrome.
let browserPid = chrome.pid;
try {
  const { host, url } = await new Promise((done, fail) => {
    let output = "";
    chrome.on("error", fail);
    chrome.stderr.on("data", (data) => {
      output += data;
      const match = output.match(/ws:\/\/([^/]+)\/\S+/);
      if (match) done({ host: match[1], url: match[0] });
    });
    setTimeout(() => fail(new Error("Chrome did not start")), LOADED_WITHIN_MS).unref();
  });
  browserPid = await new Promise((done, fail) => {
    const browser = new WebSocket(url);
    browser.onerror = () => fail(new Error("Chrome refused the connection"));
    browser.onopen = () =>
      browser.send(JSON.stringify({ id: 1, method: "SystemInfo.getProcessInfo" }));
    browser.onmessage = ({ data }) => {
      browser.close();
      done(JSON.parse(data).result.processInfo.find(({ type }) => type === "browser").id);
    };
  });
  const tabs = await (await fetch(`http://${host}/json`)).json();
  const socket = new WebSocket(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await new Promise((done) => (socket.onopen = done));
  let nextId = 0;
  let onLoaded = () => {};
  const waiting = new Map();
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      waiting.set(++nextId, { done, fail });
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });
  const sdk = Buffer.from(
    `window.PokiSDK = { init: async () => {}, gameLoadingFinished: () => console.log("LOADED"),
      gameplayStart() {}, gameplayStop() {}, measure() {} };`,
  ).toString("base64");
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { done, fail } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) fail(new Error(message.error.message));
      else done(message.result);
    } else if (message.method === "Fetch.requestPaused") {
      send("Fetch.fulfillRequest", {
        requestId: message.params.requestId,
        responseCode: 200,
        responseHeaders: [{ name: "content-type", value: "text/javascript" }],
        body: sdk,
      }).catch((error) => errors.push(error.message));
    } else if (message.method === "Runtime.exceptionThrown") {
      const { exception, text } = message.params.exceptionDetails;
      errors.push(exception?.description ?? text);
    } else if (message.method === "Runtime.consoleAPICalled") {
      if (message.params.args[0]?.value === "LOADED") onLoaded();
    }
  };
  const isBlank = async () => {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    const { channels } = await sharp(Buffer.from(data, "base64")).stats();
    return channels.every((channel) => channel.stdev < BLANK_DEVIATION);
  };
  const hasArrived = async (world) => {
    const { result } = await send("Runtime.evaluate", {
      expression: `localStorage.getItem("${SAVE_KEY}")`,
    });
    const save = JSON.parse(result.value);
    const { progressionState, stageIndex } = save.worlds[save.activeWorld];
    return save.activeWorld === world && progressionState === "EVOLVING" && stageIndex === 0;
  };
  const crossesTo = async (world) => {
    const start = Date.now();
    while (!(await hasArrived(world))) {
      if (Date.now() - start > CROSSED_WITHIN_MS) return false;
      await sleep(200);
    }
    // The end of the animation changes the state once more.
    await sleep(CROSSING_SETTLES_MS);
    return hasArrived(world);
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*game-cdn.poki.com*" }] });
  await send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: false,
  });
  for (const test of cases) {
    // Written before each page starts, because the game saves again on leaving.
    const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (location.protocol === "http:")
        localStorage.setItem("${SAVE_KEY}", ${JSON.stringify(createSave(test))});`,
    });
    errors.length = 0;
    const loaded = new Promise((done) => (onLoaded = () => done(true)));
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
    let result = "did not load";
    if (await Promise.race([loaded, sleep(LOADED_WITHIN_MS)])) {
      const start = Date.now();
      let blank = await isBlank();
      while (blank && Date.now() - start < VISIBLE_WITHIN_MS) {
        await sleep(100);
        blank = await isBlank();
      }
      result = blank ? "BLANK" : `visible in ${Date.now() - start} ms`;
      if (!blank && test.arrivesIn && !(await crossesTo(test.arrivesIn))) result = "did not cross";
    }
    const failed = !result.startsWith("visible") || errors.length > 0;
    if (failed) failures += 1;
    console.log(`${failed ? "FAIL" : "ok  "} ${test.world}, ${test.name}: ${result}`, ...errors);
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
} finally {
  // On Windows a plain kill leaves Chrome's child processes running.
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", browserPid, "/T", "/F"]);
  else process.kill(browserPid);
  server.close();
  await sleep(2000); // Windows releases the profile files a moment later.
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    // Windows may hold the folder a little longer; that says nothing about the game.
    console.warn(`Temporary profile left behind: ${error.message}`);
  }
}
console.log(failures ? `${failures} of ${cases.length} failed` : "save resume: ok");
process.exit(failures ? 1 : 0);
