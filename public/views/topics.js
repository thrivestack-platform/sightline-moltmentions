// Topics: who wins each topic (the template's heat table), then the topic table. Reads /api/report.
import { emptyState, get, h, pageHead, visibilityDot } from "../ui.js";
import { logo } from "./logo.js";
import { brandCell, brandNames, oneDecimal, percent, tint, titleBlock } from "./report-parts.js";
import { brandShares, topicRows, topicTable } from "./report-model.js";

const COLUMNS = 5; // you and the four brands named most

export async function render({ brand, state }) {
  const r = await get(`/api/report?brand=${encodeURIComponent(brand)}`);
  const name = state.brand?.name ?? brand;
  const measured = r.prompts.filter((p) => p.responses > 0);
  if (!measured.length) {
    return h("div", { class: "page" }, pageHead("Topics"), emptyState("No answers yet", "Run a check to see which topics you win.", h("a", { class: "btn primary", href: "#/runs" }, "Run a check")));
  }
  const label = brandNames(r.kit, brand, name);
  const brands = brandShares(measured, brand).slice(0, COLUMNS).map((b) => b.domain);
  if (!brands.includes(brand)) brands.unshift(brand);
  const rows = topicRows(measured, brands, brand);
  const wins = rows.filter((x) => x.win).length;

  const heat = h("section", { class: "card" },
    h("div", { class: "ch" }, h("h3", {}, "Who wins each topic"), h("span", { class: "hint" }, "Share of answers naming each brand, by topic. ★ marks the leader.")),
    h("p", { class: "note" }, `${name} leads ${wins} of ${rows.length} topics. Shares are counted from the prompts in each topic and every engine's answer to them.`),
    h("div", { class: "scroll" }, h("table", { class: "heat" },
      h("thead", {}, h("tr", {}, h("th", {}, "Topic"), ...brands.map((d) => h("th", { class: "c" }, brandCell(d, label(d)))), h("th", {}, "Leader"), h("th", {}, name))),
      h("tbody", {}, rows.map((row) => h("tr", {},
        h("td", { class: "ink" }, row.topic),
        ...brands.map((d) => h("td", { class: "c", style: tint(row.shares[d] / 100, d === row.leader ? 46 : 20) }, h("b", {}, percent(row.shares[d])), d === row.leader ? " ★" : "")),
        h("td", {}, brandCell(row.leader, label(row.leader))),
        h("td", {}, h("span", { class: `tag ${row.win ? "good" : "bad"}` }, row.win ? "Win" : "Lose"))))))));

  const table = h("section", { class: "card" },
    h("div", { class: "ch" }, h("h3", {}, "Topics you win and lose"), h("span", { class: "hint" }, "Pooled from the raw answers, not averaged")),
    h("div", { class: "scroll" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Topic"), ...["Visibility", "Avg rank", "Citations", "Responses"].map((t) => h("th", { class: "r" }, t)))),
      h("tbody", {}, topicTable(measured).map((t) => h("tr", {},
        h("td", { class: "ink" }, t.topic), h("td", { class: "r", style: tint(t.visibility ?? 0, 18) }, visibilityDot(t.visibility)),
        h("td", { class: "r" }, oneDecimal(t.position)), h("td", { class: "r" }, String(t.citations)), h("td", { class: "r" }, String(t.responses))))))));

  return h("div", { class: "page" }, titleBlock("Topics", "Which topics you and your competitors win, and the topic table from the check."), heat, table);
}
