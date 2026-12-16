// Actions: what to fix. Page audits, a whole-site scan and content ideas. All three are paid and quoted.
import { date, emptyState, errorText, get, h, modal, pageHead, panel, payFlow, tag } from "../ui.js";

export async function render({ brand, reload }) {
  const a = await get(`/api/actions?brand=${encodeURIComponent(brand)}`);

  async function openDetail(kind, item) {
    const box = h("div", {}, h("p", { class: "muted" }, "Loading…"));
    modal(box, { title: kind === "crawl" ? "Site scan" : item.pageUrl ?? "Page audit" });
    try {
      const d = await get(`/api/audit/${kind}/${encodeURIComponent(item.id)}`);
      box.replaceChildren(
        h("p", { class: "stat" }, h("strong", { style: "font-size:1.6rem" }, d.score === null ? "—" : `${d.score}/100`)),
        d.summary ? h("p", { class: "muted" }, `${d.summary.critical} critical, ${d.summary.high} high, ${d.summary.medium} medium, ${d.summary.low} low`) : null,
        ...d.fixes.map((f) => h("div", { class: "answer" }, h("p", {}, tag(f.priority, f.priority), " ", h("strong", {}, f.check.replaceAll("_", " "))),
          h("p", { class: "muted" }, f.why), f.code ? h("pre", {}, f.code) : null)));
    } catch (e) {
      box.replaceChildren(h("p", { class: "error", role: "alert" }, errorText(e)));
    }
  }

  const askPage = () => {
    const url = h("input", { placeholder: `https://${brand}/pricing`, inputmode: "url", value: `https://${brand}/` });
    const m = modal(h("div", {}, h("label", { class: "field" }, "Page to audit", url),
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => m.close() }, "Cancel"),
        h("button", { class: "btn primary", onclick: () => { m.close(); payFlow({ title: "Audit a page", request: { kind: "page_audit", brand, pageUrl: url.value.trim() }, confirmLabel: "Audit it", onDone: reload }); } }, "Check the cost"))), { title: "Audit a page" });
  };

  const list = (items, kind) => items.length
    ? h("table", {}, h("tbody", {}, items.map((i) => h("tr", { class: "clickable", tabindex: "0", onclick: () => openDetail(kind, i), onkeydown: (e) => e.key === "Enter" && openDetail(kind, i) },
        h("td", {}, i.pageUrl ?? brand), h("td", {}, date(i.at)), h("td", { class: "num" }, i.score === null ? i.status : `${i.score}/100`)))))
    : h("p", { class: "muted" }, "None yet.");

  const ideas = (channel) => a.ideas.filter((i) => i.channel === channel);
  const ideaList = (items) => items.length
    ? h("div", {}, items.map((i) => h("div", { class: "answer" }, h("p", {}, tag(i.priority, i.priority), " ", h("strong", {}, i.title)), h("p", { class: "muted" }, i.rationale))))
    : h("p", { class: "muted" }, "None yet.");

  return h("div", { class: "page" },
    pageHead("Actions", "What to fix so engines name and cite you more.",
      h("button", { class: "btn", onclick: askPage }, "Audit a page"),
      h("button", { class: "btn", onclick: () => payFlow({ title: "Scan your site", request: { kind: "crawl", brand }, confirmLabel: "Scan it", onDone: reload }) }, "Scan my site"),
      h("button", { class: "btn primary", onclick: () => payFlow({ title: "Content ideas", intro: "Recommendations based on where competitors are cited and you are not.", request: { kind: "ideas", brand }, confirmLabel: "Write them", onDone: reload }) }, "Content ideas")),
    h("div", { class: "grid2" }, panel("Page audits", "Click one to read its fixes.", list(a.audits, "page")), panel("Site scans", null, list(a.crawls, "crawl"))),
    a.ideas.length
      ? h("div", { class: "grid2" }, panel("Write on your site", null, ideaList(ideas("onsite"))), panel("Get mentioned elsewhere", null, ideaList(ideas("earned"))))
      : panel("Content ideas", null, emptyState("No ideas yet", "Run content ideas to get a list of pages to write and places to get listed.")));
}
