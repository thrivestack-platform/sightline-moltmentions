// Recommendations: a parent in the left menu with child pages, drawn like the MoltMentions
// recommendations report. Technical fixes (crawl, entity, content and SEO) and content
// recommendations (owned, earned), each with who should act and a prompt to hand to an agent.
// The three paid actions (scan, page audit, content ideas) stay quote-first through payFlow.
import { date, get, h, modal, pageHead, payFlow } from "../ui.js";
import { checkItem, ideaItem, nextStep } from "./rec-items.js";
import { citedSites, countByGroup, sortByPriority, splitIdeas, statusCounts, toChecks, workflow } from "./rec-model.js";

const WHO = {
  audit: ["Web developers", "Engineering", "SEO", "Content managers"],
  owned: ["Web developers", "Content managers", "SEO"],
  earned: ["PR", "Media", "Communications"],
};

const STAGES = [
  { id: "crawl", name: "Crawl insights", score: "Crawl readiness", blurb: (d) => `Can AI crawlers reach and read ${d}. Ordered by priority.` },
  { id: "entity", name: "Entity signals", score: "Entity signals", blurb: (d) => `Schema and entity signals that tell AI engines who ${d} is. Ordered by priority.` },
  { id: "seo", name: "Content and SEO", score: "Content and SEO", blurb: () => "How the audited pages are structured and written for answer engines. Ordered by priority." },
  { id: "owned", name: "Owned", blurb: (d, n) => `Pages to publish on ${d}. ${n} recommendation${n === 1 ? "" : "s"}, each with a prompt to draft it.` },
  { id: "earned", name: "Earned", blurb: (d, n) => `Placements on other sites the engines cite. ${n} recommendation${n === 1 ? "" : "s"}.` },
];

function runActions({ brand, reload }) {
  const askPage = () => {
    const url = h("input", { placeholder: `https://${brand}/pricing`, inputmode: "url", value: `https://${brand}/` });
    const m = modal(h("div", {}, h("label", { class: "field" }, "Page to audit", url),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => m.close() }, "Cancel"),
        h("button", { class: "btn primary", type: "button", onclick: () => { m.close(); payFlow({ title: "Audit a page", request: { kind: "page_audit", brand, pageUrl: url.value.trim() }, confirmLabel: "Audit it", onDone: reload }); } }, "Check the cost"))), { title: "Audit a page" });
  };
  return {
    page: askPage,
    crawl: () => payFlow({ title: "Scan your site", request: { kind: "crawl", brand }, confirmLabel: "Scan it", onDone: reload }),
    ideas: () => payFlow({ title: "Content ideas", intro: "Recommendations based on where competitors are cited and you are not.", request: { kind: "ideas", brand }, confirmLabel: "Write them", onDone: reload }),
  };
}

const runButton = (label, onclick, primary = false) => h("button", { class: `btn${primary ? " primary" : ""}`, type: "button", onclick }, label);
const who = (label, roles) => h("div", { class: "who" }, h("b", {}, label), ...roles.map((r) => h("u", { class: "lbl" }, r)));

const goStage = (id) => { location.hash = `#/recommendations/${id}`; };

// The cover card: what this report is, the scan scores, and the Completed / Still to do timeline.
function cover(ctx) {
  const { brand, data, counts, run } = ctx;
  const latest = data.audits[0] ?? data.crawl;
  const wf = workflow({ crawl: data.crawl, audits: data.audits.length, ideas: data.ideas.length });
  const tiles = latest
    ? [["Score", latest.score == null ? "n/a" : `${latest.score}/100`], ["Passed", latest.passed], ["Warned", latest.warned], ["Failed", latest.failed], ["Tech stack", (latest.techStack ?? []).join(", ")]]
        .filter(([, v]) => v !== "" && v != null)
    : [];
  const missing = [];
  if (!data.crawl) missing.push("a site scan");
  if (!data.audits.length) missing.push("a page audit");
  if (!data.ideas.length) missing.push("content ideas");
  const key = (label, done) => h("span", { class: "wk" }, h("i", { class: `wf-i${done ? " on" : ""}`, "aria-hidden": "true" }, done ? "\u2713" : ""), label);
  return h("section", { class: "cover2" },
    h("h2", { class: "cov-h" }, "Recommended Actions"),
    h("p", { class: "cov-p" }, counts.total
      ? `How ${brand} reads to AI engines, in the order an engine meets a brand: crawl, entity, page, then what to publish. ${counts.total} action${counts.total === 1 ? "" : "s"} in all.`
      : `Nothing to act on yet for ${brand}. Run a scan, a page audit or content ideas to get recommendations.`),
    missing.length ? h("p", { class: "cov-p" }, h("strong", {}, "Next step \u279c "), `Not run yet: ${missing.join(", ")}. Each one shows its price first.`) : null,
    tiles.length ? h("div", { class: "rec-kv" }, ...tiles.map(([k, v]) => h("div", {}, h("span", {}, k), h("b", {}, String(v))))) : null,
    h("div", { class: "wf", "aria-label": "Workflow progress" },
      h("div", { class: "wf-keys" }, key("Completed", true), key("Still to do", false)),
      h("ol", { class: "wfs" }, ...wf.steps.map((w) => h("li", { class: w.done ? "done" : "todo" },
        h("i", { class: "wf-i", "aria-hidden": "true" }, w.done ? "\u2713" : ""), h("span", { class: "wf-t" }, w.label)))),
      h("div", { class: "wf-ctas" },
        ...wf.next.map((n, i) => h("button", { class: `wf-cta ${i ? "wf-cta-b" : "wf-cta-a"}`, type: "button", onclick: n.to === "crawl" ? run.crawl : run.page }, `${n.label} \u2192`)),
        data.ideas.length ? null : h("button", { class: "wf-cta wf-cta-a", type: "button", onclick: run.ideas }, "Content ideas \u2192"))));
}

// Which stage produced what, with who fixes it: the audit on the left, then owned and earned.
function produced(ctx) {
  const { data, counts, run } = ctx;
  const pages = data.audits.length;
  const card = (cls, color, title, text, roles, extra) => h("div", { class: `cpx-g ${cls}` },
    h("div", { class: "cpx-c", style: `--c:var(${color})` }, h("strong", {}, title), h("span", {}, text), roles ? who("Who fixes it", roles) : null),
    extra ?? null);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return h("div", { class: "cpx", "aria-label": "What each stage produced" },
    card("cpx-a", "--s3", "Audited your site", "AI crawlability, entity signals (schema), snippets and answer-ready content (AEO), and SEO structure.", WHO.audit,
      h("div", { class: "cpx-c cpx-sub", style: "--c:var(--s1)" },
        h("strong", {}, pages ? `Audited ${plural(pages, "page")}` : "Audited your site"),
        h("span", {}, "Want more pages covered? ", h("button", { class: "linkbtn", type: "button", onclick: run.page }, "Audit another page"), "."))),
    card("cpx-b", "--s4", `${plural(counts.owned, "owned media piece")} for your website`, "Pages to publish on your site.", WHO.owned),
    card("cpx-d", "--s5", plural(counts.earned, "earned media piece"), "Placements on other sites the engines cite.", WHO.earned));
}

function overview(ctx) {
  const { counts } = ctx;
  return h("div", {},
    cover(ctx),
    h("div", { class: "flow-head" }, h("h3", {}, "How AI engines reach your brand"), h("span", { class: "hint" }, "Copy-paste ready fixes. Pick a stage to open its list.")),
    h("div", { class: "stepper", role: "group", "aria-label": "Stages" },
      ...STAGES.map((s, i) => h("a", { class: "rstp", href: `#/recommendations/${s.id}`, style: `--c:var(--s${i + 1})` },
        h("span", { class: "sn1" }, h("i", {}, String(i + 1)), ` ${s.name}`),
        h("span", { class: "sn2" }, `${counts[s.id]} action${counts[s.id] === 1 ? "" : "s"}`)))),
    h("div", { class: "stcap" }, h("span", {}, "Technical recommendations"), h("span", {}, "Content recommendations")),
    produced(ctx));
}

// "Sort by" for a list page. The list is drawn by `draw(sorted)` and drawn again when the choice changes.
const SORTS = [["priority", "Priority"], ["name", "Name"], ["default", "Default"]];
let sortMode = "priority";
function sortable(items, draw) {
  const holder = h("div", {});
  const buttons = SORTS.map(([id, label]) => h("button", { class: "sortbtn", type: "button", "aria-pressed": String(id === sortMode), "data-sort": id }, label));
  const paint = () => {
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.sort === sortMode));
    holder.replaceChildren(draw(sortByPriority(items, sortMode)));
  };
  for (const b of buttons) b.addEventListener("click", () => { sortMode = b.dataset.sort; paint(); });
  paint();
  return h("div", {}, items.length > 1 ? h("div", { class: "sortbar", role: "group", "aria-label": "Sort by" }, h("span", { class: "hint" }, "Sort by"), ...buttons) : null, holder);
}

function techPane(ctx, stage) {
  const { brand, checks, run, data } = ctx;
  const all = checks.filter((c) => c.g === stage.id);
  const open = all.filter((c) => c.s !== "PASS");
  const passing = all.filter((c) => c.s === "PASS");
  const { warn, fail } = statusCounts(all);
  // A scan's summary may count passes that its list does not itemise. Those still count in the strip.
  const unlisted = stage.id === "crawl" ? Math.max(0, (data.crawl?.passed ?? 0) - passing.length) : 0;
  const passes = passing.length + unlisted;
  const total = all.length + unlisted;
  const pct = total ? Math.round((passes * 100) / total) : 0;
  const seg = (cls, n) => h("i", { class: cls, style: `width:${total ? (n * 100) / total : 0}%` });
  const audited = stage.id === "crawl" ? Boolean(data.crawl) : data.audits.length > 0;
  const empty = stage.id === "crawl" && !audited
    ? nextStep("Crawl insights was not run for this brand.", runButton("Scan my site", run.crawl, true))
    : !audited
      ? nextStep("No page was audited for this brand.", runButton("Audit a page", run.page, true))
      : nextStep(`The latest ${stage.id === "crawl" ? "scan" : "page audit"} returned no ${stage.name.toLowerCase()} checks. Audit another page to look again.`, runButton("Audit a page", run.page));
  return h("div", {},
    total ? h("div", { class: "pane-head" },
      h("div", { class: "rec-barrow" },
        h("span", { class: "rec-bar" }, seg("p", passes), seg("w", warn), seg("f", fail)),
        h("span", { class: "hint" }, `${passes} pass \u00b7 ${warn} warn \u00b7 ${fail} fail`)),
      h("div", { class: "scorebox" }, h("span", { class: "sv" }, String(passes), h("small", {}, `/${total}`)),
        h("div", {}, h("div", { class: "sl" }, stage.score), h("div", { class: "sn" }, "checks passing"),
          h("span", { class: "sbar" }, h("i", { style: `width:${pct}%;background:${pct >= 70 ? "var(--good)" : pct >= 40 ? "var(--mid)" : "var(--bad)"}` }))))) : null,
    open.length ? sortable(open, (list) => h("ol", { class: "rec-items" }, ...list.map((c) => checkItem(c, brand)))) : (total ? h("p", { class: "hint" }, "Every check passes.") : empty),
    passes ? h("details", { class: "okl" }, h("summary", {}, `${passes} ${passes === 1 ? "check passes" : "checks pass"}`),
      h("ul", {}, ...passing.map((c) => h("li", {}, h("span", { class: "rec-st pass" }, "PASS"), c.t.replaceAll("_", " "))),
        unlisted ? h("li", { class: "hint" }, `${unlisted} more passed in the scan and are not itemised.`) : null)) : null);
}

function contentPane(ctx, stage) {
  const { brand, owned, earned, run } = ctx;
  const list = stage.id === "owned" ? owned : earned;
  const none = nextStep("No content recommendations were generated for this brand.", runButton("Content ideas", run.ideas, true));
  return h("div", {},
    list.length ? sortable(list, (sorted) => h("ol", { class: "rec-items" }, ...sorted.map((i) => ideaItem(i, stage.id, brand, { brandName: ctx.brandName, sites: citedSites(ctx.topDomains, brand, i.winning ?? []) }))))
      : (owned.length || earned.length ? h("p", { class: "hint" }, `No ${stage.id} recommendations were returned.`) : none));
}

export async function render({ brand, reload, state, arg = "overview" }) {
  const q = encodeURIComponent(brand);
  // The most-cited sites are extra: if reading them fails, the pages still draw without that block.
  const [data, cited] = await Promise.all([get(`/api/recommendations?brand=${q}`), get(`/api/sources?brand=${q}`).catch(() => null)]);
  const checks = toChecks(data);
  const { owned, earned } = splitIdeas(data.ideas);
  const counts = countByGroup(checks, data.ideas);
  document.dispatchEvent(new CustomEvent("rec-counts", { detail: counts }));
  const run = runActions({ brand, reload });
  document.dispatchEvent(new CustomEvent("rec-meta", { detail: { audited: date(data.at) } }));
  const ctx = { brand, brandName: state?.brand?.name ?? brand, data, checks, owned, earned, counts, run, topDomains: cited?.domains ?? [] };
  const stage = STAGES.find((s) => s.id === arg);
  const title = stage ? stage.name : "Recommendations";
  const sub = stage ? stage.blurb(brand, counts[stage.id]) : "What to fix and publish so AI engines name and cite you more.";
  const pane = !stage ? overview(ctx) : (["owned", "earned"].includes(stage.id) ? contentPane(ctx, stage) : techPane(ctx, stage));
  return h("div", { class: "page" },
    pageHead(title, sub, runButton("Audit a page", run.page), runButton("Scan my site", run.crawl), runButton("Content ideas", run.ideas, true)),
    pane);
}
