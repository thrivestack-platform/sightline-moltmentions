// The Sources page's rules, taken from the MoltMentions report template. Pure functions, so they are tested without a page.
const PAGE_SIZE = 10;

// The tag in the Type column: your own site, a tracked competitor, an earned source, or any other cited site.
export function sourceType({ sourceClass, type } = {}) {
  if (sourceClass === "owned") return { label: "Your site", kind: "own" };
  if (/competitor/i.test(String(type ?? ""))) return { label: "Competitor", kind: "rival" };
  if (sourceClass === "earned") return { label: "Earned", kind: "other" };
  return { label: "Other cited", kind: "other" };
}

// The "Top 10" bars: the ten biggest rows, each as a share of the biggest.
export function barRows(rows) {
  const top = rows.slice(0, PAGE_SIZE);
  const max = top[0]?.value ?? 0;
  return top.map((r) => ({ name: r.name, value: r.value, width: max > 0 ? (r.value / max) * 100 : 0, own: Boolean(r.own) }));
}

// One page of ten rows, with the "Showing x to y" numbers the pager prints.
export function pageSlice(rows, page) {
  if (!rows.length) return { rows: [], start: 0, end: 0, hasPrev: false, hasNext: false };
  const last = Math.floor((rows.length - 1) / PAGE_SIZE);
  const at = Math.min(Math.max(page, 0), last);
  const from = at * PAGE_SIZE;
  const shown = rows.slice(from, from + PAGE_SIZE);
  return { rows: shown, start: from + 1, end: from + shown.length, hasPrev: at > 0, hasNext: at < last };
}
