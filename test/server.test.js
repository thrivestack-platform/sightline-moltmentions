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
  const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const logos = { get: async (domain) => (domain === "acme.com" ? { type: "image/png", body: PNG } : null) };
  app = http.createServer(createApp({ client, spend, planner, logos }));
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
  assert.equal((await call("GET", "/views/brands.js")).status, 200);
  assert.equal((await call("GET", "/routes.js")).status, 200);
  assert.equal((await call("GET", "/chrome.js")).status, 200);
  assert.equal((await call("GET", "/views/gauge.js")).status, 200);
  assert.equal((await call("GET", "/views/tier.js")).status, 200);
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
  for (const page of ["status", "kit", "overview", "prompts", "competitors", "sources", "recommendations"]) {
    const res = await call("GET", `/api/${page}?brand=${brand}`);
    assert.equal(res.status, 200, page);
  }
  const prompts = await json(await call("GET", `/api/prompts?brand=${brand}`));
  assert.equal(prompts.length, 24);
  assert.equal((await call("GET", "/api/spend")).status, 200);
});

test("recommendations bundles the latest crawl, page audits and content ideas", async () => {
  const data = await json(await call("GET", `/api/recommendations?brand=${brand}`));
  assert.equal(data.crawl.fixes.length, 3);
  assert.equal(data.audits.length, 1);
  assert.equal(data.audits[0].pageUrl, "https://acme.com/pricing");
  assert.equal(data.audits[0].fixes[0].check, "robots_txt_allows_ai_crawlers");
  assert.equal(data.ideas.length, 6);
  assert.equal(data.ideas.filter((i) => i.channel === "earned").length, 3);
  assert.ok(data.at, "carries the date of the latest result");
});

test("reading a website builds the profile and saves it, because the API's build call does not", async () => {
  const created = await call("POST", "/api/brands", { domain: "newco.test", name: "Newco" });
  assert.equal(created.status, 201);
  assert.equal((await json(await call("GET", "/api/kit?brand=newco.test"))).description ?? "", "");
  const plan = await json(await call("POST", "/api/plan", { kind: "build_kit", brand: "newco.test" }));
  const { jobId } = await json(await call("POST", "/api/run", { planId: plan.planId, confirmedMicros: plan.quote.totalMicros }));
  for (let i = 0; i < 400; i += 1) {
    const job = await json(await call("GET", `/api/jobs/${jobId}`));
    if (job.status === "done") break;
    assert.notEqual(job.status, "failed", JSON.stringify(job.error));
    await new Promise((r) => setTimeout(r, 10));
  }
  const kit = await json(await call("GET", "/api/kit?brand=newco.test"));
  assert.match(kit.description, /Newco/);
  assert.ok(kit.competitors.length > 0);
  assert.ok(kit.ai_topics.length > 0 && typeof kit.ai_topics[0] === "string");
});

test("a competitor saved with aliases in brackets still counts as tracked by its domain", async () => {
  const before = (await json(await call("GET", `/api/kit?brand=${brand}`))).competitors;
  const first = (await json(await call("GET", `/api/competitors?brand=${brand}`))).appearing.find((a) => !a.you);
  assert.ok(first, "the demo brand has a competitor in its answers");
  await call("PUT", "/api/kit", { brand, competitors: [`${first.domain}[Alias One, Alias Two]`] });
  try {
    const after = await json(await call("GET", `/api/competitors?brand=${brand}`));
    assert.equal(after.appearing.find((a) => a.domain === first.domain).tracked, true);
  } finally {
    await call("PUT", "/api/kit", { brand, competitors: before });
  }
});

test("writing prompts runs the generation job, saves the prompts and turns them on", async () => {
  const before = mock.state.balanceMicros;
  const plan = await json(await call("POST", "/api/plan", { kind: "add_prompts", brand: "newco.test", topics: ["invoicing software", "late payment reminders"], count: 3 }));
  assert.equal(plan.quote.totalMicros, 6 * 30_000, "six prompts at the API's $0.03 each");
  const { jobId } = await json(await call("POST", "/api/run", { planId: plan.planId, confirmedMicros: plan.quote.totalMicros }));
  let job;
  for (let i = 0; i < 400; i += 1) {
    job = await json(await call("GET", `/api/jobs/${jobId}`));
    if (job.status !== "running") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(job.status, "done", JSON.stringify(job.error));
  assert.equal(before - mock.state.balanceMicros, plan.quote.totalMicros);
  const prompts = await json(await call("GET", "/api/prompts?brand=newco.test"));
  assert.equal(prompts.length, 6);
  assert.equal(prompts.filter((p) => p.topic === "invoicing software").length, 3);
});

test("removing a prompt deletes it by id through the API's delete route", async () => {
  const list = await json(await call("GET", "/api/prompts?brand=newco.test"));
  const res = await call("DELETE", `/api/prompts/${list[0].id}?brand=newco.test`, {});
  assert.equal(res.status, 200);
  assert.equal((await json(await call("GET", "/api/prompts?brand=newco.test"))).length, list.length - 1);
});

test("content ideas run end to end and bill what was quoted", async () => {
  const before = mock.state.balanceMicros;
  const plan = await json(await call("POST", "/api/plan", { kind: "ideas", brand }));
  const { jobId } = await json(await call("POST", "/api/run", { planId: plan.planId, confirmedMicros: plan.quote.totalMicros }));
  let job;
  for (let i = 0; i < 400; i += 1) {
    job = await json(await call("GET", `/api/jobs/${jobId}`));
    if (job.status !== "running") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(job.status, "done", JSON.stringify(job.error));
  assert.equal(before - mock.state.balanceMicros, plan.quote.totalMicros);
});

test("visibility reaches the page as a fraction, though the live API reports a percent", async () => {
  const o = await json(await call("GET", `/api/overview?brand=${brand}`));
  const all = [o.current.visibility, o.previous?.visibility, ...o.series.map((s) => s.visibility), ...o.engines.map((e) => e.visibility), ...o.losing.map((l) => l.visibility)];
  for (const v of all.filter((v) => v !== null && v !== undefined)) assert.ok(v >= 0 && v <= 1, `visibility ${v} is not a fraction`);
  const prompts = await json(await call("GET", `/api/prompts?brand=${brand}`));
  for (const p of prompts.filter((p) => p.visibility !== null)) assert.ok(p.visibility >= 0 && p.visibility <= 1, `prompt visibility ${p.visibility}`);
  assert.ok(o.current.visibility > 0, "the demo brand is visible somewhere");
});

test("content ideas first keep the latest run's answers, and the quote shows both steps", async () => {
  const plan = await json(await call("POST", "/api/plan", { kind: "ideas", brand }));
  assert.equal(plan.quote.lines.length, 2);
  assert.match(plan.quote.lines[0].label, /keep/i);
  assert.equal(plan.quote.lines[1].micros, 10 * 6_000, "ten recommendations at the API's price");
  assert.equal(plan.quote.totalMicros, plan.quote.lines[0].micros + plan.quote.lines[1].micros);
});

test("content ideas need a finished run to build from", async () => {
  await call("POST", "/api/brands", { domain: "norun.test", name: "Norun" });
  const res = await call("POST", "/api/plan", { kind: "ideas", brand: "norun.test" });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error.message, /run a check first/i);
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

test("/api/logo serves a cached PNG, 404s when there is none, and rejects bad domains", async () => {
  const hit = await call("GET", "/api/logo?domain=acme.com");
  assert.equal(hit.status, 200);
  assert.equal(hit.headers.get("content-type"), "image/png");
  assert.match(hit.headers.get("cache-control"), /max-age=\d+/);
  assert.equal(hit.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await hit.arrayBuffer()).byteLength, 16);

  assert.equal((await call("GET", "/api/logo?domain=nothing.example")).status, 404);
  for (const bad of ["", "localhost", "127.0.0.1", "a.com/x", "a.com:80"]) {
    assert.equal((await call("GET", `/api/logo?domain=${encodeURIComponent(bad)}`)).status, 400, bad);
  }
});

test("a prompt's answers carry the brands each engine named and the pages it cited", async () => {
  const prompts = await json(await call("GET", `/api/prompts?brand=${brand}`));
  assert.ok(prompts.length, "the demo brand has prompts");
  const answers = await json(await call("GET", `/api/prompts/${encodeURIComponent(prompts[0].id)}/answers?brand=${brand}`));
  assert.ok(answers.length, "the first prompt has answers");
  const [a] = answers;
  assert.ok(Array.isArray(a.brands) && a.brands.length, "brands named by the engine");
  assert.deepEqual(Object.keys(a.brands[0]).sort(), ["domain", "name", "own", "rank"]);
  assert.ok(answers.some((x) => x.brands.some((b) => b.own)), "your own brand is flagged somewhere");
  assert.ok(Array.isArray(a.citations));
});

test("/api/sources carries what the template's tables show: type, retrievals, share, brands, urls and totals", async () => {
  const data = await json(await call("GET", `/api/sources?brand=${brand}`));
  assert.ok(data.domains.length && data.pages.length);
  const d = data.domains[0];
  for (const key of ["domain", "type", "sourceClass", "retrievals", "share", "brands", "urls"]) assert.ok(key in d, `domain row has ${key}`);
  assert.equal(typeof d.brands, "number");
  assert.equal(typeof data.pages[0].brands, "number");
  assert.equal(typeof data.totals.domains, "number");
  assert.equal(typeof data.totals.pages, "number");
});

test("/api/prompts carries what the template's table shows: position, mentions, share of voice and who was named", async () => {
  const list = await json(await call("GET", `/api/prompts?brand=${brand}`));
  assert.ok(list.length);
  const p = list.find((x) => x.responses > 0);
  assert.ok(p, "at least one prompt has been measured");
  for (const key of ["position", "mentions", "myMentions", "citations", "shareOfVoice", "mentionDomains"]) assert.ok(key in p, `prompt has ${key}`);
  assert.ok(Array.isArray(p.mentionDomains));
  assert.equal(typeof p.mentions, "number");
  assert.ok(p.shareOfVoice === null || (p.shareOfVoice >= 0 && p.shareOfVoice <= 1));
});

test("/api/report gives the engines that answered and, per prompt, what each engine did", async () => {
  const r = await json(await call("GET", `/api/report?brand=${brand}`));
  assert.ok(r.engines.length >= 1);
  for (const key of ["id", "label", "visibility", "responses", "position", "citations", "mentions", "myMentions"]) assert.ok(key in r.engines[0], `engine has ${key}`);
  assert.ok(r.prompts.length);
  for (const p of r.prompts) assert.equal(p.e.length, r.engines.length, "one cell per engine");
  const cell = r.prompts.find((p) => p.responses > 0).e[0];
  for (const key of ["id", "v", "p", "n", "r"]) assert.ok(key in cell, `cell has ${key}`);
  assert.ok(Array.isArray(cell.n) && !cell.n.includes(brand), "the brand itself is not in the rivals named");
  assert.ok(r.kit && r.status && r.steps, "kit, status and workflow facts ride along");
  assert.equal(typeof r.steps.hasIdeas, "boolean");
});
