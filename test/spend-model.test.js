import assert from "node:assert/strict";
import { test } from "node:test";
import { spendByStep } from "../public/views/spend-model.js";

test("spendByStep adds up charges by what they paid for, biggest first, and skips free ones", () => {
  const tx = [
    { action: "runs.start", micros: -300000 }, { action: "prompts.add", micros: -50000 }, { action: "runs.start", micros: -200000 }, { action: "brand_kit.enrich", micros: 0 },
  ];
  const rows = spendByStep(tx, { "runs.start": "Check", "prompts.add": "Prompts written" });
  assert.deepEqual(rows.map(({ name, micros, count }) => ({ name, micros, count })), [{ name: "Check", micros: 500000, count: 2 }, { name: "Prompts written", micros: 50000, count: 1 }]);
  assert.deepEqual(spendByStep(undefined), []);
});

test("each step carries a Technical or Content label for the recommendation steps and none for the rest", async () => {
  const { spendByStep: group } = await import("../public/views/spend-model.js");
  const rows = group([
    { action: "crawl_insights.create", micros: -30000 }, { action: "page_audits.create", micros: -20000 },
    { action: "content_ideas.recommendations", micros: -50000 }, { action: "runs.start", micros: -90000 },
  ], {});
  const kind = (a) => rows.find((r) => r.action === a)?.kind;
  assert.equal(kind("crawl_insights.create"), "Technical");
  assert.equal(kind("page_audits.create"), "Technical");
  assert.equal(kind("content_ideas.recommendations"), "Content");
  assert.equal(kind("runs.start"), "");
});
