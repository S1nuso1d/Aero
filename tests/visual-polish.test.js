const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const layoutCss = fs.readFileSync(path.join(__dirname, "..", "src", "reference-layout.css"), "utf8");

test("music controls keep white active state without a permanent outline", () => {
  assert.match(
    layoutCss,
    /\.media-volume-group\.is-open \.media-volume-toggle,[\s\S]*?\.media-lyrics-toggle\.is-active\{\s*color:#fff!important;\s*background:rgba\(255,255,255,\.12\)!important/,
  );
  assert.match(
    layoutCss,
    /\.media-volume-toggle,\.media-lyrics-toggle,\.media-controls button:not\(#media-toggle-large\)\)\{[\s\S]*?border:0!important[\s\S]*?outline:0;/,
  );
  assert.match(layoutCss, /\.media-volume-toggle,\.media-lyrics-toggle,\.media-controls button\):focus-visible\{[\s\S]*?outline:2px solid/);
  assert.doesNotMatch(layoutCss, /\.media-volume-group\.is-open \.media-volume-toggle,#island #screen-music \.media-lyrics-toggle\.is-active\{color:var\(--accent\)/);
});
