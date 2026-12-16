// AI Engines: one card per engine, then which prompts name you on each engine (weakest first). Reads /api/report.
import { emptyState, get, h, pageHead, tag } from "../ui.js";
import { tier } from "./tier.js";
import { oneDecimal, percent, titleBlock } from "./report-parts.js";
import { matrixRows } from "./report-model.js";
import { pageSlice } from "./sources-model.js";

const stat = (label, value) => h("div", {}, h("span", {}, label), h("b", {}, value));

function engineCard(e) {
  const t = tier(e.visibility);
  const v = (e.visibility ?? 0) * 100;
  return h("section", { class: "card" },
    h("div", { class: "ch" }, h("span", { class: "cell" }, e.label), tag(t.label, t.kind)),
    h("div", { class: "ec-n" }, (Math.round(v * 10) / 10).toFixed(1), h("small", {}, "%")),
    h("div", { class: "trk" }, h("i", { style: `width:${Math.min(100, v)}%;background:var(--orange)` })),
    h("div", { class: "ec-s" }, stat("Avg rank", oneDecimal(e.position)), stat("Citations", String(e.citations)), stat("Responses", String(e.responses))),
    h("div", { class: "ec-s" }, stat("My mentions", String(e.myMentions)), stat("All mentions", String(e.mentions)), stat("Share of voice", percent(e.mentions ? (e.myMentions / e.mentions) * 100 : null))));
}

const hit = (cell) => cell.named
  ? h("span", { class: "ec-hit", style: `background:color-mix(in srgb,var(--good) ${cell.position <= 1 ? 42 : cell.position <= 3 ? 28 : 16}%,transparent)` }, "✓ ", h("b", {}, cell.position === null ? "named" : `#${oneDecimal(cell.position)}`))
  : h("span", { class: cell.answered ? "ec-miss" : "nm0" }, cell.answered ? "Not named" : "No answer");

export async function render({ brand }) {
  const r = await get(`/api/report?brand=${encodeURIComponent(brand)}`);
  if (!r.engines.length) {
    return h("div", { class: "page" }, pageHead("AI Engines"), emptyState("No answers yet", "Run a check to see how each engine answers.", h("a", { class: "btn primary", href: "#/runs" }, "Run a check")));
  }
  const rows = matrixRows(r.prompts.filter((p) => p.responses > 0));
  const holder = h("div", { class: "card" });
  const paint = (page) => {
    const view = pageSlice(rows, page);
    holder.replaceChildren(
      h("div", { class: "scroll" }, h("table", { class: "stack" },
        h("thead", {}, h("tr", {}, h("th", {}, "Prompt"), ...r.engines.map((e) => h("th", { class: "c" }, e.label)))),
        h("tbody", {}, view.rows.map((row) => h("tr", { class: "clk" }, h("td", { class: "pt" }, h("a", { href: "#/prompts" }, row.text)), ...row.cells.map((c) => h("td", { class: "c" }, hit(c)))))))),
      h("div", { class: "pager" }, h("span", {}, `Showing ${view.start} to ${view.end} of ${rows.length}`),
        h("button", { class: "pgb", type: "button", disabled: !view.hasPrev, onclick: () => paint(page - 1) }, "Previous"),
        h("button", { class: "pgb", type: "button", disabled: !view.hasNext, onclick: () => paint(page + 1) }, "Next")));
  };
  paint(0);
  return h("div", { class: "page" },
    titleBlock("AI Engines", "Visibility is the share of each engine’s answers that name the brand."),
    h("div", { class: "ecards" }, r.engines.map(engineCard)),
    h("div", {}, h("h2", {}, "Which prompts name you on each engine"), h("p", { class: "hint" }, "Weakest prompts first. A tick means the engine named the brand in its answer, with the rank it gave.")),
    holder);
}
