// "What the brand kit was built from": the signals that went in on the left, the topics and prompts
// that came out on the right, as in the Brand kit tab of the report template. Counts come from
// signalSummary, so this file only draws.
import { h } from "../ui.js";
import { logo } from "./logo.js";
import { signalSummary } from "./kit-model.js";

const ICONS = {
  brand: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z",
  globe: "M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  rivals: "M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 13.5a6.5 6.5 0 0 1 3.5 6.5",
  people: "M4 21a8 8 0 0 1 16 0",
  hash: "M4 9h16M4 15h16M10 3l-2 18M16 3l-2 18",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
};
const SVG = "http://www.w3.org/2000/svg";
const icon = (name) => {
  const svg = document.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: "16", height: "16", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
};

const kv = (k, v) => h("div", { class: "sg-kv" }, h("span", {}, k), h("b", {}, v));
const big = (n, word) => h("div", { class: "sg-big" }, h("b", {}, String(n)), h("span", {}, word));
const chips = (items) => h("div", { class: "chips" }, items.map((t) => h("span", { class: "chip sans" }, t)));

function group(n, title, icon_, ...body) {
  return h("div", { class: `sg${n > 4 ? " out" : ""}` },
    h("span", { class: "sg-num", "aria-hidden": "true" }, String(n)),
    h("div", { class: "sg-h" }, h("span", { class: "sg-i", "aria-hidden": "true" }, icon(icon_)), h("b", {}, title)),
    ...body);
}

export function signalMap({ view, kit, brand, name, prompts = [] }) {
  const s = signalSummary(view, prompts.length, { commercial: prompts.filter((p) => /^commercial$/i.test(p.intent ?? "")).length });
  const fact = (label) => view.facts.find(([l]) => l === label)?.[1];
  const markets = view.lists.find((l) => l.key === "target_markets")?.items.join(", ");
  const topics = view.lists.find((l) => l.key === "ai_topics")?.items ?? [];
  const left = [
    group(1, "Brand details", "brand", kv("Brand", name), kv("Domain", brand), fact("Industry") ? kv("Industry", fact("Industry")) : null, fact("Business model") ? kv("Business model", fact("Business model")) : null),
    group(2, "Target market", "globe", markets ? kv("Market", markets) : null, fact("Language") ? kv("Language", fact("Language")) : null, kv("Buyer segments", String(s.segments))),
    group(3, "Competitors", "rivals", s.competitors ? chips(view.competitors.map((c) => c.names[0] ?? c.domain)) : h("p", { class: "hint" }, "None saved.")),
    group(4, "Personas", "people", big(s.personas, "buyer personas")),
  ];
  const right = [
    group(5, "Topics", "hash", big(s.topics, "topics"), topics.length ? chips(topics) : null),
    group(6, "Prompt panel", "chat", big(s.prompts, "buyer prompts"), kv("Commercial", String(s.commercial)), kv("Informational", String(s.informational))),
  ];
  return h("section", { class: "sg-wrap" },
    h("h3", {}, "What the brand kit was built from"),
    h("p", { class: "hint" }, `Four groups of signals went in: brand details, target market, competitors and buyer personas. The kit turned them into ${s.topics} topics, then ${s.prompts} prompts.`),
    h("div", { class: "sgm" },
      h("div", { class: "sg-col" }, h("span", { class: "kick" }, "Signals in"), ...left),
      h("div", { class: "sg-hub" }, h("span", { class: "sg-ar", "aria-hidden": "true" }, "→"),
        h("div", { class: "sg-core" }, logo(brand), h("b", {}, "Brand kit"), h("span", { class: "sg-pill" }, `${s.signalsIn} signals in`), h("span", { class: "sg-pill out" }, `${s.prompts} prompts out`)),
        h("span", { class: "sg-ar", "aria-hidden": "true" }, "→")),
      h("div", { class: "sg-col" }, h("span", { class: "kick" }, "Built from them"), ...right)));
}
