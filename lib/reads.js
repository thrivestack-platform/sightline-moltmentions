// Free reads. Each function turns several API calls into what one page needs.
// Sightline stores nothing: every number here comes from the MoltMentions API on each request.
import { ApiError } from "./client.js";
import { ENGINES } from "./plans.js";

const DAY = 24 * 60 * 60 * 1000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const label = (ms) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const notFound = (e) => e instanceof ApiError && e.status === 404;
const topicName = (t) => (typeof t === "string" ? t : t?.topic);

export async function listBrands(client) {
  const res = await client.get("/v1/account/brands", { limit: 100 });
  return res.data.map((b) => ({ id: b.id, domain: b.brand_domain, name: b.name, createdAt: b.created_at }));
}

export async function getKit(client, domain) {
  const { data } = await client.get("/v1/answers/brand_kit", { brand_domain: domain });
  return { ...data, ai_topics: (data.ai_topics ?? []).map(topicName).filter(Boolean) };
}

export async function latestRun(client, domain) {
  try {
    return (await client.get("/v1/answers/runs/latest", { brand_domain: domain })).data;
  } catch (e) {
    if (notFound(e)) return null;
    throw e;
  }
}

// Where an existing brand stands in onboarding, read from what already exists.
export async function brandStatus(client, domain) {
  const [kit, prompts, run] = await Promise.all([
    getKit(client, domain),
    client.get("/v1/answers/prompts", { brand_domain: domain, limit: 1 }),
    latestRun(client, domain),
  ]);
  const promptCount = prompts.page?.total_count ?? prompts.data.length;
  const stage = !kit.description ? "kit" : promptCount === 0 ? "prompts" : !run ? "run" : "done";
  return { stage, promptCount, hasRun: Boolean(run), run };
}

async function promptMetrics(client, domain, days = 90, now = Date.now()) {
  const { data } = await client.get("/v1/analytics/visibility/by_prompt", { brand_domain: domain, start_date: iso(now - days * DAY), end_date: iso(now) });
  return new Map((data.metrics ?? []).map((m) => [m.prompt_id, m]));
}

export async function listPrompts(client, domain, now = Date.now()) {
  const [list, metrics] = await Promise.all([client.get("/v1/answers/prompts", { brand_domain: domain, limit: 100 }), promptMetrics(client, domain, 90, now)]);
  return list.data.map((p) => {
    const m = metrics.get(p.id);
    return {
      id: p.id, text: p.text, topic: p.topic, intent: p.buyers_intent, persona: p.persona, language: p.language,
      visibility: m && m.responses ? m.visibility : null, responses: m?.responses ?? 0,
    };
  });
}

export async function promptAnswers(client, domain, id) {
  const { data } = await client.get(`/v1/answers/prompts/${encodeURIComponent(id)}/answers`, { brand_domain: domain, limit: 12 });
  return data.map((a) => ({
    id: a.id, engine: a.engine, at: a.probed_at, mentioned: a.visibility > 0, rank: a.avg_rank, text: a.answer_text,
    citations: (a.citations ?? []).map((c) => ({ title: c.title, domain: c.domain, uri: c.uri })),
  }));
}

export async function overview(client, domain, now = Date.now()) {
  const prompts = (await client.get("/v1/answers/prompts", { brand_domain: domain, limit: 100 })).data;
  const ids = prompts.map((p) => p.id);
  if (!ids.length) return { empty: true, run: await latestRun(client, domain) };
  const vis = async (extra) => (await client.post("/v1/analytics/ai_visibility", { brand_domain: domain, prompt_ids: ids, ...extra })).data.overall;
  const window = (from, to) => ({ start_date: iso(now - from * DAY), end_date: iso(now - to * DAY) });

  const weeks = Array.from({ length: 8 }, (_, k) => 7 - k);
  const [current, previous, series, engines, byPrompt, run] = await Promise.all([
    vis(window(30, 0)),
    vis(window(60, 31)),
    Promise.all(weeks.map(async (w) => ({ label: label(now - w * 7 * DAY), ...((await vis(window((w + 1) * 7 - 1, w * 7))) ?? {}) }))),
    Promise.all(ENGINES.map(async (e) => ({ id: e.id, label: e.label, ...((await vis({ ...window(30, 0), engines: [e.id] })) ?? {}) }))),
    client.get("/v1/analytics/visibility/by_prompt", { brand_domain: domain, ...window(30, 0) }),
    latestRun(client, domain),
  ]);

  const metrics = byPrompt.data.metrics ?? [];
  const byId = new Map(prompts.map((p) => [p.id, p]));
  const mentions = metrics.reduce((s, m) => s + (m.mentions ?? 0), 0);
  const mine = metrics.reduce((s, m) => s + (m.my_mentions ?? 0), 0);
  return {
    empty: false,
    current, previous, run,
    shareOfVoice: mentions ? mine / mentions : null,
    series: series.map((s) => ({ label: s.label, visibility: s.responses ? s.visibility : null })),
    engines: engines.filter((e) => e.responses).map((e) => ({ id: e.id, label: e.label, visibility: e.visibility, responses: e.responses })),
    losing: metrics
      .filter((m) => m.responses > 0 && m.visibility < 0.5)
      .sort((a, b) => a.visibility - b.visibility)
      .slice(0, 5)
      .map((m) => ({
        id: m.prompt_id, text: byId.get(m.prompt_id)?.text ?? "", topic: byId.get(m.prompt_id)?.topic ?? "", visibility: m.visibility,
        winners: (m.mention_domains ?? []).filter((d) => d !== domain).slice(0, 3),
      })),
  };
}

export async function competitors(client, domain, now = Date.now()) {
  const [kit, metrics] = await Promise.all([getKit(client, domain), promptMetrics(client, domain, 90, now)]);
  const rows = [...metrics.values()].filter((m) => m.responses > 0);
  const counts = new Map();
  for (const m of rows) for (const d of m.mention_domains ?? []) counts.set(d, (counts.get(d) ?? 0) + 1);
  const tracked = new Set(kit.competitors ?? []);
  const appearing = [...counts.entries()]
    .map(([d, n]) => ({ domain: d, prompts: n, you: d === domain, tracked: tracked.has(d) }))
    .sort((a, b) => b.prompts - a.prompts);
  return { totalPrompts: rows.length, tracked: [...tracked], appearing };
}

export async function sources(client, domain, sourceClass) {
  const query = { brand_domain: domain, limit: 50, source_class: sourceClass };
  const [domains, pages] = await Promise.all([client.get("/v1/analytics/cited_domains", query), client.get("/v1/analytics/cited_pages", query)]);
  return {
    domains: domains.data.map((d) => ({ domain: d.domain, type: d.domain_type, sourceClass: d.source_class, retrievals: d.retrievals, share: d.retrieved_pct })),
    pages: pages.data.map((p) => ({ uri: p.uri, title: p.title, domain: p.domain, type: p.domain_type, sourceClass: p.source_class, retrievals: p.retrievals })),
  };
}

export async function actions(client, domain) {
  const [audits, crawls, ideas] = await Promise.all([
    client.get("/v1/actions/page_audit", { domain, limit: 20 }),
    client.get("/v1/actions/crawl_insights", { domain, limit: 20 }),
    client.get("/v1/actions/content_ideas", { brand_domain: domain, limit: 50 }),
  ]);
  const pick = (a) => ({ id: a.id, status: a.status, pageUrl: a.page_url ?? null, score: a.score, at: a.created_at });
  return {
    audits: audits.data.map(pick),
    crawls: crawls.data.map(pick),
    ideas: ideas.data.map((i) => ({
      id: i.id, title: i.title, priority: i.priority, channel: i.channel_type ?? i.channel, contentType: i.content_type,
      rationale: i.rationale, topic: i.topic, winning: i.competitors_winning ?? [],
    })),
  };
}

export async function auditDetail(client, kind, id) {
  const path = kind === "crawl" ? "crawl_insights" : "page_audit";
  const { data } = await client.get(`/v1/actions/${path}/${encodeURIComponent(id)}`);
  return {
    id: data.id, status: data.status, pageUrl: data.page_url ?? null, score: data.score, summary: data.summary ?? null,
    passed: data.passed, warned: data.warned, failed: data.failed,
    fixes: (data.recommendations ?? []).map((r) => ({
      check: r.check_name, section: r.section, priority: r.priority, status: r.status, what: r.what_this_checks, why: r.why_fix_it, code: r.fix_code, owner: r.owner,
    })),
  };
}

export async function spendOverview(client) {
  const [balance, tx, usage] = await Promise.all([
    client.get("/v1/account/wallet/balance"),
    client.get("/v1/account/wallet/transactions"),
    client.get("/v1/account/usage", { group_by: "day" }),
  ]);
  return {
    availableMicros: balance.data.credit?.available_micros ?? 0,
    transactions: (tx.data.entries ?? []).map((t) => ({ id: t.id, action: t.action, quantity: t.quantity, micros: t.amount_micros, at: t.created_at })),
    usage: (usage.data.rows ?? []).map((r) => ({ day: r.key, micros: r.amount_micros, quantity: r.quantity })),
  };
}

export async function balance(client) {
  return (await client.get("/v1/account/wallet/balance")).data.credit?.available_micros ?? 0;
}
