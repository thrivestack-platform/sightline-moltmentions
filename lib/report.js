// The report pages' data: the engines that answered and, for every prompt, what each engine did.
// One read behind Overview, Topics, AI Engines, Competitors and the Prompts glance. Free, nothing is stored.
import { actions, brandStatus, fraction, getKit, listPrompts, promptMetrics } from "./reads.js";
import { ENGINES } from "./plans.js";

const sum = (rows, pick) => rows.reduce((s, r) => s + (pick(r) ?? 0), 0);

// One engine's totals across all its prompts. Visibility and position are averaged by the answers behind each prompt.
export function engineTotals(rows) {
  const measured = rows.filter((m) => (m.responses ?? 0) > 0);
  const responses = sum(measured, (m) => m.responses);
  const ranked = measured.filter((m) => typeof m.avg_rank === "number");
  const rankWeight = sum(ranked, (m) => m.responses);
  return {
    responses,
    visibility: responses ? sum(measured, (m) => fraction(m.visibility) * m.responses) / responses : null,
    position: rankWeight ? sum(ranked, (m) => m.avg_rank * m.responses) / rankWeight : null,
    citations: sum(measured, (m) => m.citations),
    mentions: sum(measured, (m) => m.mentions),
    myMentions: sum(measured, (m) => m.my_mentions),
  };
}

// What one engine did with one prompt: named the brand or not, at what position, and which rivals it named.
export function engineCell(engineId, domain, m) {
  const r = m?.responses ?? 0;
  return {
    id: engineId,
    v: r > 0 && fraction(m.visibility) >= 0.5 ? 1 : 0,
    p: r > 0 ? (m.avg_rank ?? null) : null,
    n: (m?.mention_domains ?? []).filter((d) => d !== domain),
    r,
  };
}

// The same 30 days the Overview scorecard reads, so every figure on the report pages agrees with the gauge.
export const REPORT_DAYS = 30;

export async function report(client, domain, now = Date.now()) {
  const [prompts, kit, status, acts, perEngine] = await Promise.all([
    listPrompts(client, domain, now, REPORT_DAYS),
    getKit(client, domain),
    brandStatus(client, domain),
    actions(client, domain),
    Promise.all(ENGINES.map(async (e) => ({ e, metrics: await promptMetrics(client, domain, REPORT_DAYS, now, e.id) }))),
  ]);
  const used = perEngine.filter(({ metrics }) => [...metrics.values()].some((m) => m.responses > 0));
  const engines = used.map(({ e, metrics }) => ({ id: e.id, label: e.label, ...engineTotals([...metrics.values()]) }));
  return {
    engines,
    prompts: prompts.map((p) => ({ ...p, e: used.map(({ e, metrics }) => engineCell(e.id, domain, metrics.get(p.id))) })),
    kit, status,
    steps: { hasIdeas: acts.ideas.length > 0, hasAudits: acts.audits.length > 0 || acts.crawls.length > 0 },
  };
}
