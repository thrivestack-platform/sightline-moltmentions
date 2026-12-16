// The recommendations model. It turns the API results (crawl insights, page audits, content ideas)
// into the groups, counts and copy-ready prompts that the Recommendations pages draw. No DOM here.

const PRIORITY = { CRITICAL: ["crit", "CRITICAL"], HIGH: ["high", "HIGH"], MED: ["med", "MEDIUM"], MEDIUM: ["med", "MEDIUM"], LOW: ["low", "LOW"] };

export function priorityTag(priority) {
  const [cls, text] = PRIORITY[String(priority ?? "").toUpperCase()] ?? ["low", "LOW"];
  return { cls, text };
}

export function statusTag(status) {
  const s = String(status ?? "").toUpperCase();
  if (s.startsWith("PASS")) return { cls: "pass", text: "PASS" };
  if (s.startsWith("WARN")) return { cls: "warn", text: "WARN" };
  return { cls: "fail", text: "FAIL" };
}

const checkOf = (group, pageUrl) => (f) => ({
  g: group(f),
  t: f.check,
  p: priorityTag(f.priority).text,
  s: statusTag(f.status).text,
  what: f.what,
  why: f.why,
  code: f.code,
  url: f.url ?? null,
  pu: f.pageUrl ?? pageUrl ?? null,
  pl: f.pageLabel ?? null,
  own: f.owner ?? "",
  section: f.section ?? "",
});

// Crawl insights are site-wide. Page audit checks are entity signals or content and SEO checks.
export function toChecks({ crawl, audits }) {
  const fromCrawl = (crawl?.fixes ?? []).map(checkOf(() => "crawl", crawl?.pageUrl));
  const fromAudits = (audits ?? []).flatMap((a) =>
    (a.fixes ?? []).map(checkOf((f) => (String(f.phase ?? "").toLowerCase() === "entity" ? "entity" : "seo"), a.pageUrl)));
  return [...fromCrawl, ...fromAudits];
}

export function splitIdeas(ideas) {
  const list = ideas ?? [];
  const isEarned = (i) => String(i.channel ?? "").toLowerCase() === "earned";
  return { owned: list.filter((i) => !isEarned(i)), earned: list.filter(isEarned) };
}

export function countByGroup(checks, ideas) {
  const open = (g) => checks.filter((c) => c.g === g && c.s !== "PASS").length;
  const { owned, earned } = splitIdeas(ideas);
  const counts = { crawl: open("crawl"), entity: open("entity"), seo: open("seo"), owned: owned.length, earned: earned.length };
  return { ...counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
}

export function fixPrompt(check, domain) {
  const where = check.pu ? `the page ${check.pu}` : `the whole site ${domain}`;
  return [
    `Fix this AI-visibility issue on ${domain}.`,
    `Check: ${check.t} (${check.p.toLowerCase()} priority, currently ${check.s}).`,
    `Applies to: ${where}.`,
    check.what ? `What it checks: ${check.what}` : "",
    check.why ? `Why it matters: ${check.why}` : "",
    check.code ? `Suggested change:\n${check.code}` : "",
    "Make the change, then tell me what you changed so I can re-run the check.",
  ].filter(Boolean).join("\n");
}

export function ideaPrompt(idea, kind, domain) {
  const rivals = (idea.winning ?? []).length ? `Engines cite these sites instead: ${idea.winning.join(", ")}.` : "";
  const head = `Recommendation for ${domain}: ${idea.title}.`;
  const common = [idea.topic ? `Topic: ${idea.topic}.` : "", idea.rationale ? `Why: ${idea.rationale}` : "", rivals].filter(Boolean);
  if (kind === "earned") {
    return [head, ...common, `Draft a short outreach message for this placement (${idea.contentType ?? "mention"}). Keep [brackets] where I need to fill in details.`].join("\n");
  }
  return [head, ...common, `Write and publish the ${idea.contentType ?? "page"} on ${domain}, answering the question directly before anything else. Start with an outline.`].join("\n");
}

// ---- Counts, sorting and the workflow timeline ----
export function statusCounts(checks) {
  const n = (s) => checks.filter((c) => c.s === s).length;
  return { pass: n("PASS"), warn: n("WARN"), fail: n("FAIL"), total: checks.length };
}

const RANK = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, MED: 2, LOW: 3 };
const rankOf = (item) => RANK[String(item.p ?? item.priority ?? "").toUpperCase()] ?? 3;
const nameOf = (item) => String(item.t ?? item.title ?? "").toLowerCase();

// "priority" puts the most urgent first, "name" is A to Z, "default" keeps the order the API gave.
// Always a new list; the sort is stable so equal priorities keep their API order.
export function sortByPriority(list, mode = "priority") {
  const copy = [...list];
  if (mode === "priority") return copy.sort((a, b) => rankOf(a) - rankOf(b));
  if (mode === "name") return copy.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  return copy;
}

// The Completed / Still to do timeline on the overview, and the buttons that start what is left.
export function workflow({ crawl, audits, ideas }) {
  const steps = [
    { label: "Scanned your site", done: Boolean(crawl) },
    { label: "Audited a page", done: Boolean(audits) },
    { label: "Wrote content ideas", done: Boolean(ideas) },
  ];
  const next = [
    ...(crawl ? [] : [{ label: "Scan my site", to: "crawl" }]),
    ...(audits ? [] : [{ label: "Audit a page", to: "entity" }]),
  ];
  return { steps, next };
}

// The sites AI cites most, apart from the brand and the rivals already listed for the idea.
export function citedSites(domains, ownDomain, skip = []) {
  const hidden = new Set([ownDomain, ...skip].map((d) => String(d).toLowerCase()));
  return (domains ?? [])
    .filter((d) => !hidden.has(String(d.domain).toLowerCase()))
    .slice(0, 5)
    .map((d) => ({ domain: d.domain, retrievals: d.retrievals ?? 0 }));
}

const hostOf = (url) => /^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(String(url ?? ""))?.[1] ?? "";

// A fixed message to start an earned placement from. It is a template, not written by AI: the
// brackets are for the person to fill in before anything is sent.
export function draftMessage(idea, brandName) {
  const topic = idea.topic || "[the topic]";
  const host = hostOf(idea.sourceUrl);
  switch (idea.sourceType) {
    case "UGC":
      return `Disclosure: I work at ${brandName}.\n\n[One line on what you do and for whom.]\n\nOn ${topic}: [one concrete example or number from a customer].\n\nHappy to answer questions here.`;
    case "Reference":
      return `Hi,\n\nWe'd like ${brandName} listed${host ? ` on ${host}` : ""} for ${topic}. You can verify us here: [docs, pricing or case study link].\n\nThanks,\n[Your name]`;
    case "Institutional":
      return `Hello,\n\n${brandName} [what you do, for whom]. We'd like to be added to your ${topic} resources. [Link to a page that supports it.]\n\nThanks,\n[Your name]`;
    default:
      return `Hi [name],\n\nI read your piece${host ? ` on ${host}` : ""} about ${topic}. I'm at ${brandName}: [what you do, for whom].\n\nIf it helps an update, I can share [a data point or customer story].\n\nThanks,\n[Your name]`;
  }
}
