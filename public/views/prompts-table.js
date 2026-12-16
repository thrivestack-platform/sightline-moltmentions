// The Prompts table's rules, taken from the MoltMentions report template. Pure functions, so they are tested without a page.
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const mentions = (text, name) => {
  const n = String(name ?? "").trim();
  return n ? new RegExp(escapeRegex(n), "i").test(text) : false;
};

// "Names Acme", "Names a rival" or "Non-branded": does the question itself name the brand or a competitor?
export function brandingOf(text, brandName, rivalNames = []) {
  if (mentions(text, brandName)) return `Names ${brandName}`;
  return rivalNames.some((r) => mentions(text, r)) ? "Names a rival" : "Non-branded";
}

export function filterPrompts(list, { topic, q }) {
  const needle = String(q ?? "").trim().toLowerCase();
  return list.filter((p) => (!topic || p.topic === topic) && (!needle || p.text.toLowerCase().includes(needle)));
}

// Highest visibility first (or lowest first). A prompt with no measurement always goes last.
export function sortByVisibility(list, ascending) {
  const measured = list.filter((p) => typeof p.visibility === "number").sort((a, b) => (ascending ? a.visibility - b.visibility : b.visibility - a.visibility));
  return [...measured, ...list.filter((p) => typeof p.visibility !== "number")];
}

// The Mentions column shows two logos and "+n" for the rest.
export function logoStack(domains) {
  const all = domains ?? [];
  return { shown: all.slice(0, 2), more: Math.max(all.length - 2, 0) };
}

const mean = (values) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);

// The three figures above the table.
export function overallFigures(list) {
  return {
    prompts: list.length,
    visibility: mean(list.map((p) => p.visibility).filter((v) => typeof v === "number")),
    position: mean(list.map((p) => p.position).filter((v) => typeof v === "number")),
  };
}
