// Spend, laid out like the report template: what each paid step billed with a total, the balance left,
// and the latest check as a card. Sightline also shows today's limit and every charge. It never takes card details.
import { date, emptyState, get, h, pageHead, panel, usd, usd2 } from "../ui.js";
import { spendByStep } from "./spend-model.js";

const NAMES = { "runs.start": "Check", "prompts.add": "Prompts written", "brand_kit.enrich": "Brand profile", "page_audits.create": "Page audit", "crawl_insights.create": "Site scan", "content_ideas.recommendations": "Content ideas" };

const fact = (label, value) => h("div", {}, h("span", {}, label), h("b", {}, value || "Not available"));
const when = (iso) => (iso ? `${date(iso)}, ${new Date(iso).toISOString().slice(11, 16)} UTC` : "");

function runCard(run) {
  const minutes = run?.completed_at && run?.created_at ? Math.max(1, Math.round((new Date(run.completed_at) - new Date(run.created_at)) / 60000)) : null;
  return h("section", { class: "card" }, h("h3", {}, "The latest check"),
    run ? h("div", { class: "lgrid" },
      fact("Status", String(run.status ?? "").replace(/^./, (x) => x.toUpperCase())), fact("Started", when(run.created_at)),
      fact("Finished", when(run.completed_at)), fact("Time taken", minutes ? `${minutes} min` : ""),
      run.progress_total ? fact("Answers", `${run.progress_current ?? 0} of ${run.progress_total}`) : null)
      : h("p", { class: "hint" }, "No check has run yet."));
}

export async function render({ brand }) {
  const [s, status] = await Promise.all([get("/api/spend"), get(`/api/status?brand=${encodeURIComponent(brand)}`)]);
  const used = s.cap.capMicros ? Math.min(100, Math.round((s.cap.spentMicros / s.cap.capMicros) * 100)) : 0;
  const steps = spendByStep(s.transactions, NAMES);
  const max = Math.max(1, ...steps.map((x) => x.micros));
  const total = steps.reduce((sum, x) => sum + x.micros, 0);
  return h("div", { class: "page" }, pageHead("Spend", "What each paid step billed, then the facts of the latest check."),
    steps.length
      ? h("div", { class: "scroll" }, h("table", {},
          h("thead", {}, h("tr", {}, h("th", {}, "Step"), h("th", { class: "r" }, "Billed"))),
          h("tbody", {}, steps.map((x) => h("tr", {}, h("td", {}, x.kind ? h("span", { class: "tg" }, x.kind) : null, x.kind ? " " : "", h("span", { class: "muted" }, `${x.count} × `), h("span", { class: "ink" }, x.name)),
            h("td", { class: "r" }, h("div", { class: "cbar" }, h("i", { style: `width:${Math.round((x.micros / max) * 100)}%` })), usd(x.micros)))),
            h("tr", { class: "you" }, h("td", {}, "Total"), h("td", { class: "r" }, usd(total))))))
      : emptyState("No charges yet", "Charges appear here after your first check."),
    h("p", { class: "note" }, `Balance left: ${usd2(s.availableMicros)}. Spent today: ${usd2(s.cap.spentMicros)} of a ${usd2(s.cap.capMicros)} daily limit.`),
    panel("Today's limit", "Sightline stops spending at this amount each day, whatever the balance.",
      h("div", { class: "meter", role: "progressbar", "aria-valuenow": String(used), "aria-valuemin": "0", "aria-valuemax": "100" }, h("span", { style: `width:${used}%` }))),
    runCard(status.run),
    panel("Every charge", null, s.transactions.length
      ? h("div", { class: "scroll tall" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "What"), h("th", {}, "Quantity"), h("th", { class: "r" }, "Amount"))),
          h("tbody", {}, s.transactions.slice(0, 50).map((t) => h("tr", {}, h("td", {}, date(t.at)), h("td", {}, NAMES[t.action] ?? t.action), h("td", {}, String(t.quantity)), h("td", { class: "r" }, usd(Math.abs(t.micros))))))))
      : h("p", { class: "hint" }, "Nothing charged yet.")));
}
