// How the Brand kit page reads a saved kit. Pure functions, so they are tested without a page.
const clean = (v) => String(v ?? "").trim();
const list = (v) => (Array.isArray(v) ? v.map(clean).filter(Boolean) : []);

// The API saves a competitor as "make.com[Make, Integromat]": the domain, then its other names in brackets.
export function competitorChip(value) {
  const m = /^([^[]*?)\s*\[(.*)\]\s*$/s.exec(clean(value));
  const domain = (m ? m[1] : clean(value)).trim().toLowerCase();
  return { domain, names: m ? m[2].split(",").map(clean).filter(Boolean) : [] };
}

// Short facts, in the order the page shows them.
const FACTS = [["industry", "Industry"], ["business_model", "Business model"], ["occupation", "Who buys"], ["hq_country_code", "Home market"], ["language", "Language"]];
// Chip groups, in the order the page shows them.
const LISTS = [["target_markets", "Target markets"], ["customer_segments", "Customer segments"], ["products_and_services", "Products and services"], ["ai_topics", "Topics we ask about"], ["brand_identity", "Brand voice"]];

// A persona may be a plain name or an object with a name (or title) and a description.
const personaOf = (p) => (typeof p === "string"
  ? { name: clean(p), note: "" }
  : { name: clean(p?.name ?? p?.title), note: clean(p?.description ?? p?.summary) });

export function kitView(kit) {
  const k = kit ?? {};
  return {
    about: clean(k.description),
    why: clean(k.value_offering),
    facts: FACTS.map(([key, label]) => [label, key === "hq_country_code" ? clean(k[key]).toUpperCase() : clean(k[key])]).filter(([, value]) => value),
    lists: LISTS.map(([key, title]) => ({ key, title, items: list(k[key]) })).filter((l) => l.items.length),
    competitors: list(k.competitors).map(competitorChip),
    personas: (Array.isArray(k.personas) ? k.personas : []).map(personaOf).filter((p) => p.name),
  };
}

// What went into the kit and what came out, for the "built from" diagram. `commercial` is how many
// of the prompts are commercial; the rest are informational.
export function signalSummary(view, promptCount, { commercial = 0 } = {}) {
  const items = (key) => view.lists.find((l) => l.key === key)?.items.length ?? 0;
  const topics = items("ai_topics");
  return {
    competitors: view.competitors.length,
    personas: view.personas.length,
    segments: items("customer_segments"),
    topics,
    prompts: promptCount,
    commercial,
    informational: Math.max(0, promptCount - commercial),
    signalsIn: view.facts.length + items("target_markets") + items("customer_segments") + view.competitors.length + view.personas.length,
  };
}
