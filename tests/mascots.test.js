const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const mascotSource = fs.readFileSync("src/mascots.js", "utf8");
const stageSource = fs.readFileSync("src/stage.js", "utf8");

function node() {
  const classes = new Set();
  return {
    dataset: {},
    classList: {
      contains: (name) => classes.has(name),
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle(name, enabled) {
        if (enabled) classes.add(name);
        else classes.delete(name);
      },
    },
    setAttribute() {},
    addEventListener() {},
  };
}

test("initializes and mirrors mascot state, and publishes the selected artwork", async () => {
  const panda = node();
  const header = node();
  const island = node();
  const nodes = { panda, "topbar-mascot": header, island };
  const windowEvents = new Map();
  const tauriEvents = new Map();
  const emitted = [];
  const timers = new Map();
  let timerId = 0;
  let now = 0;
  const documentEvents = new Map();
  let observeClassChange;
  const window = {
    __TAURI__: { event: {
      async listen(name, callback) { tauriEvents.set(name, callback); },
      async emit(name, payload) { emitted.push([name, payload]); },
    } },
    addEventListener: (name, callback) => windowEvents.set(name, callback),
    setTimeout(callback, delay) {
      timers.set(++timerId, { callback, delay });
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
  };
  vm.runInNewContext(mascotSource, {
    window,
    document: {
      getElementById: (id) => nodes[id],
      addEventListener: (name, callback) => documentEvents.set(name, callback),
    },
    Date: class extends Date {
      static now() { return now; }
      getHours() { return 12; }
    },
    localStorage: { getItem: () => "polar", setItem() {} },
    MutationObserver: class {
      constructor(callback) { observeClassChange = callback; }
      observe() {}
    },
  });
  await Promise.resolve();
  assert.equal(header.dataset.mascot, "polar");
  for (const name of ["blink", "festive"]) panda.classList.add(name);
  observeClassChange();
  for (const name of ["blink", "festive"]) assert.ok(header.classList.contains(name));

  now += 180000;
  [...timers.values()].find(({ delay }) => delay === 180000).callback();
  assert.ok(header.classList.contains("sleeping"));
  documentEvents.get("pointerdown")();
  assert.equal(header.classList.contains("sleeping"), false);

  windowEvents.get("aero-media-state")({ detail: { available: true, playing: true } });
  assert.ok(header.classList.contains("dancing"));
  [...timers.values()].find(({ delay }) => delay === 4200).callback();
  observeClassChange();
  assert.equal(header.classList.contains("dancing"), false);
  windowEvents.get("aero-effects-paused")({ detail: true });
  assert.equal(header.classList.contains("blink"), false);

  window.AeroMascots.set("reindeer");
  assert.equal(header.dataset.mascot, "reindeer");
  assert.equal(panda.innerHTML, header.innerHTML);
  assert.equal(emitted.at(-1)[0], "aero-mascot-changed");
  assert.equal(emitted.at(-1)[1].id, "reindeer");
  assert.equal(emitted.at(-1)[1].svg, window.AeroMascots.preview("reindeer"));
  tauriEvents.get("aero-stage-ready")();
  assert.equal(emitted.at(-1)[1].id, "reindeer");
});

function startStage(overrides = {}) {
  const listeners = new Map();
  const images = [];
  let nextFrame;
  let now = 0;
  const ctx = new Proxy({
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    ...overrides,
  }, {
    get: (target, key) => target[key] ?? (() => {}),
  });
  const canvas = () => ({ getContext: () => ctx, style: {} });
  const window = {
    __TAURI__: { event: {
      async listen(name, callback) { listeners.set(name, callback); },
    } },
    setTimeout(callback) { nextFrame = callback; return 1; },
    clearTimeout() { nextFrame = null; },
    addEventListener() {},
  };
  vm.runInNewContext(stageSource, {
    window, innerWidth: 1000, innerHeight: 700,
    document: { getElementById: canvas, createElement: canvas, addEventListener() {} },
    Date: class extends Date { getMonth() { return 11; } },
    performance: { now: () => now },
    Image: class {
      constructor() { images.push(this); }
      complete = false;
      naturalWidth = 0;
    },
  });
  function advance(frames) {
    for (let frame = 0; frame < frames; frame++) {
      now += 34;
      nextFrame?.();
    }
  }
  const receive = (name, payload) => listeners.get(name)({ payload });
  return { receive, advance, images };
}

test("waits for the selected sprite and draws it for the whole sled ride", () => {
  const riderFrames = [];
  let sledFrames = 0;
  const { receive, advance, images } = startStage({
    drawImage(image) { if (images.includes(image)) riderFrames.push(image); },
    roundRect() { sledFrames++; },
  });
  receive("aero-mascot-changed", { id: "polar", svg: "<svg/>" });
  receive("aero-window-bounds", [{ id: 1, left: 50, top: 100, right: 900, bottom: 500 }]);
  advance(420);
  assert.equal(sledFrames, 0);
  images[0].complete = true;
  images[0].naturalWidth = 40;
  advance(2);
  assert.ok(sledFrames > 0);
  receive("aero-mascot-changed", { id: "reindeer", svg: "<svg/>" });
  advance(3);
  assert.equal(riderFrames.length, sledFrames);
  assert.ok(riderFrames.every((image) => image === images[0]));
  images[1].complete = true;
  images[1].naturalWidth = 40;
  receive("aero-clear-window-snow");
  advance(275);
  assert.equal(riderFrames.at(-1), images[1]);
});

test("keeps snow through occlusion and sheds only the window that moved", () => {
  const depths = new Map();
  const { receive, advance } = startStage({
    createLinearGradient(_x1, top, _x2, bottom) {
      depths.set(bottom, Math.max(bottom - top, depths.get(bottom) || 0));
      return { addColorStop() {} };
    },
  });
  const first = { id: 1, left: 20, right: 460, top: 120, bottom: 330 };
  const second = { id: 2, left: 500, right: 920, top: 170, bottom: 400 };
  receive("aero-window-bounds", [first, second]);
  advance(140);
  const before = depths.get(122);
  assert.ok(before > 10);

  const cover = { id: 3, left: 0, right: 480, top: 75, bottom: 250 };
  depths.clear();
  receive("aero-window-bounds", [cover, first, second]);
  advance(1);
  assert.equal(depths.has(122), false);
  receive("aero-window-bounds", [first, second]);
  advance(1);
  assert.ok(depths.get(122) >= before);

  depths.clear();
  receive("aero-window-bounds", [{ ...first, top: 135, changed: true }, second]);
  advance(1);
  assert.equal(depths.has(137), false);
  assert.ok(depths.get(172) > 10);
});

test("applies snow settings from the main WebView and restores the current window bounds", () => {
  let caps = 0;
  const { receive, advance } = startStage({
    createLinearGradient() { caps++; return { addColorStop() {} }; },
  });
  receive("aero-window-bounds", [{ id: 1, left: 30, right: 800, top: 150, bottom: 450 }]);
  const settings = { festive: true, snowDesktop: false, density: "normal", fireworks: true };
  receive("aero-festive", { type: "settings", settings });
  advance(140);
  assert.equal(caps, 0);
  receive("aero-festive", { type: "settings", settings: { ...settings, snowDesktop: true } });
  advance(140);
  assert.ok(caps > 0);
});

test("stops drawing snow when the last window closes", () => {
  let draws = 0;
  const { receive, advance } = startStage({
    drawImage() { draws++; },
  });
  advance(40);
  assert.equal(draws, 0);
  receive("aero-window-bounds", [{ id: 1, left: 30, right: 800, top: 150, bottom: 450 }]);
  advance(140);
  assert.ok(draws > 0);
  draws = 0;
  receive("aero-window-bounds", []);
  advance(40);
  assert.equal(draws, 0);
});

test("bounds firework rendering per frame and stops after the finale", () => {
  let frameDraws = 0;
  const { receive, advance } = startStage({
    drawImage() { frameDraws++; },
  });
  receive("aero-festive", { type: "fireworks", seconds: 5 });
  let peak = 0;
  for (let frame = 0; frame < 300; frame++) {
    frameDraws = 0;
    advance(1);
    peak = Math.max(peak, frameDraws);
  }
  assert.ok(peak >= 40);
  assert.ok(peak <= 224);
  assert.equal(frameDraws, 0);
});
