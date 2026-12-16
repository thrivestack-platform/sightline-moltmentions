// Links built from API data must be web links. A javascript: or data: address in a link would
// run when clicked, so only http and https are allowed through.
import assert from "node:assert/strict";
import { test } from "node:test";
import { safeHttpUrl } from "../public/views/safe-url.js";

test("http and https links pass through unchanged", () => {
  assert.equal(safeHttpUrl("https://acme.com/pricing"), "https://acme.com/pricing");
  assert.equal(safeHttpUrl("HTTP://acme.com"), "HTTP://acme.com");
});

test("other schemes, relative paths and junk give null", () => {
  for (const bad of ["javascript:alert(1)", " javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<b>", "vbscript:x", "//evil.com", "/pricing", "acme.com", "", null, undefined, 42, {}]) {
    assert.equal(safeHttpUrl(bad), null, String(bad));
  }
});

test("a scheme hidden behind control characters is rejected", () => {
  assert.equal(safeHttpUrl("java\tscript:alert(1)"), null);
  assert.equal(safeHttpUrl("\u0000javascript:alert(1)"), null);
});
