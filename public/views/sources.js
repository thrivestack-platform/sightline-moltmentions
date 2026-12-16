// Sources: which sites and pages the engines cite when they answer.
import { emptyState, get, h, pageHead, panel, segmented, tag } from "../ui.js";

export async function render({ brand }) {
  const box = h("div", { class: "page-body", style: "display:grid;gap:20px" });
  const page = h("div", { class: "page" });
  let filter = "";

  async function load() {
    const data = await get(`/api/sources?brand=${encodeURIComponent(brand)}${filter ? `&class=${filter}` : ""}`);
    box.replaceChildren(
      panel("Cited sites", "How often the engines drew on each site.",
        data.domains.length
          ? h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Site"), h("th", {}, "Type"), h("th", { class: "num" }, "Times cited"), h("th", { class: "num" }, "Share"))),
              h("tbody", {}, data.domains.map((d) => h("tr", {}, h("td", {}, d.domain, d.sourceClass === "owned" ? [" ", tag("yours", "yes")] : null), h("td", {}, d.type ?? ""), h("td", { class: "num" }, String(d.retrievals)), h("td", { class: "num" }, `${d.share}%`)))))
          : emptyState("Nothing cited yet", "Run a check to see which sites the engines trust.", h("a", { class: "btn primary", href: "#/runs" }, "Run a check"))),
      data.pages.length
        ? panel("Cited pages", null,
            h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Page"), h("th", {}, "Site"), h("th", { class: "num" }, "Times cited"))),
              h("tbody", {}, data.pages.slice(0, 25).map((p) => h("tr", {}, h("td", {}, h("a", { href: p.uri, target: "_blank", rel: "noopener noreferrer" }, p.title || p.uri)), h("td", {}, p.domain), h("td", { class: "num" }, String(p.retrievals)))))))
        : null);
  }
  const tabs = h("div", {});
  const drawTabs = () => tabs.replaceChildren(segmented([{ value: "", label: "All" }, { value: "earned", label: "Other sites" }, { value: "owned", label: "Your pages" }], filter, (v) => { filter = v; drawTabs(); load(); }));
  drawTabs();
  await load();
  page.append(pageHead("Sources", "Where the engines get their answers from.", tabs), box);
  return page;
}
