// "The panel at a glance": the template's collapsed block above the prompts table.
// Four columns count the prompts by intent, topic, buyer and branding. Importer: prompts.js.
import { h } from "../ui.js";
import { glanceTallies } from "./report-model.js";

const column = (title, entries, total) => {
  const max = Math.max(1, ...entries.map(([, n]) => n));
  return h("div", { class: "gl-col" }, h("div", { class: "kick" }, title),
    entries.map(([label, n]) => h("div", { class: "gl-item" },
      h("div", { class: "gl-r" }, h("span", {}, label.replace(/^./, (c) => c.toUpperCase())), h("b", {}, `${n} · ${Math.round((n / total) * 100)}%`)),
      h("div", { class: "trk" }, h("i", { style: `width:${(n / max) * 100}%` })))));
};

export function glance(prompts, { engines = 0, brandName = "the brand" } = {}) {
  const total = prompts.length;
  if (!total) return null;
  const t = glanceTallies(prompts);
  const answers = total * engines;
  const share = (key) => Math.round((((t.intent.find(([k]) => k.toLowerCase() === key)?.[1]) ?? 0) / total) * 100);
  const naming = t.branding.find(([k]) => k === `Names ${brandName}`)?.[1] ?? 0;
  return h("details", { class: "glance" },
    h("summary", {}, h("span", { class: "gl-sum" }, h("span", { class: "kick" }, "The panel at a glance"), h("b", {}, `${total} prompts`)),
      h("span", { class: "gl-meta" }, engines ? `${engines} engines · ${answers} answers` : ""), h("span", { class: "gl-chev", "aria-hidden": "true" })),
    h("div", { class: "gl-body" },
      h("div", { class: "gl-grid" }, column("By intent", t.intent, total), column("By topic", t.topic, total), column("By buyer", t.persona, total), column("By branding", t.branding, total)),
      h("p", { class: "cov-p" }, h("b", {}, "How the panel was built. "), `${total} prompts across ${t.topic.length} topics and ${t.persona.length} buyer personas, each tagged by intent. ${naming ? `${naming} prompts name ${brandName}.` : `No prompt names ${brandName}, so AI has to bring the brand up on its own.`}`),
      h("p", { class: "cov-p" }, h("b", {}, "Why this mix? "), `Commercial prompts make up ${share("commercial")}% and informational prompts ${share("informational")}%. Commercial prompts decide the shortlist, so they weigh most when the score is read.`)));
}
