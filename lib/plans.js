// Every paid action in Sightline is a "plan": it is quoted for free first (quote), and only runs
// (execute) after the person confirms that exact amount. This file knows what each kind of plan
// costs and how it runs against the MoltMentions API.
import { ApiError } from "./client.js";
import { summarizeQuote } from "./cost.js";
import { InputError } from "./errors.js";
import { kitFromBuild } from "./kit.js";

// Engine ids and prices come from the API reference. Edit here if the list changes.
export const ENGINES = [
  { id: "chatgpt", label: "ChatGPT", tier: 1 },
  { id: "google-ai-overview", label: "Google AI Overview", tier: 1 },
  { id: "gemini", label: "Gemini", tier: 2 },
  { id: "google-ai-mode", label: "Google AI Mode", tier: 2 },
  { id: "bing-ai-mode", label: "Bing AI Mode", tier: 2 },
  { id: "meta-ai", label: "Meta AI", tier: 2 },
  { id: "google-search", label: "Google Search", tier: 3 },
  { id: "bing-search", label: "Bing Search", tier: 3 },
  { id: "google-news", label: "Google News", tier: 3 },
];

export const MAX_TOPICS = 5;
export const MAX_PROMPTS_PER_TOPIC = 10;
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
// Calls that read a website or a page answer only when the work is done, which can take a minute or more.
const LONG_CALL_MS = 180_000;
// Content ideas: how many on-site (owned) and earned recommendations to write. The price is per recommendation.
const IDEAS_ONSITE = 5;
const IDEAS_EARNED = 5;
const KEEP_DAYS = 30;
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function normalizeDomain(value) {
  const host = String(value ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  if (!DOMAIN.test(host)) throw new InputError("Enter a website such as acme.com.");
  return host;
}

function parseInput(kind, input) {
  const brand = normalizeDomain(input.brand);
  switch (kind) {
    case "build_kit":
    case "crawl":
    case "ideas":
      return { brand };
    case "add_prompts": {
      const topics = [...new Set((input.topics ?? []).map((t) => String(t).trim()).filter(Boolean))];
      const count = Number(input.count);
      if (!topics.length || topics.length > MAX_TOPICS) throw new InputError(`Choose between 1 and ${MAX_TOPICS} topics.`);
      if (topics.some((t) => t.length > 120)) throw new InputError("A topic is too long.");
      if (!Number.isInteger(count) || count < 1 || count > MAX_PROMPTS_PER_TOPIC) {
        throw new InputError(`Ask for between 1 and ${MAX_PROMPTS_PER_TOPIC} prompts per topic.`);
      }
      return { brand, topics, count };
    }
    case "run": {
      const engines = [...new Set(input.engines ?? [])];
      if (!engines.length || engines.some((e) => !ENGINES.some((x) => x.id === e))) throw new InputError("Choose at least one engine from the list.");
      return { brand, engines };
    }
    case "page_audit": {
      let url;
      try {
        url = new URL(String(input.pageUrl ?? ""));
      } catch {
        throw new InputError("Enter a full page address such as https://acme.com/pricing.");
      }
      const sameSite = url.hostname === brand || url.hostname.endsWith(`.${brand}`) || url.hostname === `www.${brand}`;
      if (url.protocol !== "https:" || !sameSite) throw new InputError(`The page must be an https address on ${brand}.`);
      return { brand, pageUrl: url.toString() };
    }
    default:
      throw new InputError("Unknown action.");
  }
}

const toMicros = (meta) => Math.round(parseFloat(meta?.cost?.amount ?? "0") * 1_000_000);

export function createPlanner({ client, spend, pollMs = 3000, timeoutMs = 15 * 60 * 1000, sleep = defaultSleep }) {
  async function poll(read, finished, onTick) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const body = await read();
      onTick?.(body.data);
      if (finished(body.data)) return body.data;
      if (Date.now() > deadline) {
        throw new ApiError({ status: 504, name: "TIMEOUT", description: "This took longer than expected. It may still finish; check the page again in a few minutes." });
      }
      await sleep(pollMs);
    }
  }
  const failed = (what) => new ApiError({ status: 502, name: "JOB_FAILED", description: `${what} failed upstream. Nothing more was charged.` });

  // Content ideas are built from the answers of a finished run, which the API keeps only on request.
  async function latestFinishedRun(brand) {
    let run;
    try {
      run = (await client.get("/v1/answers/runs/latest", { brand_domain: brand })).data;
    } catch (error) {
      if (error?.status !== 404) throw error;
    }
    if (!run || run.status !== "succeeded") {
      throw new InputError("Content ideas are built from the answers of a finished run. Run a check first, then ask for ideas.");
    }
    return { id: run.id, rows: run.progress_total ?? run.answers?.expected ?? 0 };
  }

  async function items(kind, p) {
    switch (kind) {
      case "build_kit":
        return [{ action: "brand_kit.enrich", quantity: 1 }];
      case "add_prompts":
        return [{ action: "prompts.generate", quantity: p.topics.length * p.count }];
      case "run": {
        const list = await client.get("/v1/answers/prompts", { brand_domain: p.brand, limit: 1 });
        const prompts = list.page?.total_count ?? list.data.length;
        if (!prompts) throw new InputError("There are no prompts to ask yet. Add some on the Prompts page first.");
        return [{ action: "runs.start", prompts, engines: p.engines }];
      }
      case "page_audit":
        return [{ action: "page_audits.create", quantity: 1 }];
      case "crawl":
        return [{ action: "crawl_insights.create", quantity: 1 }];
      default:
        return [
          { action: "runs.keep", quantity: p.keepRows, step: String(KEEP_DAYS) },
          { action: "recommendations.content.generate", quantity: IDEAS_ONSITE + IDEAS_EARNED },
        ];
    }
  }

  // Free: ask the API what the plan would cost and whether the balance and daily limit cover it.
  async function quote(kind, input) {
    const parsed = parseInput(kind, input);
    // Ideas are built from the latest run, so the quote and the run both name that run.
    const latest = kind === "ideas" ? await latestFinishedRun(parsed.brand) : null;
    const quoted = await items(kind, latest ? { ...parsed, keepRows: latest.rows } : parsed);
    // Remember how many prompts the price was based on, so execute can refuse if that changed.
    const params = kind === "run" ? { ...parsed, quotedPrompts: quoted[0].prompts } : latest ? { ...parsed, runId: latest.id } : parsed;
    const estimate = await client.post("/v1/account/wallet/estimate", { items: quoted });
    return { kind, params, quote: summarizeQuote(estimate.data, spend.remainingMicros()) };
  }

  // Billed: only called after the cost gate passes.
  async function execute(plan, report) {
    const { kind, params: p } = plan;
    let billed = 0;
    const bill = (meta) => {
      const m = toMicros(meta);
      billed += m;
      spend.record(m);
    };

    if (kind === "build_kit") {
      report("kit", "running", "Reading your website");
      // Reading a website and writing the profile takes much longer than a normal call.
      const built = await client.post("/v1/answers/brand_kit/build", { brand_domain: p.brand }, { idempotent: true, timeoutMs: LONG_CALL_MS });
      bill(built.meta);
      // The build returns the profile without saving it, so save it (free).
      const profile = kitFromBuild(built.data);
      if (Object.keys(profile).length) {
        report("kit", "running", "Saving the profile");
        await client.put("/v1/answers/brand_kit", { brand_domain: p.brand, ...profile });
      }
      report("kit", "done", "Brand profile built");
    } else if (kind === "add_prompts") {
      // Writing prompts is a background job. Start it, wait for it, save what it wrote (the API saves
      // them as inactive), then turn them on so runs ask them.
      report("prompts", "running", "Writing prompts");
      const start = await client.post("/v1/answers/prompt_generations", { brand_domain: p.brand, topics: p.topics.map((topic) => ({ topic, count: p.count })) }, { idempotent: true });
      bill(start.meta);
      const id = start.data.generation_id ?? start.data.id;
      const done = await poll(
        () => client.get(`/v1/answers/prompt_generations/${encodeURIComponent(id)}`, { brand_domain: p.brand }),
        (g) => g.status === "succeeded" || g.status === "failed",
        (g) => report("prompts", "running", g.status === "running" ? "Writing prompts" : "Waiting in line"),
      );
      if (done.status === "failed") throw failed("Writing prompts");
      report("prompts", "running", "Saving prompts");
      await client.post(`/v1/answers/prompt_generations/${encodeURIComponent(id)}/save`, { brand_domain: p.brand });
      const ids = (done.prompts ?? []).map((x) => x.id).filter(Boolean);
      if (ids.length) await client.patch("/v1/answers/prompts", { brand_domain: p.brand, ids, status: "active" });
      report("prompts", "done", `${ids.length} prompts saved`);
    } else if (kind === "run") {
      report("run", "running", "Starting");
      // The price was quoted for a set number of prompts. If that changed since, stop before charging.
      const [{ prompts: now }] = await items("run", p);
      if (now !== p.quotedPrompts) {
        throw new InputError(`Your prompts changed since the price was shown (${p.quotedPrompts} then, ${now} now). Nothing was charged. Get a new price and try again.`);
      }
      const start = await client.post("/v1/answers/runs", { brand_domain: p.brand, engines: p.engines }, { idempotent: true });
      bill(start.meta);
      const done = await poll(
        () => client.get(`/v1/answers/runs/${start.data.id}`),
        (r) => r.status === "succeeded" || r.status === "failed",
        (r) => report("run", "running", `${r.progress_current ?? 0} of ${r.progress_total ?? "?"} answers`),
      );
      if (done.status === "failed") throw failed("The run");
      report("run", "done", "All answers collected");
    } else if (kind === "page_audit" || kind === "crawl") {
      const path = kind === "page_audit" ? "page_audit" : "crawl_insights";
      report("audit", "running", "Working");
      const body = kind === "page_audit" ? { brand_domain: p.brand, page_url: p.pageUrl } : { brand_domain: p.brand };
      const start = await client.post(`/v1/actions/${path}`, body, { idempotent: true, timeoutMs: LONG_CALL_MS });
      bill(start.meta);
      const done = await poll(() => client.get(`/v1/actions/${path}/${start.data.id}`), (r) => r.status === "succeeded" || r.status === "failed");
      if (done.status === "failed") throw failed("The audit");
      report("audit", "done", `Score ${done.score}`);
    } else {
      report("ideas", "running", "Keeping the answers of your latest run");
      const kept = await client.put(`/v1/answers/runs/${encodeURIComponent(p.runId)}/save_results`, { brand_domain: p.brand, keep_days: KEEP_DAYS }, { idempotent: true });
      // This call reports its fee in the body (charged_usd) rather than in the usual cost block.
      bill({ cost: { amount: kept.data?.charged_usd ?? kept.meta?.cost?.amount ?? "0" } });
      report("ideas", "running", "Writing recommendations");
      const start = await client.post("/v1/actions/content_ideas/recommendations", { brand_domain: p.brand, onsite_count: IDEAS_ONSITE, earned_count: IDEAS_EARNED }, { idempotent: true });
      bill(start.meta);
      await poll(() => client.get("/v1/actions/content_ideas/status", { run_id: start.data.id }), (r) => Boolean(r.completed_at));
      report("ideas", "done", "Recommendations ready");
    }
    return { kind, brand: p.brand, billedMicros: billed };
  }

  return { quote, execute };
}
