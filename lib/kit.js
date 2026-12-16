// The profile the API builds from a website. The build call returns it without saving it, so Sightline
// saves it with the free "update brand kit" call. This turns the build result into that save.

const TEXT = ["description", "value_offering", "industry", "hq_country_code", "occupation", "business_model"];
// Field name and the most rows the API accepts for it.
const LISTS = [["competitors", 50], ["brand_identity", 20], ["products_and_services", 50], ["target_markets", 50], ["customer_segments", 20]];
const INTENTS = ["intent_informational", "intent_commercial", "intent_transactional"];

const clean = (v) => String(v ?? "").trim();

export function kitFromBuild(data) {
  const kit = {};
  if (!data || typeof data !== "object") return kit;
  for (const key of TEXT) if (clean(data[key])) kit[key] = clean(data[key]);
  for (const [key, max] of LISTS) {
    const rows = Array.isArray(data[key]) ? data[key].map(clean).filter(Boolean).slice(0, max) : [];
    if (rows.length) kit[key] = rows;
  }
  // Topics come back as { topic, recommended }; they are saved as plain text.
  const topics = (Array.isArray(data.ai_topics) ? data.ai_topics : []).map((t) => clean(typeof t === "string" ? t : t?.topic)).filter(Boolean).slice(0, 50);
  if (topics.length) kit.ai_topics = topics;
  // The API wants the three shares to add up to 100.
  if (INTENTS.every((k) => Number.isInteger(data[k])) && INTENTS.reduce((sum, k) => sum + data[k], 0) === 100) {
    for (const k of INTENTS) kit[k] = data[k];
  }
  return kit;
}

// The API saves a competitor as "make.com[Make, Integromat]": the domain, then its other names in
// brackets. Matching against cited domains and showing it to people both use just the domain.
export const bareDomain = (value) => String(value ?? "").replace(/\s*\[.*\]\s*$/s, "").trim().toLowerCase();
