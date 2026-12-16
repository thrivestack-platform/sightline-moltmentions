// Small pieces every report page shares, drawn the way the MoltMentions report template draws them.
// Importers: overview.js, topics.js, engines.js, competitors.js, prompts.js, spend.js.
import { bare, h } from "../ui.js";
import { competitorChip } from "./kit-model.js";
import { logo } from "./logo.js";

export const percent = (v) => (typeof v === "number" ? `${Math.round(v * 10) / 10}%` : "not measured");
export const oneDecimal = (v) => (typeof v === "number" ? (Math.round(v * 10) / 10).toFixed(1) : "not measured");

// The tint a table cell gets from its visibility, as a fraction 0..1: green, amber or red.
export function tint(v, alpha = 24) {
  const kind = v >= 0.7 ? "good" : v >= 0.4 ? "mid" : "bad";
  return `background:color-mix(in srgb,var(--${kind}) ${alpha}%,transparent)`;
}

// A brand with its logo, as the template's `cell`.
export const brandCell = (domain, name) => h("span", { class: "cell" }, logo(domain, ""), name ?? bare(domain));

// One bar row: name, bar, figure, and an optional line under it.
export function bar({ own = false, name, value, text, sub }) {
  return h("div", { class: `bar-row${own ? " own" : ""}` },
    h("span", { class: "nm" }, name),
    h("span", { class: "trk" }, h("i", { style: `width:${Math.round(Math.max(0, Math.min(1, value ?? 0)) * 100)}%` })),
    h("span", { class: "v" }, text),
    sub ? h("span", { class: "rs" }, sub) : null);
}

// Display names for the brand and its competitors, read from the brand kit.
export function brandNames(kit, ownDomain, ownName) {
  const names = new Map([[ownDomain, ownName]]);
  for (const c of kit?.competitors ?? []) {
    const { domain, names: aka } = competitorChip(c);
    if (domain) names.set(domain, aka[0] ?? domain.replace(/\.[a-z.]+$/, "").replace(/^./, (x) => x.toUpperCase()));
  }
  return (domain) => names.get(domain) ?? domain;
}

// The page title block the template uses on every page after the overview.
export const titleBlock = (title, hint) => h("div", { class: "phead page-head" }, h("div", {}, h("h1", {}, title), hint ? h("p", { class: "hint" }, hint) : null));
