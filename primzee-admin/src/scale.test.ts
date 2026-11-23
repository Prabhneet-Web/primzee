import assert from "node:assert/strict";
import { test } from "node:test";

import { monthTicks, scale } from "./scale.ts";

test("ticks are clean round steps from zero, never 4.5K or 13.5K", () => {
  const s = scale([16709.5, 0, 17009.5]);
  assert.deepEqual(s.ticks, [0, 5000, 10000, 15000, 20000]);
  assert.deepEqual(s.domain, [0, 20000]);
  assert.equal(s.tickFormatter(10000), "10K");
});

test("small axes stay in full, counts never get a half step", () => {
  assert.equal(scale([3200]).tickFormatter(1000), "1,000");
  const counts = scale([3], { integer: true });
  assert.ok(counts.ticks.every(Number.isInteger));
  assert.ok(counts.ticks.at(-1)! >= 3);
});

test("money out below zero gets its own round floor", () => {
  const s = scale([30366.5, -3614, 26752.5]);
  assert.equal(s.ticks[0], -10000);
  assert.ok(s.ticks.includes(0) && s.ticks.at(-1)! >= 30366.5);
});

test("an empty chart still has an axis", () => {
  assert.deepEqual(scale([]).ticks, [0, 1]);
});

test("month ticks carry the year at the start and at January only", () => {
  const ticks = monthTicks(["2025-12-01", "2026-01-01", "2026-02-01"], (m, y) => (y ? `${m}*` : m));
  assert.deepEqual(ticks, ["2025-12-01*", "2026-01-01*", "2026-02-01"]);
});
