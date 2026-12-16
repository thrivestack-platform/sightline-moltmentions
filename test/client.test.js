// Client tests: how the API client reads the API's real error format, retries when the API says
// "too many requests", and spaces calls out so a page that needs many reads stays under the limit.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, createClient, createLimiter } from "../lib/client.js";
import { describeError } from "../lib/errors.js";

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const gatewayError = (status, code, message, details = {}) => json(status, { success: false, error: { code, status_code: status, message, details, timestamp: "2026-12-16T00:00:00Z" } });
const noSleep = async () => {};

test("an API error with code and message keeps both", async () => {
  const client = createClient({ apiKey: "k", fetchImpl: async () => gatewayError(401, "INVALID_API_KEY", "The key sent with this request was not recognised."), sleep: noSleep });
  await assert.rejects(client.get("/v1/account/brands"), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 401);
    assert.equal(e.code, "INVALID_API_KEY");
    assert.match(e.description, /not recognised/);
    return true;
  });
});

test("an API error with name, description and solution still works", async () => {
  const client = createClient({ apiKey: "k", fetchImpl: async () => json(409, { error: { name: "RUN_IN_PROGRESS", description: "A run is active.", solution: "Wait." } }), sleep: noSleep });
  await assert.rejects(client.get("/x"), (e) => e.code === "RUN_IN_PROGRESS" && e.description === "A run is active." && e.solution === "Wait.");
});

test("a rejected key is shown to the person as a clear message, not a generic one", async () => {
  const client = createClient({ apiKey: "k", fetchImpl: async () => gatewayError(401, "INVALID_API_KEY", "not recognised"), sleep: noSleep });
  const error = await client.get("/x").catch((e) => e);
  const shown = describeError(error);
  assert.equal(shown.code, "INVALID_API_KEY");
  assert.match(shown.message, /key was not accepted/);
});

test("too many requests: waits as told, tries again and succeeds", async () => {
  let calls = 0;
  const waits = [];
  const fetchImpl = async () => (++calls < 3 ? gatewayError(429, "RATE_LIMITED", "slow down", { retry_after_sec: 2 }) : json(200, { data: "ok" }));
  const client = createClient({ apiKey: "k", fetchImpl, sleep: async (ms) => void waits.push(ms) });
  assert.deepEqual(await client.get("/x"), { data: "ok" });
  assert.equal(calls, 3);
  assert.deepEqual(waits.filter((ms) => ms >= 1000), [2000, 2000]);
});

test("a retry after 429 reuses the same idempotency key, so a paid call is never paid twice", async () => {
  const keys = [];
  let calls = 0;
  const fetchImpl = async (url, init) => {
    keys.push(init.headers["Idempotency-Key"]);
    return ++calls === 1 ? gatewayError(429, "RATE_LIMITED", "slow down", { retry_after_sec: 1 }) : json(200, { data: { id: "run_1" } });
  };
  const client = createClient({ apiKey: "k", fetchImpl, sleep: noSleep });
  await client.post("/v1/answers/runs", { brand_domain: "acme.com" }, { idempotent: true });
  assert.equal(keys.length, 2);
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
});

test("too many requests that never clear ends as a clear rate limit message", async () => {
  let calls = 0;
  const client = createClient({ apiKey: "k", fetchImpl: async () => (++calls, gatewayError(429, "RATE_LIMITED", "slow down", { retry_after_sec: 1 })), sleep: noSleep });
  const error = await client.get("/x").catch((e) => e);
  assert.equal(calls, 4);
  assert.equal(error.status, 429);
  const shown = describeError(error);
  assert.equal(shown.code, "RATE_LIMITED");
  assert.match(shown.message, /busy|too many/i);
});

test("a long Retry-After is capped, so a page never hangs for minutes", async () => {
  const waits = [];
  let calls = 0;
  const fetchImpl = async () => (++calls === 1 ? gatewayError(429, "RATE_LIMITED", "slow", { retry_after_sec: 600 }) : json(200, { data: 1 }));
  const client = createClient({ apiKey: "k", fetchImpl, sleep: async (ms) => void waits.push(ms) });
  await client.get("/x");
  assert.ok(Math.max(...waits) <= 10_000);
});

test("the limiter lets a burst through, then spaces calls out", async () => {
  const limiter = createLimiter({ capacity: 3, perSecond: 100 });
  const started = Date.now();
  await Promise.all(Array.from({ length: 8 }, () => limiter.take()));
  const elapsed = Date.now() - started;
  assert.ok(elapsed >= 40, `8 takes with a burst of 3 at 100 a second should take about 50 ms, took ${elapsed}`);
});

test("a page that needs 22 reads is spaced under the API's burst of 20", async () => {
  const stamps = [];
  const client = createClient({ apiKey: "k", fetchImpl: async () => (stamps.push(Date.now()), json(200, { data: 1 })), limiter: createLimiter({ capacity: 15, perSecond: 8 }) });
  await Promise.all(Array.from({ length: 22 }, () => client.get("/x")));
  const first = stamps[0];
  assert.ok(stamps.filter((t) => t - first < 100).length <= 16, "no more than the burst allowance in the first moments");
  assert.equal(stamps.length, 22);
});

test("a slow call can be given more time than the default, only for that call", async () => {
  const slow = () => new Promise((resolve) => setTimeout(() => resolve(json(200, { data: "ok" })), 60));
  const fetchImpl = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "TimeoutError" })));
    slow().then(resolve);
  });
  const client = createClient({ apiKey: "k", fetchImpl, timeoutMs: 20, sleep: noSleep });
  await assert.rejects(client.post("/x", {}), (e) => e.code === "REQUEST_TIMEOUT");
  const res = await client.post("/x", {}, { timeoutMs: 500 });
  assert.equal(res.data, "ok");
});
