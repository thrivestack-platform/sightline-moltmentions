// What the prompt detail shows, worked out from the answers the API returns. Pure functions, no page needed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { brandRows, engineLabel, latestByEngine, readingLine, sourceRows } from "../public/views/prompt-model.js";

const ans = (engine, at, extra = {}) => ({ engine, at, mentioned: false, rank: null, text: "", citations: [], brands: [], ...extra });

test("latestByEngine keeps the newest answer per engine, in the engine list's order", () => {
  const answers = [ans("gemini", "2026-12-01"), ans("chatgpt", "2026-12-01"), ans("chatgpt", "2026-12-10", { text: "new" }), ans("zeta", "2026-12-02")];
  const latest = latestByEngine(answers, ["chatgpt", "gemini"]);
  assert.deepEqual(latest.map((a) => a.engine), ["chatgpt", "gemini", "zeta"]);
  assert.equal(latest[0].text, "new");
});

test("latestByEngine copes with nothing", () => {
  assert.deepEqual(latestByEngine([], ["chatgpt"]), []);
  assert.deepEqual(latestByEngine(undefined, []), []);
});

test("engineLabel uses the engine list and falls back to the id", () => {
  assert.equal(engineLabel("chatgpt", [{ id: "chatgpt", label: "ChatGPT" }]), "ChatGPT");
  assert.equal(engineLabel("mystery", [{ id: "chatgpt", label: "ChatGPT" }]), "mystery");
  assert.equal(engineLabel("chatgpt", undefined), "chatgpt");
});

test("readingLine reads like the report template: who named the brand, who did not, and who was named instead", () => {
  const engines = [{ id: "chatgpt", label: "ChatGPT" }, { id: "gemini", label: "Gemini" }, { id: "claude", label: "Claude" }];
  const a = (engine, mentioned, names = []) => ans(engine, "2026-12-01", { mentioned, brands: names.map((name) => ({ name, own: false })) });
  assert.equal(readingLine("Acme", [], engines, "invoicing"), "");
  assert.equal(readingLine("Acme", [a("chatgpt", false), a("gemini", false)], engines, "invoicing"), "No engine named Acme. The engines named no invoicing brand.");
  assert.equal(readingLine("Acme", [a("chatgpt", false, ["Wave"]), a("gemini", false)], engines, "invoicing"), "No engine named Acme. Named instead: Wave.");
  assert.equal(readingLine("Acme", [a("chatgpt", true), a("gemini", true), a("claude", true)], engines, "invoicing"), "All three engines named Acme.");
  assert.equal(readingLine("Acme", [a("chatgpt", true, ["Wave"]), a("gemini", false, ["Wave", "FreshBooks"])], engines, "invoicing"), "ChatGPT named Acme. Gemini did not. Other brands named: Wave, FreshBooks.");
  assert.equal(readingLine("Acme", [a("chatgpt", true), a("gemini", true), a("claude", false)], engines, "invoicing"), "ChatGPT and Gemini named Acme. Claude did not.");
});

test("sourceRows marks your own site, strips www and drops unsafe links", () => {
  const rows = sourceRows(
    [
      { title: "Pricing", domain: "www.acme.com", uri: "https://www.acme.com/pricing" },
      { title: "", domain: "docs.acme.com", uri: "https://docs.acme.com/x" },
      { title: "Review", domain: "g2.com", uri: "javascript:alert(1)" },
      { title: "Other", domain: "notacme.com", uri: "https://notacme.com/" },
    ],
    "acme.com",
  );
  assert.deepEqual(rows.map((r) => [r.title, r.domain, r.href, r.own]), [
    ["Pricing", "acme.com", "https://www.acme.com/pricing", true],
    ["docs.acme.com", "docs.acme.com", "https://docs.acme.com/x", true],
    ["Review", "g2.com", null, false],
    ["Other", "notacme.com", "https://notacme.com/", false],
  ]);
});

test("sourceRows copes with missing citations", () => {
  assert.deepEqual(sourceRows(undefined, "acme.com"), []);
});

test("brandRows orders by rank with the unranked last", () => {
  const rows = brandRows([
    { name: "C", domain: "c.com", rank: null, own: false },
    { name: "B", domain: "b.com", rank: 2, own: false },
    { name: "A", domain: "a.com", rank: 1, own: true },
  ]);
  assert.deepEqual(rows.map((r) => r.name), ["A", "B", "C"]);
  assert.deepEqual(brandRows(undefined), []);
});
