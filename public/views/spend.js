// Spend: the balance, today's limit, and every charge. Sightline never takes card details.
import { date, emptyState, get, h, pageHead, panel, stat, usd, usd2 } from "../ui.js";

const NAMES = { "runs.start": "Check", "prompts.add": "Prompts written", "brand_kit.enrich": "Brand profile", "page_audits.create": "Page audit", "crawl_insights.create": "Site scan", "content_ideas.recommendations": "Content ideas" };

export async function render() {
  const s = await get("/api/spend");
  const used = s.cap.capMicros ? Math.min(100, Math.round((s.cap.spentMicros / s.cap.capMicros) * 100)) : 0;
  const max = Math.max(1, ...s.usage.map((u) => u.micros));
  return h("div", { class: "page" }, pageHead("Spend", "What this account has spent, and what is left."),
    h("div", { class: "stats" },
      stat("Balance", usd2(s.availableMicros)),
      stat("Spent today", usd2(s.cap.spentMicros), h("span", { class: "delta flat" }, `of ${usd2(s.cap.capMicros)} daily limit`))),
    panel("Today's limit", "Sightline stops spending at this amount each day, whatever the balance.",
      h("div", { class: "meter", role: "progressbar", "aria-valuenow": String(used), "aria-valuemin": "0", "aria-valuemax": "100" }, h("span", { style: `width:${used}%` }))),
    panel("Spend by day", null, s.usage.length
      ? h("div", {}, s.usage.slice(-14).map((u) => h("div", { class: "barrow" }, h("span", {}, u.day), h("span", { class: "track" }, h("span", { class: "fill", style: `width:${Math.round((u.micros / max) * 100)}%` })), h("span", { class: "barvalue" }, usd2(u.micros)))))
      : h("p", { class: "muted" }, "Nothing spent yet.")),
    panel("Every charge", null, s.transactions.length
      ? h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "What"), h("th", {}, "Quantity"), h("th", { class: "num" }, "Amount"))),
          h("tbody", {}, s.transactions.slice(0, 50).map((t) => h("tr", {}, h("td", {}, date(t.at)), h("td", {}, NAMES[t.action] ?? t.action), h("td", {}, String(t.quantity)), h("td", { class: "num" }, usd(Math.abs(t.micros)))))))
      : emptyState("No charges yet", "Charges appear here after your first check.")));
}
