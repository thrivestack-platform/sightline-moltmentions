// The numbers behind the report pages (Overview, Topics, AI Engines, Competitors, Prompts at a glance),
// worked out from each prompt's per-engine results the same way the report template does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { brandShares, glanceTallies, matrixRows, topicRows, topicTable, workflowSteps } from "../public/views/report-model.js";

const cell = (v, p = null, n = [], r = 1) => ({ id: "x", v, p, n, r });
const prompt = (id, topic, e, extra = {}) => ({ id, text: `q ${id}`, topic, intent: "commercial", persona: "Buyer", visibility: 0.5, position: 2, citations: 1, ...extra, e });
const OWN = "acme.com";

const prompts = [
  prompt("a", "Invoicing", [cell(1, 1, ["wave.com"]), cell(0, null, ["wave.com", "bonsai.com"])]),
  prompt("b", "Invoicing", [cell(0, null, ["wave.com"]), cell(0, null, [])]),
  prompt("c", "Tax", [cell(1, 2, []), cell(1, 3, ["bonsai.com"])]),
];

test("brandShares counts the answers that name each brand, most first, and keeps your own flag", () => {
  const rows = brandShares(prompts, OWN);
  assert.deepEqual(rows.map((r) => [r.domain, r.answers, r.prompts, r.own]), [
    ["acme.com", 3, 2, true],
    ["wave.com", 3, 2, false],
    ["bonsai.com", 2, 2, false],
  ]);
  assert.equal(rows[0].share, 50); // 3 of 6 answers
});

test("brandShares ignores a cell with no responses", () => {
  const rows = brandShares([prompt("z", "T", [cell(1, 1, [], 0), cell(1, 1, [], 1)])], OWN);
  assert.equal(rows[0].answers, 1);
  assert.equal(rows[0].share, 100);
});

test("topicRows gives each brand's share of answers in a topic and marks the leader and a win", () => {
  const brands = ["acme.com", "wave.com", "bonsai.com"];
  const rows = topicRows(prompts, brands, OWN);
  assert.equal(rows.length, 2);
  const invoicing = rows.find((r) => r.topic === "Invoicing");
  assert.deepEqual(invoicing.shares, { "acme.com": 25, "wave.com": 75, "bonsai.com": 25 });
  assert.equal(invoicing.leader, "wave.com");
  assert.equal(invoicing.win, false);
  const tax = rows.find((r) => r.topic === "Tax");
  assert.equal(tax.leader, "acme.com");
  assert.equal(tax.win, true);
});

test("topicTable pools visibility by responses and sorts the weakest topic first", () => {
  const list = [
    prompt("a", "Invoicing", [cell(1, 1, [], 4)], { visibility: 1, responses: 4, position: 1, citations: 2 }),
    prompt("b", "Invoicing", [cell(0, null, [], 4)], { visibility: 0, responses: 4, position: null, citations: 0 }),
    prompt("c", "Tax", [cell(1, 2, [], 2)], { visibility: 1, responses: 2, position: 2, citations: 5 }),
  ];
  const rows = topicTable(list);
  assert.deepEqual(rows.map((r) => r.topic), ["Invoicing", "Tax"]);
  assert.equal(rows[0].visibility, 0.5);
  assert.equal(rows[0].position, 1);
  assert.equal(rows[0].citations, 2);
  assert.equal(rows[0].responses, 8);
  assert.equal(rows[1].visibility, 1);
});

test("matrixRows lists the weakest prompts first with one hit or miss per engine", () => {
  const list = [prompt("hi", "T", [cell(1, 1)], { visibility: 0.9 }), prompt("lo", "T", [cell(0)], { visibility: 0.1 }), prompt("none", "T", [cell(0)], { visibility: null })];
  const rows = matrixRows(list);
  assert.deepEqual(rows.map((r) => r.id), ["lo", "hi", "none"]);
  assert.deepEqual(rows[1].cells, [{ named: true, position: 1, answered: true }]);
  assert.equal(rows[0].cells[0].named, false);
});

test("glanceTallies counts prompts by intent, topic, persona and branding, most common first", () => {
  const list = [
    prompt("a", "Invoicing", [], { intent: "commercial", persona: "Owner", branding: "Non-branded" }),
    prompt("b", "Invoicing", [], { intent: "commercial", persona: "Owner", branding: "Names a rival" }),
    prompt("c", "Tax", [], { intent: "informational", persona: "Finance lead", branding: "Non-branded" }),
  ];
  const t = glanceTallies(list);
  assert.deepEqual(t.intent, [["commercial", 2], ["informational", 1]]);
  assert.deepEqual(t.topic, [["Invoicing", 2], ["Tax", 1]]);
  assert.deepEqual(t.persona, [["Owner", 2], ["Finance lead", 1]]);
  assert.deepEqual(t.branding, [["Non-branded", 2], ["Names a rival", 1]]);
});

test("workflowSteps marks the first four steps done once a run has finished", () => {
  const steps = workflowSteps({ stage: "done", hasIdeas: false, hasAudits: false }, { competitors: 4, personas: 3, prompts: 24, topics: 4, engines: 3, answers: 72 });
  assert.equal(steps.length, 7);
  assert.deepEqual(steps.map((s) => s.done), [true, true, true, true, false, false, false]);
  assert.equal(steps[1].detail, "24 buyer prompts written across 4 topics.");
  const early = workflowSteps({ stage: "prompts", hasIdeas: false, hasAudits: false }, { competitors: 0, personas: 0, prompts: 0, topics: 0, engines: 0, answers: 0 });
  assert.deepEqual(early.map((s) => s.done), [true, false, false, false, false, false, false]);
  const late = workflowSteps({ stage: "done", hasIdeas: true, hasAudits: true }, { competitors: 1, personas: 1, prompts: 1, topics: 1, engines: 1, answers: 1 });
  assert.deepEqual(late.map((s) => s.done), [true, true, true, true, true, true, false]);
});
