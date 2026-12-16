// What a prompt's detail shows, worked out from the answers the API returns. Pure functions, so they are tested without a page.
import { safeHttpUrl } from "./safe-url.js";

const bare = (host) => String(host ?? "").trim().toLowerCase().replace(/^www\./, "");
const time = (at) => Date.parse(at) || 0;

// The newest answer for each engine, in the order the engine list gives (unknown engines last, by name).
export function latestByEngine(answers, order = []) {
  const newest = new Map();
  for (const a of answers ?? []) {
    const have = newest.get(a.engine);
    if (!have || time(a.at) > time(have.at)) newest.set(a.engine, a);
  }
  const rank = (engine) => (order.includes(engine) ? order.indexOf(engine) : order.length);
  return [...newest.values()].sort((x, y) => rank(x.engine) - rank(y.engine) || x.engine.localeCompare(y.engine));
}

export const engineLabel = (id, engines) => engines?.find((e) => e.id === id)?.label ?? id;

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const joinAnd = (names) => names.join(" and ");

// The one-sentence reading under a prompt's numbers, worded as in the report template.
export function readingLine(brandName, latest, engines, topic) {
  if (!latest.length) return "";
  const on = latest.filter((a) => a.mentioned).map((a) => engineLabel(a.engine, engines));
  const off = latest.filter((a) => !a.mentioned).map((a) => engineLabel(a.engine, engines));
  const others = [];
  for (const a of latest) for (const b of a.brands ?? []) if (!b.own && !others.includes(b.name)) others.push(b.name);
  let line;
  if (!on.length) line = `No engine named ${brandName}.`;
  else if (!off.length) line = `All ${NUMBER_WORDS[latest.length] ?? latest.length} engines named ${brandName}.`;
  else line = `${joinAnd(on)} named ${brandName}. ${joinAnd(off)} did not.`;
  if (others.length) return `${line} ${on.length ? "Other brands named" : "Named instead"}: ${others.join(", ")}.`;
  return on.length ? line : `${line} The engines named no ${topic} brand.`;
}

// The pages an answer cited. `own` marks the brand's own site (its domain or any subdomain of it).
export function sourceRows(citations, brandDomain) {
  const mine = bare(brandDomain);
  return (citations ?? []).map((c) => {
    const href = safeHttpUrl(c.uri);
    const domain = bare(c.domain || (href ? new URL(href).hostname : ""));
    return { title: c.title || domain, domain, href, own: Boolean(mine) && (domain === mine || domain.endsWith(`.${mine}`)) };
  });
}

// The brands an engine named, best rank first, unranked last.
export function brandRows(brands) {
  const rows = (brands ?? []).map((b) => ({ name: b.name, domain: b.domain, rank: b.rank ?? null, own: Boolean(b.own) }));
  return rows.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
}
