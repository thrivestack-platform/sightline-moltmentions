// The recommendations model: turns API results into the groups, counts and copy-ready prompts the
// Recommendations pages show. Pure functions, no browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { countByGroup, fixPrompt, ideaPrompt, priorityTag, splitIdeas, statusTag, toChecks } from "../public/views/rec-model.js";

const fix = (over = {}) => ({ check: "robots_txt_allows_ai_crawlers", section: "Access", priority: "high", status: "failed", what: "Whether robots.txt lets AI crawlers in.", why: "A blocked crawler cannot cite you.", code: "User-agent: GPTBot\nAllow: /", owner: "engineering", ...over });
const detail = (over = {}) => ({ id: "a1", pageUrl: "https://acme.com/pricing", score: 72, fixes: [fix()], ...over });

test("crawl checks become the crawl group, in the order the API returned them", () => {
  const checks = toChecks({ crawl: detail({ pageUrl: null, fixes: [fix({ check: "a" }), fix({ check: "b" })] }), audits: [] });
  assert.deepEqual(checks.map((c) => [c.g, c.t]), [["crawl", "a"], ["crawl", "b"]]);
});

test("page audit checks go to entity when the phase is entity, otherwise to content and SEO", () => {
  const checks = toChecks({ crawl: null, audits: [detail({ fixes: [fix({ phase: "entity", check: "schema" }), fix({ phase: "content", check: "faq" }), fix({ check: "no_phase" })] })] });
  assert.deepEqual(checks.map((c) => [c.g, c.t]), [["entity", "schema"], ["seo", "faq"], ["seo", "no_phase"]]);
});

test("a check keeps its page, owner, fix text and normalised status and priority", () => {
  const [c] = toChecks({ crawl: null, audits: [detail({ fixes: [fix({ status: "warning", priority: "medium" })] })] });
  assert.equal(c.pu, "https://acme.com/pricing");
  assert.equal(c.own, "engineering");
  assert.equal(c.code, "User-agent: GPTBot\nAllow: /");
  assert.equal(c.s, "WARN");
  assert.equal(c.p, "MEDIUM");
});

test("statuses from the API all map to PASS, WARN or FAIL", () => {
  assert.equal(statusTag("failed").text, "FAIL");
  assert.equal(statusTag("FAIL").text, "FAIL");
  assert.equal(statusTag("warned").text, "WARN");
  assert.equal(statusTag("passed").text, "PASS");
  assert.equal(statusTag("something else").text, "FAIL");
});

test("priority tags map to a class and a label", () => {
  assert.deepEqual(priorityTag("high"), { cls: "high", text: "HIGH" });
  assert.deepEqual(priorityTag("medium"), { cls: "med", text: "MEDIUM" });
  assert.deepEqual(priorityTag("critical"), { cls: "crit", text: "CRITICAL" });
  assert.deepEqual(priorityTag("nonsense"), { cls: "low", text: "LOW" });
});

test("ideas split into owned (on-site) and earned", () => {
  const ideas = [{ id: 1, channel: "onsite" }, { id: 2, channel: "earned" }, { id: 3, channel: "owned" }];
  const { owned, earned } = splitIdeas(ideas);
  assert.deepEqual(owned.map((i) => i.id), [1, 3]);
  assert.deepEqual(earned.map((i) => i.id), [2]);
});

test("counts leave out passing checks and count ideas per channel", () => {
  const checks = toChecks({ crawl: detail({ pageUrl: null, fixes: [fix(), fix({ status: "passed" })] }), audits: [detail({ fixes: [fix({ phase: "entity" })] })] });
  const counts = countByGroup(checks, [{ channel: "onsite" }, { channel: "earned" }, { channel: "earned" }]);
  assert.deepEqual(counts, { crawl: 1, entity: 1, seo: 0, owned: 1, earned: 2, total: 5 });
});

test("the fix prompt names the check, the site, the page and carries the code", () => {
  const [c] = toChecks({ crawl: null, audits: [detail()] });
  const text = fixPrompt(c, "acme.com");
  for (const part of ["robots_txt_allows_ai_crawlers", "acme.com", "https://acme.com/pricing", "User-agent: GPTBot"]) assert.ok(text.includes(part), part);
});

test("the idea prompt differs for owned and earned and names the topic", () => {
  const idea = { title: "Add a comparison page", topic: "best invoicing software", rationale: "Rivals are cited, you are not.", winning: ["freshbooks.com"], contentType: "comparison page" };
  const owned = ideaPrompt(idea, "owned", "acme.com");
  const earned = ideaPrompt({ ...idea, title: "Get listed on G2", contentType: "listing" }, "earned", "acme.com");
  assert.ok(owned.includes("acme.com") && owned.includes("freshbooks.com") && owned.includes("best invoicing software"));
  assert.ok(owned.toLowerCase().includes("publish"));
  assert.ok(earned.toLowerCase().includes("outreach") || earned.toLowerCase().includes("message"));
  assert.notEqual(owned, earned);
});

// ---- Pieces for the Recommended Actions overview, sorting and most-cited sites ----
import { citedSites, draftMessage, sortByPriority, statusCounts, workflow } from "../public/views/rec-model.js";

test("statusCounts tallies passes, warns and fails over a group of checks", () => {
  const list = [{ s: "PASS" }, { s: "PASS" }, { s: "WARN" }, { s: "FAIL" }];
  assert.deepEqual(statusCounts(list), { pass: 2, warn: 1, fail: 1, total: 4 });
  assert.deepEqual(statusCounts([]), { pass: 0, warn: 0, fail: 0, total: 0 });
});

test("sortByPriority orders by priority, by name, or leaves the API order, without changing the input", () => {
  const list = [{ t: "b_check", p: "LOW" }, { t: "a_check", p: "CRITICAL" }, { t: "c_check", p: "HIGH" }];
  assert.deepEqual(sortByPriority(list, "priority").map((c) => c.t), ["a_check", "c_check", "b_check"]);
  assert.deepEqual(sortByPriority(list, "name").map((c) => c.t), ["a_check", "b_check", "c_check"]);
  assert.deepEqual(sortByPriority(list, "default").map((c) => c.t), ["b_check", "a_check", "c_check"]);
  assert.equal(list[0].t, "b_check");
});

test("sortByPriority reads the priority of an idea as well as of a check", () => {
  const ideas = [{ title: "x", priority: "low" }, { title: "y", priority: "high" }];
  assert.deepEqual(sortByPriority(ideas, "priority").map((i) => i.title), ["y", "x"]);
});

test("workflow marks each step done by what was run and points the next buttons at what is left", () => {
  const none = workflow({ crawl: false, audits: false, ideas: false });
  assert.deepEqual(none.steps.map((s) => s.done), [false, false, false]);
  assert.deepEqual(none.next.map((n) => n.to), ["crawl", "entity"]);
  const some = workflow({ crawl: true, audits: false, ideas: true });
  assert.deepEqual(some.steps.map((s) => s.done), [true, false, true]);
  assert.deepEqual(some.next.map((n) => n.to), ["entity"]);
  assert.deepEqual(workflow({ crawl: true, audits: true, ideas: true }).next, []);
});

test("citedSites lists the most-cited domains other than the brand, skips the rivals already shown, and caps at five", () => {
  const domains = [
    { domain: "acme.com", retrievals: 90 }, { domain: "g2.com", retrievals: 40 }, { domain: "reddit.com", retrievals: 30 },
    { domain: "freshbooks.com", retrievals: 25 }, { domain: "forbes.com", retrievals: 20 }, { domain: "a.com", retrievals: 9 }, { domain: "b.com", retrievals: 8 },
  ];
  const out = citedSites(domains, "acme.com", ["freshbooks.com"]);
  assert.deepEqual(out.map((s) => s.domain), ["g2.com", "reddit.com", "forbes.com", "a.com", "b.com"]);
  assert.equal(out[0].retrievals, 40);
  assert.deepEqual(citedSites(undefined, "acme.com"), []);
});

test("draftMessage fills a fixed template by source type and keeps the brackets for the person to fill", () => {
  const idea = { sourceType: "UGC", topic: "invoicing", sourceUrl: "https://www.reddit.com/r/x" };
  const ugc = draftMessage(idea, "Acme");
  assert.match(ugc, /Disclosure: I work at Acme/);
  assert.match(ugc, /\[/);
  assert.match(draftMessage({ sourceType: "Reference", sourceUrl: "https://g2.com/c" }, "Acme"), /listed on g2\.com/);
  assert.match(draftMessage({}, "Acme"), /Hi \[name\]/);
});
