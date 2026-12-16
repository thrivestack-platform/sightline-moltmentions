// Prompts: the questions asked on every check, laid out like the Prompts tab of the MoltMentions report template:
// a few overall figures, a topic filter and search, then one table (Prompt, Visibility, Position, Mentions, Branding,
// Intent) ten rows at a time. A row opens the prompt's detail above the list. Add (paid, quoted) and remove stay here.
import { confirmDialog, emptyState, errorText, get, h, modal, pageHead, payFlow, segmented, send, toast } from "../ui.js";
import { competitorChip } from "./kit-model.js";
import { logo } from "./logo.js";
import { glance } from "./glance.js";
import { createPromptDetail } from "./prompt-detail.js";
import { brandingOf, filterPrompts, logoStack, overallFigures, sortByVisibility } from "./prompts-table.js";
import { pageSlice } from "./sources-model.js";
import { tier } from "./tier.js";

const pct = (v) => (typeof v === "number" ? `${Math.round(v * 100)}%` : "Not measured");
const tidy = (s) => String(s ?? "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
// A soft orange wash behind a visibility figure, stronger as the figure grows.
const wash = (v) => (typeof v === "number" ? `background:color-mix(in srgb,var(--orange) ${Math.round(v * 18)}%,transparent)` : "");

export async function render({ state, brand, reload }) {
  const q = encodeURIComponent(brand);
  const [raw, kit] = await Promise.all([get(`/api/prompts?brand=${q}`), get(`/api/kit?brand=${q}`).catch(() => null)]);
  const brandName = state.brand?.name ?? brand;
  // A competitor counts as named in a question by its name or by the first part of its domain.
  const rivals = (kit?.competitors ?? []).flatMap((c) => { const { domain, names } = competitorChip(c); return [...names, domain.split(".")[0]]; }).filter(Boolean);
  const prompts = raw.map((p) => ({ ...p, branding: brandingOf(p.text, brandName, rivals) }));
  const topics = [...new Set(prompts.map((p) => p.topic))];

  const view = { topic: "", q: "", ascending: false, page: 0 };
  const addButton = h("button", { class: "btn primary", onclick: () => openAdd() }, "Add prompts");

  function openAdd() {
    const topic = h("input", { list: "topic-list", placeholder: "Topic, such as invoicing software", maxlength: "120" });
    const count = h("select", {}, [1, 3, 5, 10].map((n) => h("option", { value: n, selected: n === 3 }, `${n} prompts`)));
    const err = h("p", { class: "error", role: "alert", hidden: true });
    const m = modal(h("div", { class: "payflow" },
      h("p", { class: "hint" }, "We write the prompts and save them. You see the price first."),
      h("label", { class: "field" }, "Topic", topic), h("datalist", { id: "topic-list" }, topics.map((t) => h("option", { value: t }))),
      h("label", { class: "field" }, "How many", count), err,
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => m.close() }, "Cancel"),
        h("button", { class: "btn primary", onclick: () => {
          if (!topic.value.trim()) {
            err.textContent = "Enter a topic.";
            err.hidden = false;
            return;
          }
          m.close();
          payFlow({ title: "Add prompts", request: { kind: "add_prompts", brand, topics: [topic.value.trim()], count: Number(count.value) }, confirmLabel: "Write them", onDone: reload });
        } }, "Check the cost"))), { title: "Add prompts" });
  }

  // Answers are fetched once per prompt while this page is open, so Previous and Next feel instant on a second visit.
  const answerCache = new Map();
  const loadAnswers = (id) => {
    if (!answerCache.has(id)) {
      const request = get(`/api/prompts/${encodeURIComponent(id)}/answers?brand=${q}`);
      request.catch(() => answerCache.delete(id));
      answerCache.set(id, request);
    }
    return answerCache.get(id);
  };

  async function remove(p) {
    if (!(await confirmDialog({ title: "Remove this prompt?", text: `"${p.text}" will no longer be asked on checks.`, confirmLabel: "Remove", danger: true }))) return;
    try {
      await send("DELETE", `/api/prompts/${encodeURIComponent(p.id)}?brand=${q}`);
      toast("Prompt removed.");
      reload();
    } catch (e) {
      toast(errorText(e), "bad");
    }
  }

  const rows = new Map(); // prompt id -> its table row, so the open prompt can be marked
  let openId = null;
  const detail = createPromptDetail({
    brandName,
    brandDomain: brand,
    marketNoun: String(kit?.industry ?? "").trim().toLowerCase() || "matching",
    engines: state.engines,
    loadAnswers,
    onRemove: remove,
    onChange: (open) => {
      openId = open?.id ?? null;
      rows.forEach((tr, id) => tr.classList.toggle("sel", openId === id));
    },
  });

  // What the table lists, in order. Previous and Next in the detail walk this same list.
  const shown = () => sortByVisibility(filterPrompts(prompts, view), view.ascending);

  const mentionsCell = (p) => {
    const { shown: domains, more } = logoStack(p.mentionDomains);
    if (!domains.length) return h("span", { class: "nm0" }, "None named");
    return h("span", { class: "stk" }, ...domains.map((d) => logo(d, d) ?? h("span", { class: "cell" }, d)), more ? h("small", {}, `+${more}`) : null);
  };

  // A prompt row opens its detail above the list. The text is a real button, so the keyboard can open it too.
  function row(p, list) {
    const tr = h("tr", { class: "clk", onclick: (e) => detail.open(list, p.id, e.currentTarget.querySelector(".thb")) },
      h("td", { class: "pt" }, h("button", { class: "thb", type: "button", "aria-label": `Open answers for: ${p.text}` }, p.text)),
      h("td", { class: "r", style: wash(p.visibility) }, p.visibility == null ? h("span", { class: "nm0" }, "Not measured") : h("span", { class: "vis" }, h("b", {}, pct(p.visibility)))),
      h("td", { class: "r" }, p.position == null ? h("span", { class: "nm0" }, "Not named") : String(Math.round(p.position * 10) / 10)),
      h("td", {}, mentionsCell(p)),
      h("td", {}, p.branding),
      h("td", {}, h("span", { class: "intent" }, tidy(p.intent))));
    rows.set(p.id, tr);
    tr.classList.toggle("sel", openId === p.id);
    return tr;
  }

  const figures = h("div", { class: "kvs" });
  const topicTabs = h("div", {});
  const tableCard = h("div", { class: "card" });
  const search = h("input", { class: "field", type: "search", placeholder: "Search prompts", "aria-label": "Search prompts", oninput: () => { view.q = search.value; view.page = 0; drawTable(); } });

  function drawFigures() {
    const f = overallFigures(prompts);
    figures.replaceChildren(
      h("span", {}, h("i", {}, "Prompts"), h("b", {}, String(f.prompts))),
      h("span", {}, h("i", {}, "Visibility"), h("b", {}, pct(f.visibility)), f.visibility == null ? null : h("small", {}, tier(f.visibility).label)),
      h("span", {}, h("i", {}, "Position"), h("b", {}, f.position == null ? "Not named" : String(Math.round(f.position * 10) / 10))));
  }

  function drawTabs() {
    topicTabs.replaceChildren(segmented([{ value: "", label: `All topics (${prompts.length})` }, ...topics.map((t) => ({ value: t, label: `${t} (${prompts.filter((p) => p.topic === t).length})` }))], view.topic,
      (v) => { view.topic = v; view.page = 0; drawTabs(); drawTable(); }));
  }

  function drawTable() {
    const list = shown();
    const slice = pageSlice(list, view.page);
    rows.clear();
    const sortButton = h("button", { class: "thb", type: "button", "aria-label": "Sort by visibility", onclick: () => { view.ascending = !view.ascending; drawTable(); } }, `Visibility ${view.ascending ? "↑" : "↓"}`);
    tableCard.replaceChildren(
      h("div", { class: "scroll" }, h("table", { class: "stack prompt-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Prompt"), h("th", { class: "r" }, sortButton), h("th", { class: "r" }, "Position"), h("th", {}, "Mentions"), h("th", {}, "Branding"), h("th", {}, "Intent"))),
        h("tbody", {}, slice.rows.length ? slice.rows.map((p) => row(p, list)) : [h("tr", {}, h("td", { colspan: "6", class: "nm0" }, "No prompts match."))]))),
      h("div", { class: "pager" },
        h("span", { class: "tb" }, `Showing ${slice.start} to ${slice.end} of ${list.length}`),
        h("span", { class: "pgb" },
          h("button", { class: "pill", type: "button", disabled: !slice.hasPrev, onclick: () => { view.page -= 1; drawTable(); } }, "Previous"),
          h("button", { class: "pill", type: "button", disabled: !slice.hasNext, onclick: () => { view.page += 1; drawTable(); } }, "Next"))));
  }

  if (!prompts.length) {
    return h("div", { class: "page" }, pageHead("Prompts", "The questions your buyers ask AI engines.", addButton),
      emptyState("No prompts yet", "Prompts are the questions your buyers ask AI engines. Add some to start.", h("button", { class: "btn primary", onclick: openAdd }, "Add prompts")));
  }
  drawFigures();
  drawTabs();
  drawTable();
  return h("div", { class: "page" },
    pageHead("Prompts", "Click a prompt to see which engines named the brand and which brands they named instead.", addButton),
    detail.el, glance(prompts, { brandName }), figures, h("div", { class: "tools" }, topicTabs, search), tableCard);
}
