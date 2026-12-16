// Paid calls that read a website or a page can take a minute or more before the API answers, so they
// must be given a long time. Checked with a stand-in client that records how each call was made.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createPlanner } from "../lib/plans.js";

function recorder(responses) {
  const calls = [];
  const answer = (method) => async (path, body, options) => {
    calls.push({ method, path, body, options });
    const hit = responses.find(([m, re]) => m === method && re.test(path));
    if (!hit) throw new Error(`no stub for ${method} ${path}`);
    return typeof hit[2] === "function" ? hit[2](body) : hit[2];
  };
  const client = { get: answer("GET"), post: answer("POST"), put: answer("PUT"), patch: answer("PATCH"), del: answer("DEL") };
  return { client, calls };
}
const spend = { record() {}, remainingMicros: () => Infinity };
const meta = { cost: { amount: "0.200000" } };
const done = { data: { status: "succeeded", score: 80 }, meta };

for (const [kind, params, route] of [
  ["page_audit", { brand: "acme.com", pageUrl: "https://acme.com/pricing" }, /page_audit$/],
  ["crawl", { brand: "acme.com" }, /crawl_insights$/],
]) {
  test(`${kind} start call is given a long time to answer`, async () => {
    const { client, calls } = recorder([["POST", route, { data: { id: "a1" }, meta }], ["GET", /(page_audit|crawl_insights)\/a1$/, done]]);
    const planner = createPlanner({ client, spend, pollMs: 1, sleep: async () => {} });
    await planner.execute({ kind, params }, () => {});
    const start = calls.find((c) => c.method === "POST");
    assert.ok(start.options.timeoutMs >= 120_000, `timeoutMs was ${start.options.timeoutMs}`);
    assert.equal(start.options.idempotent, true);
  });
}

test("the keep-answers fee counts toward what a content ideas run reports as billed", async () => {
  const { client } = recorder([
    ["GET", /runs\/latest$/, { data: { id: "r1", status: "succeeded", progress_total: 9 } }],
    ["PUT", /save_results$/, { data: { charged_usd: "0.001440" }, meta: { cost: { amount: "0.000000" } } }],
    ["POST", /content_ideas\/recommendations$/, { data: { id: "j1" }, meta: { cost: { amount: "0.060000" } } }],
    ["GET", /content_ideas\/status$/, { data: { completed_at: "2026-12-16T00:00:00Z" } }],
  ]);
  const planner = createPlanner({ client, spend, pollMs: 1, sleep: async () => {} });
  const plan = { kind: "ideas", params: { brand: "acme.com", runId: "r1" } };
  const result = await planner.execute(plan, () => {});
  assert.equal(result.billedMicros, 61_440);
});
