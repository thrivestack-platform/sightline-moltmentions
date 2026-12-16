// The report template calls visibility Weak below 40, Mixed from 40 to 70 and Strong from 70.
// Sightline keeps visibility as a fraction from 0 to 1, so the same bands are 0.4 and 0.7.
import assert from "node:assert/strict";
import { test } from "node:test";
import { gaugeNeedle, tier } from "../public/views/tier.js";

test("visibility bands match the report template", () => {
  assert.deepEqual(tier(0), { label: "Weak", kind: "bad" });
  assert.deepEqual(tier(0.399), { label: "Weak", kind: "bad" });
  assert.deepEqual(tier(0.4), { label: "Mixed", kind: "mid" });
  assert.deepEqual(tier(0.699), { label: "Mixed", kind: "mid" });
  assert.deepEqual(tier(0.7), { label: "Strong", kind: "good" });
  assert.deepEqual(tier(1), { label: "Strong", kind: "good" });
});

test("a missing value is Weak rather than an error", () => {
  assert.equal(tier(null).label, "Weak");
  assert.equal(tier(undefined).label, "Weak");
});

test("the gauge needle sits on the arc: left end at 0, top at 0.5, right end at 1", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
  const zero = gaugeNeedle(0);
  near(zero.cx, 20); near(zero.cy, 100);
  const half = gaugeNeedle(0.5);
  near(half.cx, 100); near(half.cy, 20);
  const full = gaugeNeedle(1);
  near(full.cx, 180); near(full.cy, 100);
});

test("the needle stays on the arc for out-of-range values", () => {
  assert.deepEqual(gaugeNeedle(-3), gaugeNeedle(0));
  assert.deepEqual(gaugeNeedle(7), gaugeNeedle(1));
  assert.deepEqual(gaugeNeedle(null), gaugeNeedle(0));
});
