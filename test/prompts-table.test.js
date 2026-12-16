// The Prompts table's rules, taken from the report template: branding label, filter, sort, stacked logos, overall figures.
import assert from "node:assert/strict";
import { test } from "node:test";
import { brandingOf, filterPrompts, logoStack, overallFigures, sortByVisibility } from "../public/views/prompts-table.js";

const row = (over = {}) => ({ id: "p", text: "best invoicing software", topic: "Invoicing", visibility: 0.5, position: 2, ...over });

test("brandingOf says whether the question names the brand, a rival, or neither", () => {
  assert.equal(brandingOf("Is Acme good for freelancers?", "Acme", ["FreshBooks"]), "Names Acme");
  assert.equal(brandingOf("FreshBooks vs Wave pricing", "Acme", ["FreshBooks", "Wave"]), "Names a rival");
  assert.equal(brandingOf("best invoicing software", "Acme", ["FreshBooks"]), "Non-branded");
  assert.equal(brandingOf("acme or freshbooks?", "Acme", ["FreshBooks"]), "Names Acme"); // the brand wins, case ignored
  assert.equal(brandingOf("anything", "", []), "Non-branded");
});

test("brandingOf treats punctuation in a name as plain text", () => {
  assert.equal(brandingOf("what is c++ billing", "Acme", ["C++"]), "Names a rival");
});

test("filterPrompts narrows by topic and by search text", () => {
  const list = [row({ id: "a", text: "late payments" }), row({ id: "b", text: "tax help", topic: "Tax" })];
  assert.deepEqual(filterPrompts(list, { topic: "Tax", q: "" }).map((p) => p.id), ["b"]);
  assert.deepEqual(filterPrompts(list, { topic: null, q: "LATE" }).map((p) => p.id), ["a"]);
  assert.deepEqual(filterPrompts(list, { topic: null, q: "" }).map((p) => p.id), ["a", "b"]);
  assert.deepEqual(filterPrompts(list, { topic: "Tax", q: "late" }), []);
});

test("sortByVisibility puts unmeasured prompts last and never changes the input", () => {
  const list = [row({ id: "a", visibility: 0.2 }), row({ id: "b", visibility: null }), row({ id: "c", visibility: 0.9 })];
  assert.deepEqual(sortByVisibility(list, false).map((p) => p.id), ["c", "a", "b"]);
  assert.deepEqual(sortByVisibility(list, true).map((p) => p.id), ["a", "c", "b"]);
  assert.deepEqual(list.map((p) => p.id), ["a", "b", "c"]);
});

test("logoStack shows two logos and counts the rest", () => {
  assert.deepEqual(logoStack(["a.com", "b.com", "c.com", "d.com"]), { shown: ["a.com", "b.com"], more: 2 });
  assert.deepEqual(logoStack(["a.com"]), { shown: ["a.com"], more: 0 });
  assert.deepEqual(logoStack(undefined), { shown: [], more: 0 });
});

test("overallFigures averages what was measured: prompts, visibility and position", () => {
  const list = [row({ visibility: 1, position: 1 }), row({ visibility: 0, position: null }), row({ visibility: null, position: null }), row({ visibility: 0.5, position: 3 })];
  assert.deepEqual(overallFigures(list), { prompts: 4, visibility: 0.5, position: 2 });
  assert.deepEqual(overallFigures([]), { prompts: 0, visibility: null, position: null });
});
