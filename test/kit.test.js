// Turning the profile the API builds from a website into what Sightline saves. The API's build call
// returns the profile without saving it, so Sightline saves it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { kitFromBuild } from "../lib/kit.js";

const built = {
  brand_domain: "acme.com", brand_id: "b1", step_id: null, cached: false, enriched_at: "2026-12-16T00:00:00Z",
  description: "Invoicing software.", industry: "Financial software", value_offering: "Get paid faster.",
  competitors: ["freshbooks.com", "quickbooks.intuit.com"],
  ai_topics: [{ topic: "invoicing software", recommended: true }, { topic: "late payment reminders", recommended: false }],
  hq_country_code: "US", brand_identity: ["friendly"], products_and_services: ["Invoicing"], target_markets: ["US"],
  customer_segments: ["Agencies"], occupation: "Finance managers", business_model: "B2B SaaS", personas: ["Finance manager"],
  intent_informational: 40, intent_commercial: 40, intent_transactional: 20, company_scale: "smb", generated: [{}],
};

test("the profile keeps its text and list fields, and topics become plain strings", () => {
  const kit = kitFromBuild(built);
  assert.equal(kit.description, "Invoicing software.");
  assert.deepEqual(kit.competitors, ["freshbooks.com", "quickbooks.intuit.com"]);
  assert.deepEqual(kit.ai_topics, ["invoicing software", "late payment reminders"]);
  assert.equal(kit.hq_country_code, "US");
});

test("it carries the intent split only when the three add up to 100", () => {
  const kept = kitFromBuild(built);
  assert.deepEqual([kept.intent_informational, kept.intent_commercial, kept.intent_transactional], [40, 40, 20]);
  const off = kitFromBuild({ ...built, intent_transactional: 5 });
  assert.equal(off.intent_informational, undefined);
});

test("bookkeeping and unsaveable fields are left out", () => {
  const kit = kitFromBuild(built);
  for (const key of ["brand_id", "brand_domain", "step_id", "cached", "enriched_at", "generated", "personas", "company_scale"]) assert.equal(key in kit, false, key);
});

test("empty values and oversize lists are dropped or trimmed to what the API accepts", () => {
  const kit = kitFromBuild({ ...built, description: "  ", industry: null, competitors: Array.from({ length: 80 }, (_, i) => `c${i}.com`), brand_identity: Array.from({ length: 40 }, (_, i) => `t${i}`) });
  assert.equal("description" in kit, false);
  assert.equal("industry" in kit, false);
  assert.equal(kit.competitors.length, 50);
  assert.equal(kit.brand_identity.length, 20);
});

test("a build that returned nothing usable gives an empty object, not an error", () => {
  assert.deepEqual(kitFromBuild({}), {});
  assert.deepEqual(kitFromBuild(undefined), {});
});
