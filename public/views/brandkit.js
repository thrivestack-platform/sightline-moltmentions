// Brand kit: the saved profile the prompts and checks are built from. It reads like the Brand kit tab of the
// MoltMentions report template (a stack of cards); Edit swaps the cards for a form. Editing is free;
// rebuilding from the website is paid and goes through the cost gate.
import { confirmDialog, errorText, get, h, pageHead, payFlow, send, tag, toast } from "../ui.js";
import { kitView } from "./kit-model.js";
import { signalMap } from "./kit-signals.js";

const TEXT = [["description", "What you do", true], ["value_offering", "Why buyers choose you", true], ["industry", "Industry"], ["occupation", "Who buys"], ["business_model", "Business model"], ["language", "Language"], ["hq_country_code", "Home market (country code)"]];
const LISTS = [["ai_topics", "Topics we ask about"], ["customer_segments", "Customer segments"], ["products_and_services", "Products and services"], ["target_markets", "Target markets"], ["brand_identity", "Brand voice"]];

const logo = (domain) => {
  const img = h("img", { class: "logo", src: `/api/logo?domain=${encodeURIComponent(domain)}`, alt: "", width: "18", height: "18", loading: "lazy", decoding: "async" });
  img.addEventListener("error", () => img.remove());
  return img;
};

export async function render({ state, brand, reload }) {
  const q = encodeURIComponent(brand);
  // The prompts only feed the "built from" diagram, so the page still draws without them.
  const [kit, promptList] = await Promise.all([get(`/api/kit?brand=${q}`), get(`/api/prompts?brand=${q}`).catch(() => null)]);
  const view = kitView(kit);
  const name = state.brand?.name ?? brand;
  const body = h("div", { class: "stackcol" });
  let editing = false;

  // ---- The read view, in the template's order ----
  const group = (title, ...content) => h("section", { class: "kit" }, h("h3", {}, title), ...content);
  const chips = (items, cls = "chip sans") => h("div", { class: "chips" }, items.map((t) => h("span", { class: cls }, t)));
  const list = (key) => view.lists.find((l) => l.key === key);

  function readCards() {
    const markets = list("target_markets");
    const language = view.facts.find(([label]) => label === "Language")?.[1];
    const cards = [
      group(h("span", {}, logo(brand), name), view.about ? h("p", { class: "about" }, view.about) : null,
        view.why ? [h("span", { class: "kick" }, "Why buyers choose you"), h("p", { class: "reading" }, view.why)] : null,
        view.facts.length ? h("div", { class: "lgrid" }, view.facts.map(([label, value]) => h("div", {}, h("span", {}, label), h("b", {}, value)))) : null),
    ];
    cards.push(signalMap({ view, kit, brand, name, prompts: Array.isArray(promptList) ? promptList : (promptList?.prompts ?? []) }));
    if (markets || language) {
      cards.push(group("Market and language", h("div", { class: "chips" }, ...(markets?.items ?? []).map((m) => h("span", { class: "chip on" }, m)), language ? tag(language, "own") : null)));
    }
    for (const key of ["customer_segments", "products_and_services"]) if (list(key)) cards.push(group(list(key).title, chips(list(key).items)));
    if (view.competitors.length) {
      cards.push(group("Competitors", h("div", { class: "chips" }, view.competitors.map((c) =>
        h("span", { class: "chip sans" }, c.names[0] ?? c.domain, " ", h("span", { class: "hint" }, c.names.length ? c.domain : ""))))));
    }
    if (view.personas.length) {
      cards.push(group("Personas", h("div", { class: "grid2" }, view.personas.map((p) => h("div", { class: "card" }, h("h3", {}, p.name), p.note ? h("p", {}, p.note) : null)))));
    }
    for (const key of ["ai_topics", "brand_identity"]) if (list(key)) cards.push(group(list(key).title, chips(list(key).items, key === "ai_topics" ? "chip" : "chip sans")));
    return cards;
  }

  // ---- The form (Edit) ----
  const inputs = {};
  const err = h("p", { class: "error", role: "alert", hidden: true });

  // Short fields sit three to a row on a six-column grid. A leftover one or two stretch to fill the
  // row, so the grid never has a hole in it.
  const shortKeys = TEXT.filter(([, , long]) => !long).map(([key]) => key);
  const leftover = shortKeys.length % 3;
  const spanOf = (key) => {
    const i = shortKeys.indexOf(key);
    const lastRow = i >= shortKeys.length - leftover;
    return lastRow && leftover ? (leftover === 1 ? "full" : "half") : "third";
  };

  async function save() {
    err.hidden = true;
    const payload = { brand };
    for (const [key] of TEXT) payload[key] = inputs[key].value.trim();
    for (const [key] of LISTS) payload[key] = inputs[key].value.split(",").map((s) => s.trim()).filter(Boolean);
    if (!payload.ai_topics.length) {
      err.textContent = "Keep at least one topic.";
      err.hidden = false;
      return;
    }
    try {
      await send("PUT", "/api/kit", payload);
      toast("Brand kit saved.");
      reload();
    } catch (e) {
      err.textContent = errorText(e);
      err.hidden = false;
    }
  }

  function formCard() {
    const fields = [
      ...TEXT.map(([key, label, long]) => {
        inputs[key] = long ? h("textarea", { value: kit[key] ?? "" }) : h("input", { value: kit[key] ?? "" });
        return h("label", { class: `field ${long ? "full" : spanOf(key)}` }, label, inputs[key]);
      }),
      ...LISTS.map(([key, label]) => {
        inputs[key] = h("input", { value: (kit[key] ?? []).join(", ") });
        return h("label", { class: "field full" }, label, h("span", { class: "hint" }, "Separate with commas"), inputs[key]);
      }),
    ];
    return group("Edit your brand kit", h("div", { class: "kit-grid" }, ...fields), err,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: toggle }, "Cancel"), h("button", { class: "btn primary", type: "button", onclick: save }, "Save changes")));
  }

  const editButton = h("button", { class: "btn", type: "button", onclick: () => toggle() }, "Edit details");
  function toggle() {
    editing = !editing;
    draw();
  }
  function draw() {
    editButton.textContent = editing ? "Cancel" : "Edit details";
    body.replaceChildren(...(editing ? [formCard()] : readCards()));
  }

  async function rebuild() {
    const yes = await confirmDialog({ title: "Rebuild from your website?", text: "This replaces your edits with a fresh read of your site, and it costs money. You will see the price next.", confirmLabel: "Continue" });
    if (yes) payFlow({ title: "Rebuild your brand kit", request: { kind: "build_kit", brand }, confirmLabel: "Rebuild", onDone: reload });
  }

  draw();
  return h("div", { class: "page" },
    pageHead("Brand kit", "Everything the prompts were written from. Edit it here, or rebuild it from your website (priced first).", editButton, h("button", { class: "btn", type: "button", onclick: rebuild }, "Rebuild from website")),
    body);
}
