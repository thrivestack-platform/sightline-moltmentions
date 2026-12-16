// Overview: how visible the brand is now, how that changed, and where it loses.
import { barRow, date, delta, emptyState, get, h, lineChart, pageHead, panel, pct, stat } from "../ui.js";

export async function render({ brand }) {
  const o = await get(`/api/overview?brand=${encodeURIComponent(brand)}`);
  const runButton = h("a", { class: "btn primary", href: "#/runs" }, "Run a new check");
  if (o.empty) {
    return h("div", { class: "page" }, pageHead("Overview"),
      emptyState("No prompts yet", "Add the prompts your buyers would ask, then run a check.", h("a", { class: "btn primary", href: "#/prompts" }, "Add prompts")));
  }
  if (!o.current) {
    return h("div", { class: "page" }, pageHead("Overview", null, runButton),
      emptyState("No answers yet", "Run a check to see where the AI engines mention you.", h("a", { class: "btn primary", href: "#/runs" }, "Run your first check")));
  }
  const { current: c, previous: p } = o;
  const run = o.run ? `Latest check: ${date(o.run.completed_at ?? o.run.created_at)}` : null;
  return h("div", { class: "page" },
    pageHead("Overview", run ?? "Last 30 days compared with the 30 days before.", runButton),
    h("div", { class: "stats" },
      stat("Visibility", pct(c.visibility), delta(c.visibility, p?.visibility)),
      stat("Average position", c.avg_rank === null ? "not measured" : c.avg_rank.toFixed(1), delta(c.avg_rank, p?.avg_rank, { digits: 1, scale: 1, lowerIsBetter: true })),
      stat("Share of voice", pct(o.shareOfVoice)),
      stat("Citations", String(c.citations), delta(c.citations, p?.citations, { scale: 1 }))),
    panel("Visibility over time", "How often the engines name you, week by week.", lineChart(o.series.map((s) => ({ label: s.label, value: s.visibility })))),
    h("div", { class: "grid2" },
      panel("By engine", "Last 30 days.", ...(o.engines.length ? o.engines.map((e) => barRow(e.label, e.visibility, pct(e.visibility))) : [h("p", { class: "muted" }, "No answers in this window.")])),
      panel("Where you lose", "Prompts where the engines rarely name you.",
        ...(o.losing.length
          ? o.losing.map((l) => h("div", { class: "lose-row" },
              h("a", { href: "#/prompts" }, l.text), h("span", { class: "muted" }, l.winners.length ? `${l.winners.join(", ")} win` : pct(l.visibility))))
          : [h("p", { class: "muted" }, "You are named in most answers. Nothing to fix here.")]))));
}
