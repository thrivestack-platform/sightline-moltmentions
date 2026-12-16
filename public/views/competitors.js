// Competitors: who the engines name, next to or instead of you, and who you track.
import { barRow, emptyState, errorText, get, h, pageHead, panel, send, tag, toast } from "../ui.js";

const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export async function render({ brand, reload }) {
  const data = await get(`/api/competitors?brand=${encodeURIComponent(brand)}`);
  const save = async (list) => {
    try {
      await send("PUT", "/api/kit", { brand, competitors: list });
      toast("Competitors saved.");
      reload();
    } catch (e) {
      toast(errorText(e), "bad");
    }
  };
  const input = h("input", { placeholder: "Add a competitor, such as wave.com", "aria-label": "Competitor website" });
  const add = () => {
    const v = input.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
    if (!DOMAIN.test(v)) return toast("Enter a website such as wave.com.", "bad");
    if (data.tracked.includes(v)) return toast("Already tracked.", "bad");
    return save([...data.tracked, v]);
  };

  return h("div", { class: "page" }, pageHead("Competitors", "Who the AI engines name alongside or instead of you."),
    panel("Tracked competitors", "These are saved in your brand kit.",
      h("div", { class: "pill-list" }, data.tracked.length
        ? data.tracked.map((d) => h("span", { class: "pill" }, d, h("button", { "aria-label": `Stop tracking ${d}`, onclick: () => save(data.tracked.filter((x) => x !== d)) }, "×")))
        : [h("span", { class: "muted" }, "None yet.")]),
      h("div", { class: "row", style: "margin-top:12px" }, input, h("button", { class: "btn", onclick: add }, "Add"))),
    panel("Named in answers", `Share of your ${data.totalPrompts} prompts where each brand appears in an answer.`,
      data.totalPrompts
        ? h("div", {}, data.appearing.slice(0, 12).map((a) => h("div", {}, barRow(a.you ? `${a.domain} (you)` : a.domain, a.prompts / data.totalPrompts, `${Math.round((a.prompts / data.totalPrompts) * 100)}%`),
            !a.you && !a.tracked ? h("div", { style: "margin:0 0 6px 160px" }, tag("not tracked", "medium"), " ", h("button", { class: "btn small", onclick: () => save([...data.tracked, a.domain]) }, "Track")) : null)))
        : emptyState("No answers yet", "Run a check to see who the engines name.", h("a", { class: "btn primary", href: "#/runs" }, "Run a check"))));
}
