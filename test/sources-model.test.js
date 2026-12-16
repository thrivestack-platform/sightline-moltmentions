// The Sources page's rules, taken from the report template: the type tag, the top-10 bars and the ten-row pager.
import assert from "node:assert/strict";
import { test } from "node:test";
import { barRows, pageSlice, sourceType } from "../public/views/sources-model.js";

test("sourceType follows the template: your site, competitor, earned, other cited", () => {
  assert.deepEqual(sourceType({ sourceClass: "owned", type: "Brand" }), { label: "Your site", kind: "own" });
  assert.deepEqual(sourceType({ sourceClass: "earned", type: "Competitor" }), { label: "Competitor", kind: "rival" });
  assert.deepEqual(sourceType({ sourceClass: "earned", type: "News" }), { label: "Earned", kind: "other" });
  assert.deepEqual(sourceType({ sourceClass: "other", type: "News" }), { label: "Other cited", kind: "other" });
  assert.deepEqual(sourceType({}), { label: "Other cited", kind: "other" });
});

test("barRows keeps the top ten, scales to the biggest and marks your own", () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ name: `site${i}.com`, value: 100 - i * 10, own: i === 1 }));
  const bars = barRows(rows);
  assert.equal(bars.length, 10);
  assert.deepEqual(bars[0], { name: "site0.com", value: 100, width: 100, own: false });
  assert.equal(bars[1].width, 90);
  assert.equal(bars[1].own, true);
  assert.deepEqual(barRows([]), []);
  assert.equal(barRows([{ name: "a", value: 0, own: false }])[0].width, 0);
});

test("pageSlice shows ten rows at a time and says where it is", () => {
  const rows = Array.from({ length: 25 }, (_, i) => i);
  assert.deepEqual(pageSlice(rows, 0), { rows: rows.slice(0, 10), start: 1, end: 10, hasPrev: false, hasNext: true });
  assert.deepEqual(pageSlice(rows, 2), { rows: rows.slice(20), start: 21, end: 25, hasPrev: true, hasNext: false });
  assert.deepEqual(pageSlice([], 0), { rows: [], start: 0, end: 0, hasPrev: false, hasNext: false });
  assert.equal(pageSlice(rows, 99).start, 21); // a page past the end falls back to the last one
});
