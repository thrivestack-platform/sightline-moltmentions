// Prompts: the questions asked on every check. Add (paid, quoted), read answers, remove.
import { confirmDialog, emptyState, errorText, get, h, modal, pageHead, panel, payFlow, pct, send, tag, toast } from "../ui.js";

export async function render({ brand, reload }) {
  const prompts = await get(`/api/prompts?brand=${encodeURIComponent(brand)}`);
  const q = encodeURIComponent(brand);
  const topics = [...new Set(prompts.map((p) => p.topic))];

  const addButton = h("button", { class: "btn primary", onclick: () => openAdd() }, "Add prompts");
  const search = h("input", { type: "search", placeholder: "Filter prompts", "aria-label": "Filter prompts", oninput: () => draw() });
  const body = h("div", {});

  function openAdd() {
    const topic = h("input", { list: "topic-list", placeholder: "Topic, such as invoicing software", maxlength: "120" });
    const count = h("select", {}, [1, 3, 5, 10].map((n) => h("option", { value: n, selected: n === 3 }, `${n} prompts`)));
    const err = h("p", { class: "error", role: "alert", hidden: true });
    const m = modal(h("div", { class: "payflow" },
      h("p", { class: "muted" }, "We write the prompts and save them. You see the price first."),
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

  async function openAnswers(p) {
    const box = h("div", {}, h("p", { class: "muted" }, "Loading answers…"));
    modal(box, { title: p.text });
    try {
      const answers = await get(`/api/prompts/${encodeURIComponent(p.id)}/answers?brand=${q}`);
      box.replaceChildren(...(answers.length ? answers.map((a) =>
        h("details", { class: "answer" },
          h("summary", {}, h("strong", {}, a.engine), a.mentioned ? tag("mentioned", "yes") : tag("not mentioned", "no"), h("span", { class: "muted" }, new Date(a.at).toLocaleDateString())),
          h("p", {}, a.text),
          a.citations.length ? h("ul", { class: "cites" }, a.citations.map((c) => h("li", {}, `${c.domain}: ${c.title}`))) : h("p", { class: "muted" }, "No sources cited.")))
        : [h("p", { class: "muted" }, "No answers yet. Run a check first.")]));
    } catch (e) {
      box.replaceChildren(h("p", { class: "error", role: "alert" }, errorText(e)));
    }
  }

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

  function draw() {
    const needle = search.value.trim().toLowerCase();
    const shown = prompts.filter((p) => !needle || p.text.toLowerCase().includes(needle) || p.topic.toLowerCase().includes(needle));
    if (!prompts.length) {
      body.replaceChildren(emptyState("No prompts yet", "Prompts are the questions your buyers ask AI engines. Add some to start.", h("button", { class: "btn primary", onclick: openAdd }, "Add prompts")));
      return;
    }
    body.replaceChildren(...[...new Set(shown.map((p) => p.topic))].map((t) =>
      panel(`${t} (${shown.filter((p) => p.topic === t).length})`, null,
        h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Prompt"), h("th", {}, "Intent"), h("th", {}, "Named by engines"), h("th", {}, ""))),
          h("tbody", {}, shown.filter((p) => p.topic === t).map((p) =>
            h("tr", {}, h("td", {}, p.text), h("td", {}, p.intent ?? ""),
              h("td", {}, p.visibility === null ? h("span", { class: "muted" }, "not measured") : tag(pct(p.visibility), p.visibility >= 0.5 ? "yes" : p.visibility >= 0.25 ? "medium" : "no")),
              h("td", { class: "num" }, h("button", { class: "btn small", onclick: () => openAnswers(p) }, "Answers"), " ",
                h("button", { class: "btn small", "aria-label": `Remove ${p.text}`, onclick: () => remove(p) }, "Remove")))))))));
  }
  draw();
  return h("div", { class: "page" }, pageHead("Prompts", `${prompts.length} prompts asked on every check.`, search, addButton), body);
}
