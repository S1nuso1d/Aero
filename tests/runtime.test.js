const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("src/runtime.js", "utf8");
const window = {};
vm.runInNewContext(source, { window, console });
const AeroRuntime = window.AeroRuntime;

test("starts in idle mode and derives compact activity from media events", () => {
  const runtime = new AeroRuntime();
  assert.equal(runtime.state.mode, "idle");
  runtime.dispatch("MEDIA_CHANGED", { available: true, playing: true });
  assert.equal(runtime.state.mode, "compact-activity");
  assert.equal(runtime.state.mediaPlaying, true);
});

test("expands and collapses without losing media activity", () => {
  const runtime = new AeroRuntime();
  runtime.dispatch("MEDIA_CHANGED", { available: true, playing: false });
  runtime.dispatch("EXPAND");
  assert.equal(runtime.state.mode, "expanded");
  runtime.dispatch("COLLAPSE");
  assert.equal(runtime.state.mode, "compact-activity");
});

test("fullscreen and suspended states prevent expansion", () => {
  const runtime = new AeroRuntime();
  runtime.dispatch("FULLSCREEN", { active: true });
  runtime.dispatch("EXPAND");
  assert.equal(runtime.state.mode, "fullscreen");
  assert.equal(runtime.state.expanded, false);

  runtime.dispatch("FULLSCREEN", { active: false });
  runtime.dispatch("SUSPEND");
  runtime.dispatch("EXPAND");
  assert.equal(runtime.state.mode, "suspended");
  assert.equal(runtime.state.expanded, false);

  runtime.dispatch("RESUME");
  assert.equal(runtime.state.mode, "idle");
});

test("manual resume does not clear an active fullscreen state", () => {
  const runtime = new AeroRuntime();
  runtime.dispatch("FULLSCREEN", { active: true });
  runtime.dispatch("SUSPEND");
  runtime.dispatch("RESUME");

  assert.equal(runtime.state.suspended, false);
  assert.equal(runtime.state.fullscreen, true);
  assert.equal(runtime.state.mode, "fullscreen");

  runtime.dispatch("FULLSCREEN", { active: false });
  assert.equal(runtime.state.mode, "idle");
});

test("system sleep and tray pause are independent states", () => {
  const runtime = new AeroRuntime();
  runtime.dispatch("SUSPEND");
  runtime.dispatch("SYSTEM_SUSPEND");
  runtime.dispatch("RESUME");

  assert.equal(runtime.state.paused, false);
  assert.equal(runtime.state.systemSuspended, true);
  assert.equal(runtime.state.suspended, true);
  assert.equal(runtime.state.mode, "suspended");

  runtime.dispatch("SYSTEM_RESUME");
  assert.equal(runtime.state.suspended, false);
  assert.equal(runtime.state.mode, "idle");
});

test("accepts only known screens and ignores unknown events", () => {
  const runtime = new AeroRuntime();
  runtime.dispatch("SCREEN_CHANGED", { screen: "music" });
  assert.equal(runtime.state.activeScreen, "music");
  runtime.dispatch("SCREEN_CHANGED", { screen: "not-a-screen" });
  assert.equal(runtime.state.activeScreen, "music");
  assert.equal(runtime.dispatch("UNKNOWN_EVENT"), false);
});

test("tracks Focus across collapse and rejects the retired Tools screen", () => {
  const runtime = new AeroRuntime();
  runtime.dispatch("EXPAND");
  runtime.dispatch("SCREEN_CHANGED", { screen: "focus" });
  runtime.dispatch("COLLAPSE");
  runtime.dispatch("EXPAND");
  runtime.dispatch("SCREEN_CHANGED", { screen: "tools" });
  assert.equal(runtime.snapshot().activeScreen, "focus");
});

test("notifies subscribers and supports unsubscribe", () => {
  const runtime = new AeroRuntime();
  const modes = [];
  const unsubscribe = runtime.subscribe((state) => modes.push(state.mode));
  runtime.dispatch("EXPAND");
  unsubscribe();
  runtime.dispatch("COLLAPSE");
  assert.deepEqual(modes, ["idle", "expanded"]);
});
