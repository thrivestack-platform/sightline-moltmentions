// How the Brand kit page reads a saved kit: which facts and chip groups it has, and how a competitor is named.
import assert from "node:assert/strict";
import { test } from "node:test";
import { competitorChip, kitView } from "../public/views/kit-model.js";

test("competitorChip splits the domain from the other names the API saves in brackets", () => {
  assert.deepEqual(competitorChip("make.com[Make, Integromat]"), { domain: "make.com", names: ["Make", "Integromat"] });
  assert.deepEqual(competitorChip("stripe.com"), { domain: "stripe.com", names: [] });
  assert.deepEqual(competitorChip("  Zapier.com [Zapier] "), { domain: "zapier.com", names: ["Zapier"] });
  assert.deepEqual(competitorChip(""), { domain: "", names: [] });
});

test("kitView lists only the facts that have a value, in a fixed order", () => {
  const view = kitView({ industry: "Fintech", business_model: "b2b_saas", occupation: "Finance leads", hq_country_code: "us", language: "English" });
  assert.deepEqual(view.facts, [["Industry", "Fintech"], ["Business model", "b2b_saas"], ["Who buys", "Finance leads"], ["Home market", "US"], ["Language", "English"]]);
  assert.deepEqual(kitView({ industry: "  " }).facts, []);
});

test("kitView keeps the description and the reason buyers choose you", () => {
  const view = kitView({ description: "We invoice.", value_offering: "Fast." });
  assert.equal(view.about, "We invoice.");
  assert.equal(view.why, "Fast.");
  assert.equal(kitView({}).about, "");
});

test("kitView groups the chip lists and drops empty ones", () => {
  const view = kitView({
    target_markets: ["US", "UK"],
    customer_segments: ["Freelancers"],
    products_and_services: [],
    ai_topics: ["invoicing software", ""],
    brand_identity: ["friendly"],
  });
  assert.deepEqual(view.lists.map((l) => [l.key, l.items]), [
    ["target_markets", ["US", "UK"]],
    ["customer_segments", ["Freelancers"]],
    ["ai_topics", ["invoicing software"]],
    ["brand_identity", ["friendly"]],
  ]);
});

test("kitView turns competitors into chips and copes with a missing kit", () => {
  assert.deepEqual(kitView({ competitors: ["make.com[Make]", "zapier.com"] }).competitors, [
    { domain: "make.com", names: ["Make"] },
    { domain: "zapier.com", names: [] },
  ]);
  const empty = kitView(undefined);
  assert.deepEqual([empty.about, empty.why, empty.facts, empty.lists, empty.competitors], ["", "", [], [], []]);
});

import { kitView as view2, signalSummary } from "../public/views/kit-model.js";

test("personas read as names whether the kit holds plain strings or objects, and blanks are dropped", () => {
  assert.deepEqual(view2({ personas: ["Finance manager", " ", "Freelancer"] }).personas, [{ name: "Finance manager", note: "" }, { name: "Freelancer", note: "" }]);
  assert.deepEqual(view2({ personas: [{ name: "Owner", description: "Runs an agency" }, { title: "CFO" }] }).personas, [{ name: "Owner", note: "Runs an agency" }, { name: "CFO", note: "" }]);
  assert.deepEqual(view2({}).personas, []);
});

test("signalSummary counts what went into the kit and what came out of it", () => {
  const kit = { industry: "Invoicing", business_model: "SaaS", hq_country_code: "us", target_markets: ["US"], language: "English", customer_segments: ["a", "b"], competitors: ["x.com", "y.com"], personas: ["p"], ai_topics: ["t1", "t2", "t3"] };
  const s = signalSummary(view2(kit), 12, { commercial: 7 });
  assert.equal(s.competitors, 2);
  assert.equal(s.personas, 1);
  assert.equal(s.topics, 3);
  assert.equal(s.prompts, 12);
  assert.equal(s.commercial, 7);
  assert.equal(s.informational, 5);
  assert.equal(s.signalsIn, 5 + 2 + 1 + 2);
});
