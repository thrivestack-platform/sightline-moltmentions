// Brand kit: the saved profile the prompts and checks are built from. Editing is free;
// rebuilding it from the website is paid and goes through the cost gate.
import { confirmDialog, errorText, get, h, pageHead, panel, payFlow, send, toast } from "../ui.js";

const TEXT = [["description", "What you do", true], ["value_offering", "Why buyers choose you", true], ["industry", "Industry"], ["occupation", "Who buys"], ["business_model", "Business model"], ["language", "Language"], ["hq_country_code", "Home market (country code)"]];
const LISTS = [["ai_topics", "Topics we ask about"], ["customer_segments", "Customer segments"], ["products_and_services", "Products and services"], ["target_markets", "Target markets"], ["brand_identity", "Brand voice"]];

export async function render({ brand, reload }) {
  const kit = await get(`/api/kit?brand=${encodeURIComponent(brand)}`);
  const inputs = {};
  const err = h("p", { class: "error", role: "alert", hidden: true });

  const fields = [
    ...TEXT.map(([key, label, long]) => {
      inputs[key] = long ? h("textarea", { value: kit[key] ?? "" }) : h("input", { value: kit[key] ?? "" });
      return h("label", { class: "field", style: long ? "grid-column:1/-1" : "" }, label, inputs[key]);
    }),
    ...LISTS.map(([key, label]) => {
      inputs[key] = h("input", { value: (kit[key] ?? []).join(", ") });
      return h("label", { class: "field", style: "grid-column:1/-1" }, label, h("span", { class: "hint" }, "Separate with commas"), inputs[key]);
    }),
  ];

  async function save() {
    err.hidden = true;
    const body = { brand };
    for (const [key] of TEXT) body[key] = inputs[key].value.trim();
    for (const [key] of LISTS) body[key] = inputs[key].value.split(",").map((s) => s.trim()).filter(Boolean);
    if (!body.ai_topics.length) {
      err.textContent = "Keep at least one topic.";
      err.hidden = false;
      return;
    }
    try {
      await send("PUT", "/api/kit", body);
      toast("Brand kit saved.");
    } catch (e) {
      err.textContent = errorText(e);
      err.hidden = false;
    }
  }

  async function rebuild() {
    const yes = await confirmDialog({ title: "Rebuild from your website?", text: "This replaces your edits with a fresh read of your site, and it costs money. You will see the price next.", confirmLabel: "Continue" });
    if (yes) payFlow({ title: "Rebuild your brand kit", request: { kind: "build_kit", brand }, confirmLabel: "Rebuild", onDone: reload });
  }

  return h("div", { class: "page" }, pageHead("Brand kit", "What Sightline knows about your company. Prompts and checks are built from this.", h("button", { class: "btn", onclick: rebuild }, "Rebuild from website")),
    panel(null, null, h("div", { class: "grid2" }, ...fields), err, h("div", { class: "actions" }, h("button", { class: "btn primary", onclick: save }, "Save changes"))));
}
