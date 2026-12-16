// Server tests: routes, the cost gate and the safety checks, all against the fake API in mock/mock-api.js.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createClient } from "../lib/client.js";
import { createPlanner } from "../lib/plans.js";
import { createSpendTracker } from "../lib/spend.js";
import { createMockApi } from "../mock/mock-api.js";
import { createApp } from "../server.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEY = "test-secret-key-123";
const mock = createMockApi({ apiKey: KEY });
let app;
let origin;
let spend;

before(async () => {
  const client = createClient({ apiKey: KEY, baseUrl: await mock.start() });
  spend = createSpendTracker({ capMicros: 5_000_000 });
  const planner = createPlanner({ client, spend, pollMs: 5, sleep: async () => {} });
  app = http.createServer(createApp({ client, spend, planner }));
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${app.address().port}`;
});
after(async () => {
  app.close();
  await mock.stop();
});

const call = (method, url, body) =>
  fetch(origin + url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
const json = async (res) => (await res.json()).data;
const brand = "acme.com";

test("security headers are on pages and API answers", async () => {
  for (const url of ["/", "/api/bootstrap"]) {
    const res = await call("GET", url);
    assert.match(res.headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
  }
});

test("only the app files are served", async () => {
  assert.equal((await call("GET", "/")).status, 200);
  assert.equal((await call("GET", "/views/overview.js")).status, 200);
  for (const url of ["/server.js", "/.env", "/package.json", "/lib/client.js", "/views/../server.js"]) {
    assert.equal((await call("GET", url)).status, 404, url);
  }
});

test("bootstrap lists brands and engines, and never carries the key", async () => {
  const res = await call("GET", "/api/bootstrap");
  const text = await res.text();
  assert.ok(!text.includes(KEY));
  const data = JSON.parse(text).data;
  assert.equal(data.brands[0].domain, brand);
  assert.ok(data.engines.length >= 3);
  assert.equal(data.cap.capMicros, 5_000_000);
});

test("read pages return data for the seeded brand", async () => {
  for (const page of ["status", "kit", "overview", "prompts", "competitors", "sources", "actions"]) {
    const res = await call("GET", `/api/${page}?brand=${brand}`);
    assert.equal(res.status, 200, page);
  }
  const prompts = await json(await call("GET", `/api/prompts?brand=${brand}`));
  assert.equal(prompts.length, 24);
  assert.equal((await call("GET", "/api/spend")).status, 200);
});

test("bad input is a 400 with a plain message", async () => {
  const res = await call("GET", "/api/overview?brand=not%20a%20domain");
  assert.equal(res.status, 400);
  assert.ok((await res.json()).error.message.length > 5);
  const bad = await call("POST", "/api/plan", { kind: "run", brand, engines: ["not-an-engine"] });
  assert.equal(bad.status, 400);
  const evil = await call("POST", "/api/plan", { kind: "page_audit", brand, pageUrl: "https://evil.example/x" });
  assert.equal(evil.status, 400);
});

test("a quote is free and charges nothing", async () => {
  const before = mock.state.balanceMicros;
  const plan = await json(await call("POST", "/api/plan", { kind: "run", brand, engines: ["chatgpt"] }));
  assert.ok(plan.quote.totalMicros > 0);
  assert.equal(mock.state.balanceMicros, before);
});

test("running with the wrong amount is refused and spends nothing", async () => {
  const before = mock.state.balanceMicros;
  const plan = await json(await call("POST", "/api/plan", { kind: "run", brand, engines: ["chatgpt"] }));
  const res = await call("POST", "/api/run", { planId: plan.planId, confirmedMicros: plan.quote.totalMicros - 1 });
  assert.equal(res.status, 409);
  assert.equal(mock.state.balanceMicros, before);
});

test("a confirmed plan runs once, bills the quote, and cannot be reused", async () => {
  const before = mock.state.balanceMicros;
  const plan = await json(await call("POST", "/api/plan", { kind: "run", brand, engines: ["chatgpt"] }));
  const body = { planId: plan.planId, confirmedMicros: plan.quote.totalMicros };
  const started = await call("POST", "/api/run", body);
  assert.equal(started.status, 202);
  const { jobId } = await json(started);
  for (let i = 0; i < 400; i += 1) {
    const job = await json(await call("GET", `/api/jobs/${jobId}`));
    if (job.status === "done") {
      assert.equal(job.result.billedMicros, plan.quote.totalMicros);
      break;
    }
    assert.notEqual(job.status, "failed", JSON.stringify(job.error));
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(before - mock.state.balanceMicros, plan.quote.totalMicros);
  assert.equal((await call("POST", "/api/run", body)).status, 409);
});

test("a run is refused, uncharged, if the prompt count changed after the quote", async () => {
  const plan = await json(await call("POST", "/api/plan", { kind: "run", brand, engines: ["chatgpt"] }));
  const before = mock.state.balanceMicros;
  const list = await json(await call("GET", `/api/prompts?brand=${brand}`));
  await call("DELETE", `/api/prompts/${list[0].id}?brand=${brand}`, {});
  const started = await call("POST", "/api/run", { planId: plan.planId, confirmedMicros: plan.quote.totalMicros });
  const { jobId } = await json(started);
  let job;
  for (let i = 0; i < 200; i += 1) {
    job = await json(await call("GET", `/api/jobs/${jobId}`));
    if (job.status !== "running") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(job.status, "failed");
  assert.match(job.error.message, /prompts changed/);
  assert.equal(mock.state.balanceMicros, before);
});

test("the daily limit blocks a plan that would pass it", async () => {
  spend.record(spend.remainingMicros() - 1000);
  const plan = await json(await call("POST", "/api/plan", { kind: "run", brand, engines: ["chatgpt", "gemini", "google-ai-overview"] }));
  assert.equal(plan.quote.capped, true);
  const res = await call("POST", "/api/run", { planId: plan.planId, confirmedMicros: plan.quote.totalMicros });
  assert.equal(res.status, 409);
  assert.equal(spend.remainingMicros(), 1000);
});

test("without a key the real server explains and exits", async () => {
  // The server reads a key file from its working directory, so run it from an empty folder. That way
  // the test passes on a computer that already has a real key set up.
  const empty = await mkdtemp(path.join(os.tmpdir(), "sightline-nokey-"));
  const out = await new Promise((resolve) =>
    execFile(process.execPath, [path.join(ROOT, "server.js")], { cwd: empty, env: { PATH: process.env.PATH, NODE_ENV: "test" } }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stderr })),
  ).finally(() => rm(empty, { recursive: true, force: true }));
  assert.equal(out.code, 1);
  assert.match(out.stderr, /MOLTMENTIONS_API_KEY is not set/);
});

test("a request with a foreign Host header is refused (DNS rebinding)", async () => {
  const res = await new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: app.address().port, path: "/api/bootstrap", headers: { Host: "evil.example" } }, resolve);
    req.on("error", reject);
    req.end();
  });
  assert.equal(res.statusCode, 403);
  res.resume();
});

test("writes from another site, or without JSON, are refused", async () => {
  const body = JSON.stringify({ kind: "run", brand, engines: ["chatgpt"] });
  const cross = await fetch(origin + "/api/plan", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body });
  assert.equal(cross.status, 403);
  const form = await fetch(origin + "/api/plan", { method: "POST", headers: { "Content-Type": "text/plain" }, body });
  assert.equal(form.status, 403);
});
