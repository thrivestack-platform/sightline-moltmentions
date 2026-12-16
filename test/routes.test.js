// Routing tests: the app always opens on the brand picker, create-brand goes through onboarding,
// and every brand opens on its dashboard.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGES, REC_PAGES, resolveRoute } from "../public/routes.js";

test("opening the app with no address shows the brand picker", () => {
  for (const hash of ["", "#", "#/"]) {
    assert.deepEqual(resolveRoute(hash, { brandCount: 3 }), { redirect: "#/brands" }, `hash ${JSON.stringify(hash)}`);
  }
});

test("the brand picker is its own screen", () => {
  assert.deepEqual(resolveRoute("#/brands", { brandCount: 2 }), { view: "brands" });
});

test("create brand opens onboarding from the first screen", () => {
  assert.deepEqual(resolveRoute("#/onboarding/new", { brandCount: 2 }), { view: "onboarding", fresh: true });
});

test("continuing an unfinished brand opens onboarding where it stopped", () => {
  assert.deepEqual(resolveRoute("#/onboarding", { brandCount: 2 }), { view: "onboarding", fresh: false });
});

test("with no brands yet there is nothing to pick, so onboarding starts straight away", () => {
  for (const hash of ["", "#/brands", "#/overview", "#/onboarding"]) {
    assert.deepEqual(resolveRoute(hash, { brandCount: 0 }), { view: "onboarding", fresh: true }, `hash ${JSON.stringify(hash)}`);
  }
});

test("every dashboard page opens as itself", () => {
  assert.deepEqual(PAGES, ["overview", "topics", "engines", "prompts", "runs", "competitors", "sources", "brandkit", "recommendations", "spend", "settings"]);
  for (const name of PAGES.filter((n) => n !== "recommendations")) assert.deepEqual(resolveRoute(`#/${name}`, { brandCount: 1 }), { view: "page", name });
});

test("recommendations has child pages, each opening as itself", () => {
  assert.deepEqual(REC_PAGES, ["overview", "crawl", "entity", "seo", "owned", "earned"]);
  for (const arg of REC_PAGES) assert.deepEqual(resolveRoute(`#/recommendations/${arg}`, { brandCount: 1 }), { view: "page", name: "recommendations", arg });
});

test("recommendations with no or an unknown child opens its overview", () => {
  for (const hash of ["#/recommendations", "#/recommendations/", "#/recommendations/nonsense"]) {
    assert.deepEqual(resolveRoute(hash, { brandCount: 1 }), { view: "page", name: "recommendations", arg: "overview" }, hash);
  }
});

test("the old Actions address still works and opens recommendations", () => {
  assert.deepEqual(resolveRoute("#/actions", { brandCount: 1 }), { view: "page", name: "recommendations", arg: "overview" });
});

test("an unknown address falls back to the dashboard overview", () => {
  assert.deepEqual(resolveRoute("#/nonsense", { brandCount: 1 }), { view: "page", name: "overview" });
});

test("a page address with extra parts still opens that page", () => {
  assert.deepEqual(resolveRoute("#/prompts/abc", { brandCount: 1 }), { view: "page", name: "prompts" });
});
