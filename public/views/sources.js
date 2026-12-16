// Sources: the websites and pages the engines drew on. Laid out as in the MoltMentions report template:
// a Domains / URLs toggle, a Top 10 bar card, then a table of ten rows with Previous and Next.
import { emptyState, get, h, pageHead, segmented, tag } from "../ui.js";
import { safeHttpUrl } from "./safe-url.js";
import { barRows, pageSlice, sourceType } from "./sources-model.js";

const HINT = "The websites and pages the engines drew on in all the answers, whether or not they name the brand. A retrieval is an engine fetching a source for an answer. Counted across every answer in the latest results.";

const typeTag = (row) => {
  const { label, kind } = sourceType(row);
  return tag(label, kind === "own" ? "own" : undefined);
};

// "Top 10" card: one bar per row, scaled to the biggest.
const topCard = (title, rows) =>
  h("div", { class: "card" }, h("h3", {}, title),
    h("div", { class: "bars" }, rows.length
      ? barRows(rows).map((r) => h("div", { class: `tl${r.own ? " own" : ""}` }, h("span", { class: "cell" }, r.name), h("span", { class: "trk" }, h("i", { style: `width:${r.width}%` })), h("span", { class: "v" }, String(r.value))))
      : [h("p", { class: "hint" }, "No sources yet.")]));

// The table card with its "Showing x to y of ..." pager.
function tableCard({ head, rowOf, items, page, noun, total, onPage }) {
  const slice = pageSlice(items, page);
  return h("div", { class: "card" },
    h("div", { class: "scroll" }, h("table", { class: "stack" }, h("thead", {}, h("tr", {}, head.map(([label, right]) => h("th", { class: right ? "r" : "" }, label)))), h("tbody", {}, slice.rows.map(rowOf)))),
    h("div", { class: "pager" },
      h("span", { class: "tb" }, `Showing ${slice.start} to ${slice.end} of the top ${items.length} of ${total} ${noun}`),
      h("span", { class: "pgb" },
        h("button", { class: "pill", type: "button", disabled: !slice.hasPrev, onclick: () => onPage(page - 1) }, "Previous"),
        h("button", { class: "pill", type: "button", disabled: !slice.hasNext, onclick: () => onPage(page + 1) }, "Next"))));
}

export async function render({ brand }) {
  const data = await get(`/api/sources?brand=${encodeURIComponent(brand)}`);
  const view = { show: "d", d: 0, u: 0 };
  const box = h("div", { class: "stackcol" });
  const toggle = h("div", {});

  const domainRows = data.domains.map((d) => ({ name: d.domain, value: d.retrievals, own: d.sourceClass === "owned" }));
  const pageRows = data.pages.map((p) => ({ name: p.title || p.domain, value: p.retrievals, own: p.sourceClass === "owned" }));

  const domainsCards = () => [
    topCard("Top 10 domains", domainRows),
    tableCard({
      head: [["Domain"], ["Type"], ["Retrievals", true], ["Retrieved in", true], ["Pages", true], ["Brands mentioned", true]],
      items: data.domains, page: view.d, noun: "domains", total: data.totals.domains, onPage: (n) => { view.d = n; draw(); },
      rowOf: (d) => h("tr", { class: d.sourceClass === "owned" ? "you" : "" }, h("td", { class: "pt" }, d.domain), h("td", {}, typeTag(d)),
        h("td", { class: "r" }, String(d.retrievals)), h("td", { class: "r" }, `${d.share}%`), h("td", { class: "r" }, String(d.urls)), h("td", { class: "r" }, String(d.brands))),
    }),
  ];

  const pagesCards = () => [
    topCard("Top 10 pages", pageRows),
    tableCard({
      head: [["Page"], ["Type"], ["Domain"], ["Retrievals", true], ["Brands mentioned", true]],
      items: data.pages, page: view.u, noun: "pages", total: data.totals.pages, onPage: (n) => { view.u = n; draw(); },
      rowOf: (p) => {
        const href = safeHttpUrl(p.uri);
        return h("tr", { class: p.sourceClass === "owned" ? "you" : "" },
          h("td", { class: "pt" }, href ? h("a", { href, target: "_blank", rel: "noopener noreferrer" }, p.title || p.uri) : h("span", {}, p.title || p.uri), h("div", { class: "uri" }, p.uri)),
          h("td", {}, typeTag(p)), h("td", {}, p.domain), h("td", { class: "r" }, String(p.retrievals)), h("td", { class: "r" }, String(p.brands)));
      },
    }),
  ];

  const own = data.domains.filter((d) => d.sourceClass === "owned");
  const note = own.length
    ? h("p", { class: "note" }, `Your own site is cited: ${own[0].domain} drew ${own[0].retrievals} retrievals${own[1] ? `, and ${own[1].domain} ${own[1].retrievals}` : ""}.`)
    : null;

  function draw() {
    toggle.replaceChildren(segmented([{ value: "d", label: "Domains" }, { value: "u", label: "URLs" }], view.show, (v) => { view.show = v; draw(); }));
    box.replaceChildren(...(view.show === "d" ? domainsCards() : pagesCards()));
  }

  if (!data.domains.length && !data.pages.length) {
    return h("div", { class: "page" }, pageHead("Sources", HINT),
      emptyState("Nothing cited yet", "Run a check to see which sites the engines trust.", h("a", { class: "btn primary", href: "#/runs" }, "Run a check")));
  }
  draw();
  return h("div", { class: "page" }, pageHead("Sources", HINT, toggle), box, note);
}
