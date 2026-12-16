// Competitors, laid out like the report template: every brand named, ranked by how many answers name it,
// then where the brand is absent. Tracking a competitor (saved in the brand kit) sits underneath.
import { bare, emptyState, errorText, get, h, pageHead, panel, send, tag, toast } from "../ui.js";
import { competitorChip } from "./kit-model.js";
import { brandingOf } from "./prompts-table.js";
import { brandCell, brandNames, oneDecimal, percent, tint, titleBlock } from "./report-parts.js";
import { brandShares } from "./report-model.js";

const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const ABSENT_SHOWN = 15;

export async function render({ brand, reload, state }) {
  const r = await get(`/api/report?brand=${encodeURIComponent(brand)}`);
  const name = state.brand?.name ?? brand;
  const tracked = r.kit.competitors ?? [];
  const save = async (list) => {
    try {
      await send("PUT", "/api/kit", { brand, competitors: list });
      toast("Competitors saved.");
      reload();
    } catch (e) {
      toast(errorText(e), "bad");
    }
  };
  const measured = r.prompts.filter((p) => p.responses > 0);
  if (!measured.length) {
    return h("div", { class: "page" }, pageHead("Competitors"), trackedCard(tracked, save),
      emptyState("No answers yet", "Run a check to see who the engines name.", h("a", { class: "btn primary", href: "#/runs" }, "Run a check")));
  }
  const label = brandNames(r.kit, brand, name);
  const shares = brandShares(measured, brand).slice(0, 12);
  const pairs = measured.reduce((s, x) => s + x.e.filter((cell) => cell.r > 0).length, 0);
  const ranked = r.engines.filter((e) => typeof e.position === "number");
  const weight = ranked.reduce((s, e) => s + e.responses, 0);
  const position = weight ? ranked.reduce((s, e) => s + e.position * e.responses, 0) / weight : null;
  const mentions = r.engines.reduce((s, e) => s + e.mentions, 0);
  const mine = r.engines.reduce((s, e) => s + e.myMentions, 0);
  const trackedDomains = new Set(tracked.map((t) => competitorChip(t).domain));
  const top = shares[0]?.answers || 1;

  const table = h("div", { class: "scroll" }, h("table", { class: "stack" },
    h("thead", {}, h("tr", {}, h("th", {}, "Brand"), ...["Visibility", "Pairs naming", "Prompts naming", "Avg position", "Share of voice"].map((t) => h("th", { class: "r" }, t)))),
    h("tbody", {}, shares.map((b, i) => {
      const v = b.answers / (pairs || 1);
      return h("tr", { class: b.own ? "you" : "" },
        h("td", { class: "pt" }, h("span", { class: "cell" }, h("span", { class: "rk" }, String(i + 1)), brandCell(b.domain, label(b.domain)), b.own ? tag("You", "own") : null)),
        h("td", { class: "r", style: tint(v, 24) }, h("b", {}, percent(v * 100))),
        h("td", { class: "r" }, h("div", { class: "cbar" }, h("i", { style: `width:${Math.round((b.answers / top) * 100)}%` })), String(b.answers)),
        h("td", { class: "r" }, `${b.prompts} of ${measured.length}`),
        h("td", { class: "r" }, b.own ? oneDecimal(position) : h("span", { class: "nm0" }, "Not measured")),
        h("td", { class: "r" }, b.own ? percent(mentions ? (mine / mentions) * 100 : null) : h("span", { class: "nm0" }, "Not measured")));
    }))));

  const rivalNames = [...trackedDomains].flatMap((d) => [d.split(".")[0], ...competitorChip(tracked.find((t) => competitorChip(t).domain === d)).names]);
  const absent = measured.filter((p) => p.e.every((c) => c.v === 0));
  const naming = absent.filter((p) => brandingOf(p.text, name, rivalNames) === "Names a rival");

  return h("div", { class: "page" },
    titleBlock("Competitors", `Every brand tracked, ranked by how many of the ${pairs} prompt and engine pairs name it. Position and share of voice come from the check for ${name} only.`),
    table,
    h("p", { class: "note" }, `Pairs naming counts each prompt once per engine, so a brand can be named up to ${pairs} times. An engine counts when it names the brand in most of its answers. A rival’s position and share of voice would need its own measured check.`),
    h("section", { class: "card" }, h("h3", {}, "Where the brand is absent"),
      h("p", { class: "sub" }, `No engine named ${name} on ${absent.length} of ${measured.length} prompts. ${naming.length ? `${naming.length} of them name a rival in the question.` : "None of them names a rival in the question."} The Prompts page holds all of them.`),
      h("div", {}, naming.slice(0, ABSENT_SHOWN).map((p) => h("div", { class: "pl" }, h("span", { class: "plt" }, p.text), tag(p.topic))),
        naming.length > ABSENT_SHOWN ? h("p", { class: "note" }, `and ${naming.length - ABSENT_SHOWN} more on the Prompts page.`) : null)),
    trackedCard(tracked, save, shares.filter((s) => !s.own && !trackedDomains.has(s.domain))));
}

function trackedCard(tracked, save, untracked = []) {
  const input = h("input", { placeholder: "Add a competitor, such as wave.com", "aria-label": "Competitor website" });
  const add = () => {
    const v = input.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
    if (!DOMAIN.test(v)) return toast("Enter a website such as wave.com.", "bad");
    if (tracked.some((t) => bare(t).toLowerCase() === v)) return toast("Already tracked.", "bad");
    return save([...tracked, v]);
  };
  return panel("Tracked competitors", "These are saved in your brand kit.",
    h("div", { class: "chips" }, tracked.length
      ? tracked.map((d) => h("span", { class: "chip" }, bare(d), h("button", { "aria-label": `Stop tracking ${bare(d)}`, onclick: () => save(tracked.filter((x) => x !== d)) }, "×")))
      : [h("span", { class: "hint" }, "None yet.")]),
    h("div", { class: "row" }, input, h("button", { class: "btn", onclick: add }, "Add")),
    untracked.length ? h("div", { class: "chips" }, h("span", { class: "hint" }, "Named by the engines, not tracked: "),
      untracked.slice(0, 6).map((u) => h("button", { class: "chip", type: "button", onclick: () => save([...tracked, u.domain]) }, `+ ${u.domain}`))) : null);
}
