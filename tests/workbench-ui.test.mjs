import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chart } from "../app/view.mjs";
import { quietFor, trendSpec } from "../app/directories.mjs";

const count = (text, pattern) => (text.match(pattern) ?? []).length;
const run = {
  tags: { EDIFF: 1e-6, EDIFFG: -0.02 },
  history: [
    { step: 1, free: -10 },
    { step: 2, free: -11 },
  ],
  scf: [
    { step: 1, delta: -3 },
    { step: 2, delta: 4e-4 },
    { step: 3, delta: -2e-7 },
  ],
  forceHistory: [{ step: 1, maxForce: 0.4 }],
  errors: [],
  terminal: false,
  updated: 0,
};

test("a decade axis plots signed changes by magnitude and leaves out exact zeros", () => {
  const rows = [...run.scf, { step: 4, delta: 0 }];
  const svg = chart(rows, "step", [{ key: "delta", color: "#000" }], "x", "y", true, { log: true });
  assert.equal(count(svg, /<circle/g), 3);
  assert.match(svg, />1e-7<.*>1e-5<.*>1e-3</);
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test("the stopping criterion stays inside the plot even when no step has reached it", () => {
  const svg = chart(run.scf.slice(0, 2), "step", [{ key: "delta", color: "#000" }], "x", "y", true, {
    log: true,
    threshold: { value: 1e-6, label: "EDIFF <1e-6>" },
  });
  const y = Number(svg.match(/class="threshold"[^>]*d="M82 ([\d.]+)/)[1]);
  assert.ok(y > 22 && y < 247, String(y));
  assert.match(svg, /EDIFF &lt;1e-6&gt;/);
});

test("charts without usable numbers stay empty and integer ticks are evenly spaced", () => {
  assert.equal(chart([{ step: 1, v: null }], "step", [{ key: "v", color: "#000" }], "x", "y"), "");
  const rows = Array.from({ length: 18 }, (_, i) => ({ step: i + 1, v: i }));
  const svg = chart(rows, "step", [{ key: "v", color: "#000" }], "x", "y", true);
  const ticks = [...svg.matchAll(/text-anchor="middle">(\d+)</g)].map((m) => Number(m[1]));
  assert.deepEqual(ticks, [1, 4, 7, 10, 13, 16]);
});

test("criteria lines follow the meaning of EDIFF and the sign of EDIFFG", () => {
  assert.equal(trendSpec(run, "electronic").options.threshold.value, 1e-6);
  assert.equal(trendSpec(run, "force").options.threshold.value, 0.02);
  const byEnergy = { ...run, tags: { EDIFFG: 1e-3 } };
  assert.equal(trendSpec(byEnergy, "force").options.threshold, undefined);
  assert.equal(trendSpec(byEnergy, "electronic").options.threshold, undefined);
  assert.equal(trendSpec(run, "energy").options.threshold, undefined);
});

test("a silent unfinished run is pointed out, a finished or recent one is not", () => {
  const now = 1e12,
    ago = (minutes) => ({ ...run, updated: now - minutes * 60000 });
  assert.equal(quietFor(ago(29), now), "");
  assert.equal(quietFor(ago(45), now), "45 分钟");
  assert.equal(quietFor(ago(60 * 5), now), "5 小时");
  assert.equal(quietFor(ago(60 * 24 * 3), now), "3 天");
  assert.equal(quietFor({ ...ago(500), terminal: true }, now), "");
  assert.equal(quietFor(run, now), "");
});

test("every icon the workspace asks for exists in the icon sheet", () => {
  const read = (name) => readFileSync(new URL("../app/" + name, import.meta.url), "utf8");
  const available = new Set([...read("icons.svg").matchAll(/<symbol id="sun-([a-z]+)"/g)].map((m) => m[1]));
  const wanted = new Set([...read("shell.html").matchAll(/#sun-([a-z]+)/g)].map((m) => m[1]));
  for (const file of ["ui.mjs", "directories.mjs"])
    for (const [, call] of read(file).matchAll(/\bicon\(([^;]*?)\)/g))
      for (const [, name] of call.matchAll(/(?:^|[?:]\s*)"([a-z]+)"/g)) wanted.add(name);
  for (const page of ["home", "inputs", "flow", "results", "extras", "library"]) wanted.add(page);
  assert.ok(wanted.has("clock") && wanted.size > 12, [...wanted].join());
  assert.deepEqual([...wanted].filter((name) => !available.has(name)), []);
});
