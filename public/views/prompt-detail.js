// The prompt detail, laid out like the prompt panel in the MoltMentions report template (question bubble, engine tabs,
// the engine's answer, a metrics strip, and a side column of brands named and sources listed).
// It opens in a drawer on the right, as in the template, with the page dimmed behind it. Escape, the Close
// button or a click on the dimmed page closes it.
import { errorText, h, tag } from "../ui.js";
import { parseMarkdown } from "./markdown.js";
import { logo } from "./logo.js";
import { brandRows, engineLabel, latestByEngine, readingLine, sourceRows } from "./prompt-model.js";

const pct = (v) => (typeof v === "number" ? `${Math.round(v * 100)}%` : "No data");
const position = (rank) => (rank == null ? "Not named" : String(Math.round(rank * 10) / 10));

const inlineNodes = (parts) =>
  parts.map((p) => {
    if (p.t === "b") return h("strong", {}, p.v);
    if (p.t === "code") return h("code", {}, p.v);
    if (p.t === "a") return h("a", { href: p.href, target: "_blank", rel: "noopener noreferrer" }, p.v);
    if (p.t === "sep") return h("span", { class: "lsep" }, ` ${p.v} `);
    return p.v;
  });

function answerBody(text) {
  return parseMarkdown(text).map((b) => {
    if (b.type === "h") return h("h4", {}, ...inlineNodes(b.inline));
    if (b.type === "ul" || b.type === "ol") return h(b.type, {}, ...b.items.map((item) => h("li", {}, ...inlineNodes(item))));
    if (b.type === "code") return h("pre", {}, h("code", {}, b.text));
    if (b.type === "table") {
      return h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ...b.head.map((c) => h("th", {}, ...inlineNodes(c))))),
        h("tbody", {}, ...b.rows.map((r) => h("tr", {}, ...r.map((c) => h("td", {}, ...inlineNodes(c))))))));
    }
    return h("p", {}, ...inlineNodes(b.inline));
  });
}

const metric = (label, value) => h("div", {}, h("span", {}, label), h("b", {}, value));

export function createPromptDetail({ brandName, brandDomain, marketNoun = "matching", engines, loadAnswers, onChange = () => {}, onRemove = null }) {
  const root = h("aside", { class: "drawer pdetail", hidden: true, tabindex: "-1", role: "dialog", "aria-modal": "true", "aria-label": "Prompt detail" });
  const backdrop = h("div", { class: "drawer-bg", hidden: true });
  const wrap = h("div", { class: "drawer-wrap" }, backdrop, root);
  const order = engines.map((e) => e.id);
  const cur = { list: [], idx: 0, engine: null, latest: [], status: "idle", error: "", opener: null };

  const prompt = () => cur.list[cur.idx];

  // The right column lists only the brands the engine named, as in the template.
  function sidebar(answer) {
    if (!answer) return [];
    const brands = brandRows(answer.brands);
    return [
      h("div", { class: "sh" }, `Brands named by ${engineLabel(answer.engine, engines)}`),
      h("ul", { class: "bl" }, brands.length
        ? brands.map((b) => h("li", { class: b.own ? "own" : "" }, logo(b.domain), h("span", { class: "bn" }, b.name),
          b.rank == null ? null : h("span", { class: "bc" }, `#${b.rank}`), b.own ? tag("You", "own") : null))
        : [h("li", {}, h("span", { class: "bn nm0" }, "None named"))]),
    ];
  }

  // The pages the engine listed sit under its answer, in the left column.
  function sourcesBlock(answer) {
    const sources = sourceRows(answer.citations, brandDomain);
    const own = sources.filter((s) => s.own).length;
    return [
      h("div", { class: "sh" }, "Sources it listed"),
      sources.length
        ? h("p", { class: "hint" }, `${sources.length} ${sources.length === 1 ? "page" : "pages"} listed${own ? `, ${own} from your site.` : ", none from your site."}`)
        : h("p", { class: "hint" }, "This answer listed no sources."),
      h("ul", { class: "bl srcl" }, sources.map((s) => h("li", { class: s.own ? "own" : "" }, logo(s.domain),
        h("span", { class: "src" }, s.href ? h("a", { href: s.href, target: "_blank", rel: "noopener noreferrer" }, s.title) : h("span", { class: "bn" }, s.title),
          h("span", { class: "uri" }, s.domain)), s.own ? tag("Your site", "own") : null))),
    ];
  }

  function mainColumn(p, answer) {
    const parts = [h("div", { class: "bubble" }, p.text)];
    if (cur.status === "loading") return [...parts, h("div", { class: "skel" }, h("i"), h("i"), h("i")), h("p", { class: "hint" }, "Loading the answers…")];
    if (cur.status === "err") return [...parts, h("p", { class: "error", role: "alert" }, cur.error)];
    if (!cur.latest.length) return [...parts, h("p", { class: "note" }, "No answers yet. Run a check first, then the engines' answers appear here.")];

    const facts = [["Topic", p.topic], ["Intent", p.intent], ["Branding", p.branding], ["Persona", p.persona]].filter(([, v]) => v);
    // Every engine has a tab, as in the template. One with no saved answer says so.
    const tabs = [...engines.map((e) => e.id), ...cur.latest.map((a) => a.engine).filter((id) => !order.includes(id))];
    const tabRow = h("div", { class: "seg etabs", role: "group", "aria-label": "Engine" }, tabs.map((id) =>
      h("button", { type: "button", "aria-pressed": String(id === cur.engine), onclick: () => { cur.engine = id; draw(); } }, engineLabel(id, engines))));
    const stats = [
      h("div", { class: "mstrip" },
        metric("Visibility", pct(p.visibility)), metric("Position", position(p.position)),
        metric("Mentions", `${p.myMentions ?? 0} of ${p.mentions ?? 0}`), metric("Citations", String(p.citations ?? 0)),
        metric("Share of voice", pct(p.shareOfVoice))),
      facts.length ? h("div", { class: "lgrid" }, facts.map(([label, value]) => h("div", {}, h("span", {}, label), h("b", {}, value)))) : null,
      h("p", { class: "reading" }, readingLine(brandName, cur.latest, engines, marketNoun)),
    ];
    if (!answer) {
      return [...parts, tabRow, h("div", { class: "ahead" }, h("strong", {}, engineLabel(cur.engine, engines)), tag("No answer yet", "")),
        h("p", { class: "note" }, "No answer was saved for this engine."), ...stats];
    }
    const named = answer.mentioned;
    const verdict = named ? `Named ${brandName}${answer.rank == null ? "" : `, position ${position(answer.rank)}`}` : answer.brands?.length ? `Did not name ${brandName}` : "Named no brands";
    return [
      ...parts,
      tabRow,
      h("div", { class: "ahead" }, h("strong", {}, engineLabel(answer.engine, engines)), tag(verdict, named ? "good" : "bad"),
        answer.at ? h("span", { class: "hint" }, new Date(answer.at).toLocaleDateString()) : null),
      h("div", { class: "sh" }, "What it answered"),
      h("div", { class: "amd" }, ...(answer.text ? answerBody(answer.text) : [h("p", { class: "note" }, "This engine returned no answer text.")])),
      ...sourcesBlock(answer),
      ...stats,
    ];
  }

  function draw() {
    const p = prompt();
    if (!p) return;
    const answer = cur.latest.find((a) => a.engine === cur.engine);
    root.replaceChildren(
      h("div", { class: "dr-head" },
        h("div", { class: "dr-nav" },
          h("button", { class: "btn small", type: "button", disabled: cur.idx <= 0, onclick: () => step(-1) }, "Previous"),
          h("button", { class: "btn small", type: "button", disabled: cur.idx >= cur.list.length - 1, onclick: () => step(1) }, "Next"),
          h("span", { class: "dr-count" }, `${cur.idx + 1} of ${cur.list.length}`)),
        h("span", { class: "dr-end" },
          onRemove ? h("button", { class: "btn small danger", type: "button", onclick: () => onRemove(prompt()) }, "Remove prompt") : null,
          h("button", { class: "btn small", type: "button", onclick: close }, "Close"))),
      h("div", { class: "dr-body" }, h("div", { class: "dr-cols" },
        h("div", { class: "dr-main" }, ...mainColumn(p, answer)),
        h("div", { class: "dr-side" }, ...sidebar(cur.status === "ok" ? answer : null)))));
  }

  async function load() {
    const p = prompt();
    cur.latest = [];
    cur.status = "loading";
    draw();
    try {
      const all = await loadAnswers(p.id);
      if (prompt() !== p) return; // the reader moved on while this loaded
      cur.latest = latestByEngine(all, order);
      cur.status = "ok";
      if (!cur.latest.some((a) => a.engine === cur.engine)) cur.engine = cur.latest[0]?.engine ?? null;
    } catch (e) {
      if (prompt() !== p) return;
      cur.status = "err";
      cur.error = errorText(e);
    }
    draw();
  }

  function step(delta) {
    cur.idx = Math.min(Math.max(cur.idx + delta, 0), cur.list.length - 1);
    onChange(prompt());
    load();
    root.querySelector(".dr-body")?.scrollTo?.({ top: 0 });
  }

  function close() {
    root.hidden = true;
    backdrop.hidden = true;
    onChange(null);
    cur.opener?.focus?.({ preventScroll: true });
  }

  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  backdrop.addEventListener("click", close);

  return {
    el: wrap,
    close,
    // `list` is what Previous and Next walk through (the prompts as filtered on screen); `opener` gets the focus back on close.
    open(list, id, opener) {
      cur.list = list;
      cur.idx = Math.max(list.findIndex((p) => p.id === id), 0);
      cur.opener = opener ?? null;
      root.hidden = false;
      backdrop.hidden = false;
      onChange(prompt());
      load();
      root.focus({ preventScroll: true });
    },
  };
}
