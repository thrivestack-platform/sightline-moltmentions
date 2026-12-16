// Example data for the fake API: a believable brand with eight weeks of history.
// Everything here is made up. Random numbers come from a seeded generator, so tests are repeatable.
import { randomUUID } from "node:crypto";

export const DAY = 24 * 60 * 60 * 1000;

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

// Price of one prompt on one engine, by tier, in micro-dollars (as in the API reference).
export const TIER_MICROS = { 1: 4095, 2: 3510, 3: 2925 };

export const COMPETITORS = [
  { name: "FreshBooks", domain: "freshbooks.com" },
  { name: "QuickBooks", domain: "quickbooks.intuit.com" },
  { name: "Harvest", domain: "getharvest.com" },
  { name: "Wave", domain: "waveapps.com" },
  { name: "Bonsai", domain: "hellobonsai.com" },
];

const SOURCES = [
  { domain: "g2.com", type: "review site", cls: "earned", uri: "https://www.g2.com/categories/invoicing", title: "Best invoicing software" },
  { domain: "capterra.com", type: "review site", cls: "earned", uri: "https://www.capterra.com/invoicing-software/", title: "Invoicing software reviews" },
  { domain: "reddit.com", type: "community", cls: "earned", uri: "https://www.reddit.com/r/smallbusiness/invoicing", title: "What invoicing tool do you use?" },
  { domain: "forbes.com", type: "news", cls: "earned", uri: "https://www.forbes.com/advisor/business/invoicing-software/", title: "Best invoicing software of the year" },
  { domain: "{own}", type: "your site", cls: "owned", uri: "https://{own}/pricing", title: "Pricing" },
];

const DEMO_TOPICS = {
  "best invoicing software": [
    "What is the best invoicing software for a small business?",
    "Which invoicing tool do agencies recommend most?",
    "Best invoicing software with recurring invoices",
    "Top invoicing apps compared for 2026",
    "Which invoicing software has the best reviews?",
    "Invoicing software that integrates with accounting tools",
  ],
  "invoicing for freelancers": [
    "How should a freelancer send invoices?",
    "Best free invoicing tool for freelancers",
    "Invoicing app for freelancers who bill in several currencies",
    "Which invoicing tool is simplest for a solo consultant?",
    "Freelance invoicing software with time tracking",
    "Cheapest invoicing software for freelancers",
  ],
  "late payment reminders": [
    "How do I automatically remind clients about late invoices?",
    "Invoicing software with automatic late payment reminders",
    "Best way to chase unpaid invoices politely",
    "Tools that send overdue invoice reminders",
    "Does invoicing software charge late fees automatically?",
    "How to reduce late payments from clients",
  ],
  "recurring billing for agencies": [
    "Best recurring billing software for agencies",
    "How do agencies bill retainers every month?",
    "Recurring invoice software that handles retainers",
    "Subscription billing tools for service businesses",
    "Which invoicing tool supports milestone billing for agencies?",
    "Billing software for marketing agencies",
  ],
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeKit(domain, name) {
  return {
    brand_domain: domain,
    description: `${name} makes invoicing simple for small teams that want to get paid on time.`,
    industry: "Financial software",
    value_offering: "Get paid faster with recurring invoices and automatic reminders.",
    competitors: COMPETITORS.slice(0, 4).map((c) => c.domain),
    ai_topics: Object.keys(DEMO_TOPICS).slice(0, 3),
    hq_country_code: "US",
    brand_identity: ["friendly", "simple", "trustworthy"],
    products_and_services: ["Invoicing", "Payment reminders", "Expense tracking"],
    target_markets: ["US"],
    customer_segments: ["Marketing agencies", "Freelancers", "Small businesses"],
    personas: ["Finance manager", "Agency owner", "Freelancer"],
    occupation: "Finance managers at small agencies",
    business_model: "B2B SaaS",
    language: "English",
    engines: ["chatgpt"],
  };
}

const VARIANTS = [
  "best {t} for small businesses",
  "top {t} tools compared",
  "which {t} is cheapest",
  "{t} alternatives to the big names",
  "how to choose {t}",
  "is {t} worth it for a small team",
  "{t} with the best reviews",
];

export function generatedPromptTexts(topic, count, startAt = 0) {
  return Array.from({ length: count }, (_, i) => VARIANTS[(startAt + i) % VARIANTS.length].replace("{t}", topic));
}

export function newPrompt(domain, topic, text, rand = Math.random) {
  const intents = ["informational", "commercial", "transactional"];
  return {
    id: randomUUID(),
    brand_domain: domain,
    text,
    topic,
    country: "US",
    language: "English",
    source: "llm",
    buyers_intent: intents[Math.floor(rand() * 3)],
    persona: ["Finance manager", "Agency owner", "Freelancer"][Math.floor(rand() * 3)],
    branding: "non-branded",
    geo_level: "none",
    created_at: new Date().toISOString(),
    active: true,
    bias: (rand() - 0.5) * 0.5,
  };
}

const ENGINE_BIAS = { chatgpt: 0.05, gemini: -0.05, "google-ai-overview": 0.0 };

// One answer per prompt per engine for a run. `base` is the chance the brand is named.
export function generateAnswers({ runId, prompts, engines, whenMs, base, rand, domain, brandName }) {
  const answers = [];
  for (const prompt of prompts) {
    for (const engine of engines) {
      const chance = Math.min(0.95, Math.max(0.03, base + prompt.bias + (ENGINE_BIAS[engine] ?? 0)));
      const mentioned = rand() < chance;
      const rivals = [...COMPETITORS].sort(() => rand() - 0.5).slice(0, 2 + Math.floor(rand() * 2));
      const names = mentioned ? [brandName, ...rivals.map((r) => r.name)] : rivals.map((r) => r.name);
      const sources = [...SOURCES].sort(() => rand() - 0.5).slice(0, 2 + Math.floor(rand() * 3));
      if (mentioned && !sources.some((s) => s.cls === "owned") && rand() < 0.5) sources.push(SOURCES[4]);
      const citations = sources.map((s) => ({
        title: s.title,
        domain: s.domain.replace("{own}", domain),
        uri: s.uri.replace("{own}", domain),
        domain_type: s.type,
        source_class: s.cls,
      }));
      answers.push({
        id: randomUUID(),
        run_id: runId,
        prompt_id: prompt.id,
        brand_domain: domain,
        engine,
        country_code: "US",
        probed_at: whenMs,
        visibility: mentioned ? 1 : 0,
        avg_rank: mentioned ? 1 + Math.floor(rand() * 3) : null,
        total_citations: citations.length,
        our_citations: citations.filter((c) => c.source_class === "owned").length,
        answer_text: `For ${prompt.topic}, the options people choose most often are ${names.join(", ")}. ${
          mentioned ? `${brandName} stands out for recurring invoices and automatic reminders.` : "Each has a free tier and reviews that are easy to compare."
        }`,
        brands: [
          ...(mentioned ? [{ name: brandName, domain, rank: 1, is_customer: true }] : []),
          ...rivals.map((r, i) => ({ name: r.name, domain: r.domain, rank: i + 2, is_customer: false })),
        ],
        citations,
      });
    }
  }
  return answers;
}

// Fills an empty state with one brand, its prompts, eight weekly runs, an audit, a crawl and some ideas.
export function seedState(state, now) {
  const rand = rng(2026);
  const domain = "acme.com";
  const name = "Acme";
  const brandId = randomUUID();
  state.brands.push({ id: brandId, brand_domain: domain, name, created_at: new Date(now - 60 * DAY).toISOString() });
  state.kits.set(domain, { ...makeKit(domain, name), ai_topics: Object.keys(DEMO_TOPICS), engines: ["chatgpt", "gemini", "google-ai-overview"] });

  for (const [topic, texts] of Object.entries(DEMO_TOPICS)) {
    for (const text of texts) state.prompts.push(newPrompt(domain, topic, text, rand));
  }
  const engines = ["chatgpt", "gemini", "google-ai-overview"];
  for (let week = 0; week < 8; week += 1) {
    const whenMs = now - (7 - week) * 7 * DAY + 2 * DAY;
    const runId = randomUUID();
    state.runs.push({
      id: runId, brand_domain: domain, status: "succeeded", polls: 99, engines,
      total: state.prompts.length * engines.length, created_at: new Date(whenMs).toISOString(),
      completed_at: new Date(whenMs + 600000).toISOString(),
    });
    state.answers.push(
      ...generateAnswers({ runId, prompts: state.prompts, engines, whenMs, base: 0.22 + week * 0.035, rand, domain, brandName: name }),
    );
    const cost = state.prompts.length * engines.reduce((s, e) => s + TIER_MICROS[ENGINES.find((x) => x.id === e).tier], 0);
    state.transactions.push({
      id: state.transactions.length + 1, type: "usage", action: "runs.start", quantity: state.prompts.length,
      amount_micros: -cost, credit_micros: -cost, source: "api", reason: "", created_at: new Date(whenMs).toISOString(),
    });
  }
  state.transactions.push({
    id: state.transactions.length + 1, type: "usage", action: "prompts.add", quantity: state.prompts.length,
    amount_micros: -state.prompts.length * 15000, credit_micros: -state.prompts.length * 15000, source: "api", reason: "",
    created_at: new Date(now - 56 * DAY).toISOString(),
  });

  state.audits.push(makeAudit({ kind: "page", domain, pageUrl: `https://${domain}/pricing`, when: now - 9 * DAY, done: true }));
  state.audits.push(makeAudit({ kind: "crawl", domain, pageUrl: null, when: now - 9 * DAY, done: true }));
  state.ideas.push(...makeIdeas(domain, state.prompts, now - 8 * DAY));
}

const FINDINGS = [
  { section: "Access", check_name: "robots_txt_allows_ai_crawlers", priority: "high", what_this_checks: "Whether robots.txt lets AI crawlers read the site.", why_fix_it: "A blocked crawler cannot read or cite the page.", fix_code: "User-agent: GPTBot\nAllow: /" },
  { section: "Content", check_name: "faq_section_answers_buyer_questions", priority: "medium", what_this_checks: "Whether the page answers the questions buyers ask.", why_fix_it: "Engines quote pages that answer the question directly.", fix_code: "<section id=\"faq\">\n  <h2>Common questions</h2>\n</section>" },
  { section: "Structure", check_name: "structured_data_present", priority: "low", what_this_checks: "Whether the page has structured data.", why_fix_it: "Structured data helps engines understand what the page is about.", fix_code: "<script type=\"application/ld+json\">{\"@type\":\"SoftwareApplication\"}</script>" },
];

export function makeAudit({ kind, domain, pageUrl, when, done }) {
  return {
    id: randomUUID(), kind, status: done ? "succeeded" : "queued", polls: done ? 99 : 0, domain,
    page_url: pageUrl, score: 72, created_at: new Date(when).toISOString(),
    tech_stack: ["WordPress"], passed: 18, warned: 2, failed: 1,
    summary: { critical: 0, high: 1, medium: 1, low: 1, total: 3 },
    recommendations: FINDINGS.map((f) => ({ ...f, owner: "engineering", status: "failed", fix_url: null, action_id: randomUUID(), page_url: pageUrl })),
  };
}

export function makeIdeas(domain, prompts, when) {
  const base = [
    { title: "Add a comparison page for small agencies", channel: "owned", channel_type: "onsite", priority: "high", content_type: "comparison page", rationale: "Competitors are cited for this prompt and you are not." },
    { title: "Publish a guide to automatic late payment reminders", channel: "owned", channel_type: "onsite", priority: "high", content_type: "guide", rationale: "Engines answer this question without naming you." },
    { title: "Add an FAQ block to the pricing page", channel: "owned", channel_type: "onsite", priority: "medium", content_type: "faq", rationale: "Buyers ask pricing questions that the page does not answer." },
    { title: "Get listed in the G2 invoicing category", channel: "earned", channel_type: "earned", priority: "high", content_type: "listing", rationale: "g2.com is the most cited source on your topics." },
    { title: "Answer invoicing threads on Reddit", channel: "earned", channel_type: "earned", priority: "medium", content_type: "community", rationale: "Reddit threads are cited for freelancer prompts." },
    { title: "Pitch a recurring-billing roundup to Forbes Advisor", channel: "earned", channel_type: "earned", priority: "low", content_type: "press", rationale: "News sources are cited for agency billing prompts." },
  ];
  return base.map((idea, i) => ({
    ...idea, brand_domain: domain, id: randomUUID(), prompt_id: prompts[i % prompts.length]?.id, topic: prompts[i % prompts.length]?.topic,
    source: "ai answers", status: "new", gap_score: 80 - i * 7, created_at: new Date(when).toISOString(),
    competitors_winning: ["freshbooks.com"],
  }));
}
