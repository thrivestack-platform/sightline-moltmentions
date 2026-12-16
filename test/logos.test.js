// Logo lookup: only real domains are fetched, only small PNGs are kept, answers are cached, failures are remembered briefly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createLogoService, isLogoDomain } from "../lib/logos.js";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const okResponse = (body = PNG, type = "image/png") =>
  new Response(body, { status: 200, headers: { "content-type": type } });

test("isLogoDomain accepts plain domains and rejects anything else", () => {
  for (const d of ["stripe.com", "docs.airbyte.com", "zapier.co.uk", "xn--bcher-kva.example"]) assert.equal(isLogoDomain(d), true, d);
  for (const d of ["", "localhost", "127.0.0.1", "a b.com", "https://stripe.com", "stripe.com/path", "stripe.com:8080", "x@y.com", "-a.com", `${"a".repeat(64)}.com`, null, undefined, 42]) {
    assert.equal(isLogoDomain(d), false, String(d));
  }
});

test("fetches a favicon once and serves it from the cache after that", async () => {
  const urls = [];
  const logos = createLogoService({ fetchImpl: async (u) => (urls.push(String(u)), okResponse()) });
  const first = await logos.get("stripe.com");
  const second = await logos.get("STRIPE.com");
  assert.equal(first.type, "image/png");
  assert.deepEqual(first.body, PNG);
  assert.deepEqual(second.body, PNG);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^https:\/\/t1\.gstatic\.com\/faviconV2\?/);
  assert.match(urls[0], /url=https%3A%2F%2Fstripe\.com/);
});

test("a bad domain never reaches the network", async () => {
  let calls = 0;
  const logos = createLogoService({ fetchImpl: async () => (calls++, okResponse()) });
  assert.equal(await logos.get("127.0.0.1"), null);
  assert.equal(await logos.get("a.com/../x"), null);
  assert.equal(calls, 0);
});

test("anything that is not a small PNG is dropped", async () => {
  const big = Buffer.alloc(200 * 1024, 1);
  for (const res of [okResponse(PNG, "text/html"), okResponse(big), new Response("nope", { status: 404 })]) {
    const logos = createLogoService({ fetchImpl: async () => res });
    assert.equal(await logos.get("stripe.com"), null);
  }
});

test("a network error gives null, is remembered for a short while, then retried", async () => {
  let calls = 0;
  let clock = 1_000;
  const logos = createLogoService({
    fetchImpl: async () => { calls++; throw new Error("offline"); },
    now: () => clock,
    missTtlMs: 60_000,
  });
  assert.equal(await logos.get("stripe.com"), null);
  assert.equal(await logos.get("stripe.com"), null);
  assert.equal(calls, 1);
  clock += 61_000;
  assert.equal(await logos.get("stripe.com"), null);
  assert.equal(calls, 2);
});

test("cached logos expire after the hit lifetime", async () => {
  let calls = 0;
  let clock = 0;
  const logos = createLogoService({ fetchImpl: async () => (calls++, okResponse()), now: () => clock, hitTtlMs: 1_000 });
  await logos.get("stripe.com");
  clock = 500;
  await logos.get("stripe.com");
  clock = 1_500;
  await logos.get("stripe.com");
  assert.equal(calls, 2);
});

test("the cache is bounded", async () => {
  const logos = createLogoService({ fetchImpl: async () => okResponse(), maxEntries: 2 });
  for (const d of ["a.com", "b.com", "c.com"]) await logos.get(d);
  assert.equal(logos.size(), 2);
});
