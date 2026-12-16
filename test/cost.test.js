// The quote must never be lower than what the API really charges. The API's own price estimate for
// writing prompts came back at half of what it billed, so Sightline holds the documented price as a floor.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPriceFloors } from "../lib/cost.js";

const estimate = (items, total) => ({ items, total_micros: total, available_micros: 5_000_000, enough: true });

test("an estimate below the documented price is raised to it, and the total follows", () => {
  const data = estimate([{ action: "prompts.generate", quantity: 9, unit_micros: 15_000, cost_micros: 135_000 }], 135_000);
  const fixed = applyPriceFloors(data);
  assert.equal(fixed.items[0].cost_micros, 270_000);
  assert.equal(fixed.items[0].unit_micros, 30_000);
  assert.equal(fixed.total_micros, 270_000);
});

test("an estimate at or above the documented price is left alone", () => {
  const data = estimate([{ action: "prompts.generate", quantity: 9, unit_micros: 40_000, cost_micros: 360_000 }], 360_000);
  assert.deepEqual(applyPriceFloors(data), data);
});

test("steps with no documented floor pass through, and the input is not changed", () => {
  const data = estimate([{ action: "brand_kit.enrich", quantity: 1, unit_micros: 315_000, cost_micros: 315_000 }, { action: "prompts.generate", quantity: 2, unit_micros: 15_000, cost_micros: 30_000 }], 345_000);
  const copy = structuredClone(data);
  const fixed = applyPriceFloors(data);
  assert.deepEqual(data, copy);
  assert.equal(fixed.items[0].cost_micros, 315_000);
  assert.equal(fixed.total_micros, 315_000 + 60_000);
});

test("when the raised total no longer fits the balance, enough turns false", () => {
  const data = { ...estimate([{ action: "prompts.generate", quantity: 10, unit_micros: 15_000, cost_micros: 150_000 }], 150_000), available_micros: 200_000 };
  const fixed = applyPriceFloors(data);
  assert.equal(fixed.total_micros, 300_000);
  assert.equal(fixed.enough, false);
});
