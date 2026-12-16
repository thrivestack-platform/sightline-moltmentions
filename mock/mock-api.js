// A fake MoltMentions API for demo mode and tests. It follows the real response shapes and prices,
// keeps everything in memory, and is seeded with an example brand. No network, no cost.
import http from "node:http";
import { randomUUID } from "node:crypto";
import {
  DAY, ENGINES, TIER_MICROS, generateAnswers, generatedPromptTexts, makeAudit, makeIdeas, makeKit, newPrompt, rng, seedState,
} from "./seed.js";

const PRICE = { keepRow: 160, prompt: 30_000, kit: 315_000, audit: 200_000, crawl: 30_000, idea: 6_000 };
const IDEMPOTENT_PATHS = ["/v1/answers/runs", "/v1/actions/page_audit", "/v1/actions/crawl_insights", "/v1/answers/prompt_generations"];
const KIT_FIELDS = [
  "description", "value_offering", "industry", "hq_country_code", "occupation", "business_model", "language", "competitors",
  "ai_topics", "brand_identity", "products_and_services", "target_markets", "customer_segments", "avoid_terms", "engines",
];

class Fail extends Error {
  constructor(status, name, description, solution = "") {
    super(description);
    Object.assign(this, { status, apiName: name, description, solution });
  }
}

const micros = (m) => (m / 1_000_000).toFixed(6);
const dayMs = (s, endOfDay) => (s ? Date.parse(s) + (endOfDay ? DAY - 1 : 0) : null);

export function createMockApi({ apiKey = "mock-key", balanceMicros = 4_200_000, seed = true, pollsToFinish = 2, now = () => Date.now() } = {}) {
  const state = {
    balanceMicros, brands: [], kits: new Map(), prompts: [], runs: [], answers: [], transactions: [], audits: [], ideas: [],
    ideaRuns: [], generations: [], replay: new Map(), requests: [], billedCalls: 0,
  };
  if (seed) seedState(state, now());
  const rand = rng(77);
  const server = http.createServer(handle);

  function charge(action, quantity, amount) {
    if (amount > state.balanceMicros) {
      throw new Fail(402, "INSUFFICIENT_BALANCE", "The available credit does not cover this call.", "Add credit in your dashboard.");
    }
    state.balanceMicros -= amount;
    state.billedCalls += 1;
    state.transactions.push({
      id: state.transactions.length + 1, type: "usage", action, quantity, amount_micros: -amount, credit_micros: -amount,
      source: "api", reason: "", created_at: new Date(now()).toISOString(),
    });
    return amount;
  }

  const brandOf = (domain) => {
    const b = state.brands.find((x) => x.brand_domain === String(domain ?? "").toLowerCase());
    if (!b) throw new Fail(404, "brand_not_found", `This account has no brand for ${domain}. Create it first with POST /v1/account/brands, then retry.`);
    return b;
  };
  const activePrompts = (domain) => state.prompts.filter((p) => p.brand_domain === domain && p.active);
  const engineCost = (list) => list.reduce((s, id) => s + TIER_MICROS[ENGINES.find((e) => e.id === id).tier], 0);

  function price(item) {
    if (item.action === "runs.keep") return { unit: PRICE.keepRow, cost: PRICE.keepRow * (item.quantity ?? 1) };
    if (item.action === "prompts.generate") return { unit: PRICE.prompt, cost: PRICE.prompt * (item.quantity ?? 1) };
    if (item.action === "brand_kit.enrich") return { unit: PRICE.kit, cost: PRICE.kit * (item.quantity ?? 1) };
    if (item.action === "page_audits.create") return { unit: PRICE.audit, cost: PRICE.audit * (item.quantity ?? 1) };
    if (item.action === "crawl_insights.create") return { unit: PRICE.crawl, cost: PRICE.crawl * (item.quantity ?? 1) };
    if (item.action === "recommendations.content.generate") return { unit: PRICE.idea, cost: PRICE.idea * (item.quantity ?? 1) };
    if (item.action === "runs.start") {
      const unit = engineCost(item.engines ?? []);
      return { unit, cost: unit * (item.prompts ?? 0) };
    }
    throw new Fail(400, "UNKNOWN_ACTION", `The action ${item.action} cannot be priced.`);
  }

  const inWindow = (a, q) => {
    const from = dayMs(q.start_date, false);
    const to = dayMs(q.end_date, true);
    return (from === null || a.probed_at >= from) && (to === null || a.probed_at <= to);
  };
  const listOf = (v) => (Array.isArray(v) ? v : v ? String(v).split(",") : []);

  function answersFor(domain, q = {}, promptIds = null) {
    const engines = listOf(q.engines);
    return state.answers.filter(
      (a) => a.brand_domain === domain && inWindow(a, q) && (!engines.length || engines.includes(a.engine)) &&
        (!promptIds || promptIds.includes(a.prompt_id)) && (!q.run_id || a.run_id === q.run_id),
    );
  }
  function metrics(rows) {
    const ranks = rows.map((r) => r.avg_rank).filter((r) => r !== null);
    return {
      // A percent from 0 to 100, as the live API sends it (its docs show a fraction, but it does not send one).
      visibility: rows.length ? +((rows.reduce((s, r) => s + r.visibility, 0) / rows.length) * 100).toFixed(1) : 0,
      avg_rank: ranks.length ? +(ranks.reduce((s, r) => s + r, 0) / ranks.length).toFixed(2) : null,
      citations: rows.reduce((s, r) => s + r.total_citations, 0),
      responses: rows.length,
    };
  }
  function aggregate(rows, key) {
    const map = new Map();
    for (const a of rows) {
      for (const c of a.citations) {
        const id = c[key];
        const cur = map.get(id) ?? { ...c, retrievals: 0, brands: new Set(), urls: new Set() };
        cur.retrievals += 1;
        a.brands.forEach((b) => cur.brands.add(b.domain));
        cur.urls.add(c.uri);
        map.set(id, cur);
      }
    }
    return [...map.values()].sort((x, y) => y.retrievals - x.retrievals);
  }

  const touch = (job) => {
    job.polls += 1;
    if (job.status !== "succeeded" && job.polls >= pollsToFinish) finish(job);
  };
  function finish(job) {
    job.status = "succeeded";
    job.completed_at = new Date(now()).toISOString();
    if (job.engines) {
      const brand = brandOf(job.brand_domain);
      state.answers.push(
        ...generateAnswers({
          runId: job.id, prompts: activePrompts(job.brand_domain), engines: job.engines, whenMs: now(), base: 0.5, rand,
          domain: job.brand_domain, brandName: brand.name,
        }),
      );
    }
  }
  const runView = (r) => {
    const pct = r.status === "succeeded" ? 100 : Math.min(99, Math.floor((r.polls / pollsToFinish) * 100));
    return {
      brand_domain: r.brand_domain, id: r.id, status: r.status, progress_pct: pct, progress_total: r.total,
      progress_current: Math.round((r.total * pct) / 100), created_at: r.created_at, completed_at: r.completed_at ?? null,
    };
  };
  const auditView = (a, full) => {
    const base = { brand_domain: a.brand_domain ?? a.domain, id: a.id, status: a.status, domain: a.domain, page_url: a.page_url, score: a.status === "succeeded" ? a.score : null, created_at: a.created_at };
    return full && a.status === "succeeded"
      ? { ...base, tech_stack: a.tech_stack, summary: a.summary, passed: a.passed, warned: a.warned, failed: a.failed, recommendations: a.recommendations }
      : base;
  };

  const routes = [];
  const on = (method, pattern, fn) => routes.push([method, new RegExp(`^${pattern.replace(/\{id\}/g, "([^/]+)")}$`), fn]);

  on("GET", "/v1/account/brands", () => ({ data: state.brands.map(brandView), page: page(state.brands.length) }));
  on("POST", "/v1/account/brands", ({ body }) => {
    const domain = String(body.brand_domain ?? "").toLowerCase();
    if (!domain.includes(".")) throw new Fail(400, "INVALID_DOMAIN", "brand_domain must be a domain such as acme.com.");
    if (state.brands.some((b) => b.brand_domain === domain)) throw new Fail(409, "BRAND_EXISTS", `A brand for ${domain} already exists.`);
    const brand = { id: randomUUID(), brand_domain: domain, name: body.name || domain, created_at: new Date(now()).toISOString() };
    state.brands.push(brand);
    return { data: brandView(brand) };
  });
  on("GET", "/v1/account/brands/{id}", ({ params }) => ({ data: brandView(brandById(params[0])) }));
  on("PATCH", "/v1/account/brands/{id}", ({ params, body }) => {
    const brand = brandById(params[0]);
    brand.name = String(body.name ?? brand.name);
    return { data: brandView(brand) };
  });
  on("DELETE", "/v1/account/brands/{id}", ({ params }) => {
    const brand = brandById(params[0]);
    state.brands = state.brands.filter((b) => b !== brand);
    state.prompts = state.prompts.filter((p) => p.brand_domain !== brand.brand_domain);
    return { data: { id: brand.id, deleted: true } };
  });
  const brandById = (id) => {
    const b = state.brands.find((x) => x.id === id);
    if (!b) throw new Fail(404, "brand_not_found", "No brand has that id.");
    return b;
  };
  const brandView = (b) => ({ brand_domain: b.brand_domain, brand_id: b.id, id: b.id, name: b.name, created_at: b.created_at });
  const page = (n) => ({ limit: 100, next_cursor: null, total_count: n });

  on("GET", "/v1/answers/brand_kit", ({ query }) => {
    const brand = brandOf(query.brand_domain);
    return { data: { brand_id: brand.id, ...(state.kits.get(brand.brand_domain) ?? { brand_domain: brand.brand_domain, description: "", competitors: [], ai_topics: [] }) } };
  });
  on("PUT", "/v1/answers/brand_kit", ({ body }) => {
    const brand = brandOf(body.brand_domain);
    const kit = { ...(state.kits.get(brand.brand_domain) ?? { brand_domain: brand.brand_domain }) };
    for (const f of KIT_FIELDS) if (body[f] !== undefined) kit[f] = body[f];
    state.kits.set(brand.brand_domain, kit);
    return { data: { brand_id: brand.id, ...kit } };
  });
  on("POST", "/v1/answers/brand_kit/build", ({ body, res }) => {
    const brand = brandOf(body.brand_domain);
    const amount = charge("brand_kit.enrich", 1, PRICE.kit);
    // Like the real API: the profile is returned, not saved. The caller saves it with PUT.
    const kit = makeKit(brand.brand_domain, brand.name);
    return {
      cost: amount,
      data: { brand_id: brand.id, step_id: null, cached: false, enriched_at: new Date(now()).toISOString(), ...kit, ai_topics: kit.ai_topics.map((topic) => ({ topic, recommended: true })) },
    };
  });

  const promptView = (p) => {
    const { active, bias, deleted, ...rest } = p;
    return { ...rest, status: active ? "active" : "inactive", brand_id: state.brands.find((b) => b.brand_domain === p.brand_domain)?.id };
  };
  on("GET", "/v1/answers/prompts", ({ query }) => {
    const brand = brandOf(query.brand_domain);
    const pool = state.prompts.filter((p) => p.brand_domain === brand.brand_domain && !p.deleted);
    const wanted = query.status === "inactive" ? pool.filter((p) => !p.active) : query.status === "all" ? pool : pool.filter((p) => p.active);
    const rows = wanted.filter((p) => !query.topic || p.topic === query.topic);
    return { data: rows.map(promptView), page: page(rows.length) };
  });
  // Prompts the caller wrote: free, and saved inactive unless asked otherwise, like the real API.
  on("POST", "/v1/answers/prompts", ({ body }) => {
    const brand = brandOf(body.brand_domain);
    const list = Array.isArray(body.prompts) ? body.prompts : [];
    if (!list.length) throw new Fail(400, "INVALID_REQUEST", "'prompts' needs at least 1 item on this route. Send at least 1 item in 'prompts'.");
    const active = body.status === "active";
    const added = list.map((p) => ({ ...newPrompt(brand.brand_domain, p.topic ?? "", String(p.text ?? ""), rand), active }));
    state.prompts.push(...added);
    return { data: { brand_domain: brand.brand_domain, brand_id: brand.id, prompts: added.map((p) => ({ id: p.id, text: p.text, topic: p.topic, status: active ? "active" : "inactive", created: true })) } };
  });
  on("PATCH", "/v1/answers/prompts", ({ body }) => {
    const brand = brandOf(body.brand_domain);
    const status = body.status === "active" ? "active" : "inactive";
    const results = listOf(body.ids).map((id) => {
      const p = state.prompts.find((x) => x.id === id && x.brand_domain === brand.brand_domain && !x.deleted);
      if (!p) return { id, ok: false, reason: "not_found" };
      const from = p.active ? "active" : "inactive";
      p.active = status === "active";
      return { id, ok: true, from, to: status };
    });
    return { data: { brand_domain: brand.brand_domain, brand_id: brand.id, moved: results.filter((r) => r.ok).length, results } };
  });
  on("DELETE", "/v1/answers/prompts", ({ query }) => {
    const brand = brandOf(query.brand_domain);
    const results = listOf(query.ids).map((id) => {
      const p = state.prompts.find((x) => x.id === id && x.brand_domain === brand.brand_domain && !x.deleted);
      if (!p) return { id, ok: false, reason: "not_found" };
      p.active = false;
      p.deleted = true;
      return { id, ok: true };
    });
    return { data: { brand_domain: brand.brand_domain, brand_id: brand.id, deleted: results.filter((r) => r.ok).length, results } };
  });

  // Prompt generation is a paid background job: start, poll, then save (as inactive) and turn on.
  on("POST", "/v1/answers/prompt_generations", ({ body }) => {
    const brand = brandOf(body.brand_domain);
    const topics = Array.isArray(body.topics) ? body.topics : [];
    if (!topics.length || topics.length > 5) throw new Fail(400, "INVALID_REQUEST", "'topics' needs 1 to 5 items.");
    const counts = topics.map((t) => Number(t.count) || 11);
    const total = counts.reduce((a, b) => a + b, 0);
    const amount = charge("prompts.generate", total, PRICE.prompt * total);
    const prompts = topics.flatMap((t, i) => generatedPromptTexts(t.topic, counts[i], 0).map((text) => ({ ...newPrompt(brand.brand_domain, t.topic, text, rand), active: false })));
    const job = { id: randomUUID(), brand_domain: brand.brand_domain, polls: 0, status: "queued", created_at: new Date(now()).toISOString(), topics, counts, prompts, saved: false };
    state.generations.push(job);
    return {
      status: 202, cost: amount, state: "estimated",
      data: { id: job.id, generation_id: job.id, status: "queued", status_url: `/v1/answers/prompt_generations/${job.id}`, brand_domain: brand.brand_domain, billed: { prompts: total, topics: topics.length }, topics: topics.length },
    };
  });
  const generationOf = (id) => {
    const job = state.generations.find((g) => g.id === id);
    if (!job) throw new Fail(404, "generation_not_found", "No prompt generation has that id.");
    return job;
  };
  on("GET", "/v1/answers/prompt_generations/{id}", ({ params }) => {
    const job = generationOf(params[0]);
    touch(job);
    const done = job.status === "succeeded";
    return {
      data: {
        brand_domain: job.brand_domain, id: job.id, status: job.status,
        topics: job.topics.map((t, i) => ({ topic: t.topic, status: done ? "completed" : "running", count: job.counts[i], refunded: false })),
        prompts: done ? job.prompts.map(promptView) : [],
      },
    };
  });
  on("POST", "/v1/answers/prompt_generations/{id}/save", ({ params }) => {
    const job = generationOf(params[0]);
    if (job.status !== "succeeded") throw new Fail(409, "generation_not_ready", "The generation has not finished.");
    if (!job.saved) state.prompts.push(...job.prompts);
    job.saved = true;
    return { data: { brand_domain: job.brand_domain, saved: job.prompts.length, results: job.prompts.map((p) => ({ id: p.id, result: "saved" })) } };
  });
  on("PUT", "/v1/answers/prompts/track", ({ body }) => ({ data: { tracked: listOf(body.ids).length } }));
  on("GET", "/v1/answers/prompts/{id}/answers", ({ params, query }) => {
    const p = state.prompts.find((x) => x.id === params[0]);
    if (!p) throw new Fail(404, "prompt_not_found", "No prompt has that id.");
    const rows = state.answers.filter((a) => a.prompt_id === p.id).sort((x, y) => y.probed_at - x.probed_at).slice(0, Number(query.limit) || 25);
    return {
      data: rows.map((a) => ({ ...a, probed_at: new Date(a.probed_at).toISOString(), prompt_text: p.text, topic: p.topic, answer_text: a.answer_text })),
      page: page(rows.length),
    };
  });

  on("GET", "/v1/analytics/visibility/by_prompt", ({ query }) => {
    const brand = brandOf(query.brand_domain);
    const prompts = activePrompts(brand.brand_domain);
    const all = answersFor(brand.brand_domain, query);
    return {
      data: {
        brand_domain: brand.brand_domain,
        metrics: prompts.map((p) => {
          const rows = all.filter((a) => a.prompt_id === p.id);
          const domains = new Set(rows.flatMap((a) => a.brands.map((b) => b.domain)));
          const mine = rows.filter((a) => a.visibility === 1).length;
          return { prompt_id: p.id, ...metrics(rows), mention_domains: [...domains], mentions: rows.reduce((s, a) => s + a.brands.length, 0), my_mentions: mine, sov: rows.length ? +(mine / Math.max(1, rows.reduce((s, a) => s + a.brands.length, 0))).toFixed(3) : 0 };
        }),
      },
    };
  });
  on("POST", "/v1/analytics/ai_visibility", ({ body }) => {
    const brand = brandOf(body.brand_domain);
    if (!listOf(body.prompt_ids).length) throw new Fail(400, "INVALID_REQUEST", "Send at least one prompt id in prompt_ids.");
    const rows = answersFor(brand.brand_domain, body, listOf(body.prompt_ids));
    return { data: { brand_domain: brand.brand_domain, brand_id: brand.id, overall: rows.length ? metrics(rows) : null } };
  });
  on("GET", "/v1/analytics/cited_domains", ({ query }) => {
    const brand = brandOf(query.brand_domain);
    const rows = aggregate(answersFor(brand.brand_domain, query), "domain");
    const total = rows.reduce((s, r) => s + r.retrievals, 0) || 1;
    return {
      data: rows.map((r) => ({ brand_domain: brand.brand_domain, domain: r.domain, domain_type: r.domain_type, source_class: r.source_class, retrievals: r.retrievals, retrieved_pct: +((r.retrievals / total) * 100).toFixed(1), brands_mentioned: [...r.brands], url_count: r.urls.size })),
      page: page(rows.length),
    };
  });
  on("GET", "/v1/analytics/cited_pages", ({ query }) => {
    const brand = brandOf(query.brand_domain);
    const domains = listOf(query.source_domain);
    const rows = aggregate(answersFor(brand.brand_domain, query), "uri").filter((r) => !domains.length || domains.includes(r.domain));
    return {
      data: rows.map((r) => ({ brand_domain: brand.brand_domain, domain: r.domain, uri: r.uri, title: r.title, domain_type: r.domain_type, source_class: r.source_class, retrievals: r.retrievals, brands_mentioned: [...r.brands] })),
      page: page(rows.length),
    };
  });

  on("POST", "/v1/answers/runs", ({ body }) => {
    const brand = brandOf(body.brand_domain);
    const engines = listOf(body.engines);
    if (!engines.length || engines.some((e) => !ENGINES.some((x) => x.id === e))) throw new Fail(400, "INVALID_ENGINE", "Choose one or more engines from the engine list.");
    if (state.runs.some((r) => r.brand_domain === brand.brand_domain && r.status !== "succeeded")) throw new Fail(409, "RUN_IN_PROGRESS", "A run is already in flight for this brand. Nothing was charged.");
    const prompts = activePrompts(brand.brand_domain);
    if (!prompts.length) throw new Fail(400, "NO_ACTIVE_PROMPTS", "The brand has no prompts to ask.");
    const amount = charge("runs.start", prompts.length, engineCost(engines) * prompts.length);
    const run = { id: randomUUID(), brand_domain: brand.brand_domain, status: "queued", polls: 0, engines, total: prompts.length * engines.length, created_at: new Date(now()).toISOString() };
    state.runs.push(run);
    return { status: 202, cost: amount, state: "estimated", data: { id: run.id, status: "queued", status_url: `/v1/answers/runs/${run.id}`, brand_domain: brand.brand_domain, brand_id: brand.id } };
  });
  on("GET", "/v1/answers/runs/latest", ({ query }) => {
    const brand = brandOf(query.brand_domain);
    const run = [...state.runs].reverse().find((r) => r.brand_domain === brand.brand_domain);
    if (!run) throw new Fail(404, "run_not_found", "This brand has no runs yet.");
    return { data: runView(run) };
  });
  const runById = (id) => {
    const run = state.runs.find((r) => r.id === id);
    if (!run) throw new Fail(404, "run_not_found", "No run has that id.");
    return run;
  };
  on("GET", "/v1/answers/runs/{id}", ({ params }) => {
    const run = runById(params[0]);
    touch(run);
    return { data: runView(run) };
  });
  on("GET", "/v1/answers/runs/{id}/results", ({ params }) => {
    const run = runById(params[0]);
    const rows = state.answers.filter((a) => a.run_id === run.id);
    return {
      data: rows.map((a) => ({ ...a, prompt_text: state.prompts.find((p) => p.id === a.prompt_id)?.text, probed_at: new Date(a.probed_at).toISOString() })),
      page: page(rows.length),
    };
  });

  on("GET", "/v1/account/wallet/balance", () => ({
    data: { credit: { balance_micros: state.balanceMicros, held_micros: 0, available_micros: state.balanceMicros, low_balance_micros: 1_000_000 }, status: "active", suspended: false },
  }));
  on("GET", "/v1/account/wallet/transactions", () => ({ data: { entries: [...state.transactions].reverse().slice(0, 100), next_after_id: null } }));
  on("GET", "/v1/account/usage", () => {
    const byDay = new Map();
    for (const t of state.transactions) {
      const key = t.created_at.slice(0, 10);
      const cur = byDay.get(key) ?? { key, quantity: 0, amount_micros: 0 };
      cur.quantity += t.quantity;
      cur.amount_micros += -t.amount_micros;
      byDay.set(key, cur);
    }
    return { data: { group_by: "day", rows: [...byDay.values()].sort((a, b) => a.key.localeCompare(b.key)) } };
  });
  on("POST", "/v1/account/wallet/estimate", ({ body }) => {
    const items = body.items ?? [];
    if (!items.length || items.length > 10) throw new Fail(400, "INVALID_REQUEST", "Send between 1 and 10 items to estimate.");
    const priced = items.map((item) => {
      const { unit, cost } = price(item);
      return { ...item, unit_micros: unit, cost_micros: cost };
    });
    const total = priced.reduce((s, i) => s + i.cost_micros, 0);
    return { data: { currency: "USD", items: priced, total_micros: total, available_micros: state.balanceMicros, enough: total <= state.balanceMicros } };
  });

  const startAudit = (kind) => ({ body }) => {
    const brand = brandOf(body.brand_domain);
    if (kind === "page" && !/^https:\/\//.test(body.page_url ?? "")) throw new Fail(400, "INVALID_URL", "page_url must be a full https address.");
    const amount = charge(kind === "page" ? "page_audits.create" : "crawl_insights.create", 1, kind === "page" ? PRICE.audit : PRICE.crawl);
    const audit = makeAudit({ kind, domain: brand.brand_domain, pageUrl: kind === "page" ? body.page_url : null, when: now(), done: false });
    audit.brand_domain = brand.brand_domain;
    state.audits.push(audit);
    const path = kind === "page" ? "page_audit" : "crawl_insights";
    return { status: 202, cost: amount, state: "estimated", data: { id: audit.id, status: "queued", status_url: `/v1/actions/${path}/${audit.id}`, brand_domain: brand.brand_domain } };
  };
  const listAudits = (kind) => ({ query }) => {
    // Like the real API: the brand is `brand_domain`, and `domain` is refused.
    if (query.domain !== undefined) throw new Fail(400, "INVALID_PARAMETER", "The parameter 'domain' is not accepted. Use 'brand_domain' for the brand's website. Rename the 'domain' parameter to 'brand_domain' and send the request again.");
    const rows = state.audits.filter((a) => a.kind === kind && (!query.brand_domain || a.domain === query.brand_domain)).reverse();
    return { data: rows.map((a) => auditView(a, false)), page: page(rows.length) };
  };
  const getAudit = (kind) => ({ params }) => {
    const a = state.audits.find((x) => x.id === params[0] && x.kind === kind);
    if (!a) throw new Fail(404, "not_found", "Nothing has that id.");
    touch(a);
    return { data: auditView(a, true) };
  };
  on("POST", "/v1/actions/page_audit", startAudit("page"));
  on("GET", "/v1/actions/page_audit", listAudits("page"));
  on("GET", "/v1/actions/page_audit/{id}", getAudit("page"));
  on("POST", "/v1/actions/crawl_insights", startAudit("crawl"));
  on("GET", "/v1/actions/crawl_insights", listAudits("crawl"));
  on("GET", "/v1/actions/crawl_insights/{id}", getAudit("crawl"));

  // Keeping a run's answers is paid per row, and content ideas are built only from kept answers.
  on("PUT", "/v1/answers/runs/{id}/save_results", ({ params, body }) => {
    const run = state.runs.find((r) => r.id === params[0]);
    if (!run) throw new Fail(404, "run_not_found", "No run has that id.");
    if (![30, 60, 90].includes(body.keep_days)) throw new Fail(400, "INVALID_REQUEST", "'keep_days' must be 30, 60 or 90.");
    const rows = run.total ?? 0;
    const amount = run.kept ? 0 : charge("runs.keep", rows, PRICE.keepRow * rows);
    const already = Boolean(run.kept);
    run.kept = true;
    return { cost: amount, data: { brand_domain: run.brand_domain, keep_days: body.keep_days, kept: already ? 0 : rows, already_kept: already ? rows : 0, charged_usd: (amount / 1_000_000).toFixed(6) } };
  });
  on("POST", "/v1/actions/content_ideas/recommendations", ({ body }) => {
    const brand = brandOf(body.brand_domain);
    // Like the live API, which refuses the call without a count of on-site and of earned recommendations.
    if (!state.runs.some((r) => r.brand_domain === brand.brand_domain && r.kept)) {
      throw new Fail(409, "ANSWERS_NOT_KEPT", "content recommendations are built from saved answers; save the answers of your run first (keep_run), then generate them. Save the answers of a run first, then generate the recommendations.");
    }
    for (const field of ["onsite_count", "earned_count"]) {
      if (!Number.isInteger(body[field])) throw new Fail(400, "INVALID_REQUEST", `'${field}' is required: say how many you want. Correct what the message names (the field is also in param when there is one), and send the request again.`);
    }
    const amount = charge("recommendations.content.generate", 10, PRICE.idea * 10);
    const job = { id: randomUUID(), brand_domain: brand.brand_domain, polls: 0, status: "queued", created_at: new Date(now()).toISOString() };
    state.ideaRuns.push(job);
    return { status: 202, cost: amount, state: "estimated", data: { id: job.id, status: "queued", status_url: `/v1/actions/content_ideas/status?run_id=${job.id}`, brand_domain: brand.brand_domain } };
  });
  on("GET", "/v1/actions/content_ideas/status", ({ query }) => {
    const job = state.ideaRuns.find((j) => j.id === query.run_id);
    if (!job) throw new Fail(404, "run_not_found", "No recommendation run has that id.");
    const wasDone = job.status === "succeeded";
    touch(job);
    if (!wasDone && job.status === "succeeded") state.ideas.push(...makeIdeas(job.brand_domain, activePrompts(job.brand_domain), now()));
    return { data: { id: job.id, candidates_found: 6, candidates_written: job.status === "succeeded" ? 6 : 0, started_at: job.created_at, completed_at: job.completed_at ?? null } };
  });
  on("GET", "/v1/actions/content_ideas", ({ query }) => {
    const rows = state.ideas.filter((i) => !query.brand_domain || i.brand_domain === query.brand_domain);
    return { data: rows, page: page(rows.length) };
  });

  function handle(req, res) {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const url = new URL(req.url, "http://mock");
      let status = 200;
      let payload;
      try {
        if (req.headers.authorization !== `Bearer ${apiKey}`) {
          throw new Fail(401, "INVALID_API_KEY", "The API key was not accepted.", "Create a key in your dashboard.");
        }
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
        const query = Object.fromEntries(url.searchParams);
        state.requests.push({ method: req.method, path: url.pathname, idempotencyKey: req.headers["idempotency-key"], body });
        const route = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
        if (!route) throw new Fail(404, "NOT_FOUND", `No route for ${req.method} ${url.pathname}.`);
        const needsKey = req.method === "POST" && IDEMPOTENT_PATHS.includes(url.pathname);
        const key = req.headers["idempotency-key"];
        if (needsKey && !key) throw new Fail(400, "IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header.");
        const replayId = key ? `${url.pathname}:${key}` : null;
        if (replayId && state.replay.has(replayId)) {
          ({ status, payload } = state.replay.get(replayId));
        } else {
          const out = route[2]({ body, query, params: route[1].exec(url.pathname).slice(1), res });
          status = out.status ?? 200;
          const { cost = 0, state: costState = "charged", status: _s, ...rest } = out;
          payload = { ...rest, meta: { request_id: "req_mock", cost: { amount: micros(cost), currency: "USD", state: costState } } };
          if (replayId) state.replay.set(replayId, { status, payload });
        }
      } catch (error) {
        if (error instanceof Fail) {
          status = error.status;
          payload = { error: { name: error.apiName, description: error.description, solution: error.solution }, meta: { request_id: "req_mock" } };
        } else {
          status = 500;
          payload = { error: { name: "MOCK_ERROR", description: String(error.message) } };
        }
      }
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    });
  }

  return {
    state,
    start: () => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}`))),
    stop: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
}
