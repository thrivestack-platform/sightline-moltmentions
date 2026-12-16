// The numbers behind the report pages, worked out from each prompt's per-engine results the way the
// MoltMentions report template does. Pure functions, so they are tested without a page.
//
// A prompt row carries `e`, one cell per engine in the engine list's order:
//   { id, v: 1 if the engine named the brand else 0, p: its position or null, n: the rival domains it named, r: responses }

const answered = (cell) => (cell.r ?? 0) > 0;
const named = (cell, domain, own) => (own ? cell.v === 1 : (cell.n ?? []).includes(domain));
const sum = (list, pick) => list.reduce((s, x) => s + pick(x), 0);

// Every brand named in the answers, with how many answers and prompts name it. Most answers first, your own first on a tie.
export function brandShares(prompts, ownDomain) {
  const cells = prompts.flatMap((p) => p.e.filter(answered).map((c) => ({ p, c })));
  const domains = new Set([ownDomain, ...cells.flatMap(({ c }) => c.n ?? [])]);
  const rows = [...domains].map((domain) => {
    const own = domain === ownDomain;
    const hits = cells.filter(({ c }) => named(c, domain, own));
    return { domain, own, answers: hits.length, prompts: new Set(hits.map(({ p }) => p.id)).size, share: cells.length ? (hits.length / cells.length) * 100 : 0 };
  });
  return rows.sort((a, b) => b.answers - a.answers || Number(b.own) - Number(a.own));
}

// "Who wins each topic": each brand's share of the answers in a topic, who leads, and whether you do.
export function topicRows(prompts, brands, ownDomain) {
  const topics = [...new Set(prompts.map((p) => p.topic))];
  return topics.map((topic) => {
    const cells = prompts.filter((p) => p.topic === topic).flatMap((p) => p.e.filter(answered));
    const shares = Object.fromEntries(brands.map((d) => [d, cells.length ? (cells.filter((c) => named(c, d, d === ownDomain)).length / cells.length) * 100 : 0]));
    const leader = [...brands].sort((a, b) => shares[b] - shares[a])[0];
    return { topic, shares, leader, win: leader === ownDomain };
  });
}

// "Topics you win and lose": figures pooled from the raw answers, weakest first.
export function topicTable(prompts) {
  const topics = [...new Set(prompts.map((p) => p.topic))];
  const rows = topics.map((topic) => {
    const list = prompts.filter((p) => p.topic === topic);
    const responses = sum(list, (p) => p.responses ?? 0);
    const measured = list.filter((p) => typeof p.visibility === "number");
    const ranked = list.filter((p) => typeof p.position === "number");
    const weight = sum(ranked, (p) => p.responses ?? 1);
    return {
      topic,
      visibility: responses ? sum(measured, (p) => p.visibility * (p.responses ?? 0)) / responses : null,
      position: weight ? sum(ranked, (p) => p.position * (p.responses ?? 1)) / weight : null,
      citations: sum(list, (p) => p.citations ?? 0),
      responses,
    };
  });
  return rows.sort((a, b) => (a.visibility ?? 2) - (b.visibility ?? 2));
}

// "Which prompts name you on each engine": weakest prompts first, then one hit or miss per engine.
export function matrixRows(prompts) {
  const rank = (p) => (typeof p.visibility === "number" ? p.visibility : 2);
  return [...prompts]
    .sort((a, b) => rank(a) - rank(b))
    .map((p) => ({ id: p.id, text: p.text, cells: p.e.map((c) => ({ named: c.v === 1, position: c.p ?? null, answered: answered(c) })) }));
}

const tally = (prompts, pick) => {
  const counts = new Map();
  for (const p of prompts) {
    const key = pick(p);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
};

// "The panel at a glance": how the prompts split by intent, topic, buyer and branding.
export function glanceTallies(prompts) {
  return {
    intent: tally(prompts, (p) => p.intent),
    topic: tally(prompts, (p) => p.topic),
    persona: tally(prompts, (p) => p.persona),
    branding: tally(prompts, (p) => p.branding),
  };
}

// The seven-step workflow on the Overview cover. The last step (traffic and revenue) is not part of this API, so it stays open.
export function workflowSteps(status, counts) {
  const stage = status?.stage ?? "kit";
  const afterKit = stage !== "kit";
  const afterPrompts = stage === "run" || stage === "done";
  return [
    { title: "Built Brand kit", detail: `Brand name, domain, ${counts.competitors} competitors and ${counts.personas} buyer personas set up.`, done: afterKit },
    { title: "Created Topics & Prompt Panel", detail: `${counts.prompts} buyer prompts written across ${counts.topics} topics.`, done: afterPrompts },
    { title: "Ran Prompt Panel and got answers", detail: `Each prompt asked on ${counts.engines} engines, ${counts.answers} answers read.`, done: stage === "done" },
    { title: "AI Visibility scorecard", detail: "Visibility, position and share of voice scored.", done: stage === "done" },
    { title: "Get recommendations to fix citation gaps: Owned, Earned, Paid", detail: "", done: Boolean(status?.hasIdeas) },
    { title: "Audit pages for AI citations", detail: "", done: Boolean(status?.hasAudits) },
    { title: "Attribute traffic and revenue to citations", detail: "", done: false },
  ];
}
