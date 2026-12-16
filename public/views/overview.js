// Overview, laid out like the report template's first page: the cover with the workflow stepper, the score card
// (gauge and four tiles), the engines and competitors side by side, then the topics you win and lose.
import { date, delta, emptyState, get, h, lineChart, pageHead, pct, segmented, stat, visibilityDot } from "../ui.js";
import { scoreGauge } from "./gauge.js";
import { logo } from "./logo.js";
import { bar, brandCell, brandNames, oneDecimal, percent, tint } from "./report-parts.js";
import { brandShares, topicTable, workflowSteps } from "./report-model.js";

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

function cover({ name, domain, run, steps, engines, topic }) {
  const done = steps.filter((s) => s.done).length;
  const items = steps.map((s, i) => h("li", { class: `st ${s.done ? "done" : "todo"}${s.done && !steps[i + 1]?.done ? " edge-todo" : ""}` },
    h("span", { class: "st-dot", "aria-hidden": "true" }, s.done ? "✓" : String(i + 1)),
    h("span", { class: "st-t" }, s.title), s.detail && s.done ? h("span", { class: "st-d" }, s.detail) : null,
    h("span", { class: "sr" }, s.done ? "Done" : "Not done")));
  const minutes = run?.completed_at && run?.created_at ? Math.max(1, Math.round((new Date(run.completed_at) - new Date(run.created_at)) / 60000)) : 0;
  return h("section", { class: "cover dot-grid" },
    h("p", { class: "eyebrow" }, `AI visibility audit · ${domain}${run ? ` · ${date(run.completed_at ?? run.created_at)}` : ""}`),
    h("h1", { class: "cov-h" }, "AI Visibility Metrics"),
    h("p", { class: "cov-p" }, `We tested how ${name} appears when people ask AI engines about ${topic}. Each prompt was run on ${NUMBER_WORDS[engines] ?? engines} engines, and every answer was read for whether it names ${name}, where it ranks ${name}, which rival brands it names and which pages it cites.${minutes ? ` The latest check took ${minutes} minutes.` : ""}`),
    h("div", { class: "stp-wrap" },
      h("div", { class: "stp-h" }, h("span", { class: "kick" }, "Workflow"), h("span", { class: "hint" }, `${done} of ${steps.length} steps done`)),
      h("ol", { class: "stp" }, ...items),
      h("div", { class: "stp-act" },
        h("a", { class: "st-tip act-tip", href: "#/runs" }, "↻ Run a new check"),
        h("a", { class: "st-cta act-cta", href: "#/recommendations" }, "See what to fix →"))));
}

function competitorCard(shares, label, totals) {
  const bars = h("div", { class: "bars" });
  const paint = (mode) => {
    bars.replaceChildren(...shares.map((b) => {
      const v = mode === "ans" ? b.answers / (totals.answers || 1) : b.prompts / (totals.prompts || 1);
      const sub = mode === "ans" ? `${b.answers} of ${totals.answers} prompt and engine pairs name ${label(b.domain)}` : `${b.prompts} of ${totals.prompts} prompts have at least one engine naming ${label(b.domain)}`;
      return bar({ own: b.own, name: brandCell(b.domain, label(b.domain)), value: v, text: percent(v * 100), sub });
    }));
  };
  const seg = h("div", { class: "ch" }, h("h3", {}, "Competitor visibility"));
  const set = (mode) => { seg.querySelector(".seg")?.remove(); seg.append(segmented([{ value: "ans", label: "Answers naming" }, { value: "pr", label: "Prompts naming" }], mode, set)); paint(mode); };
  set("ans");
  return h("section", { class: "card" }, seg, bars,
    h("p", { class: "hint" }, `Each prompt is counted once per engine (${totals.answers} pairs). An engine counts when it names the brand in most of its answers. Rivals have no position or share of voice figure.`));
}

export async function render({ brand, state }) {
  const q = `?brand=${encodeURIComponent(brand)}`;
  const [o, r] = await Promise.all([get(`/api/overview${q}`), get(`/api/report${q}`)]);
  const name = state.brand?.name ?? brand;
  const runButton = h("a", { class: "btn primary", href: "#/runs" }, "Run a new check");
  if (o.empty) {
    return h("div", { class: "page" }, pageHead("Overview"),
      emptyState("No prompts yet", "Add the prompts your buyers would ask, then run a check.", h("a", { class: "btn primary", href: "#/prompts" }, "Add prompts")));
  }
  if (!o.current) {
    return h("div", { class: "page" }, pageHead("Overview", null, runButton),
      emptyState("No answers yet", "Run a check to see where the AI engines mention you.", h("a", { class: "btn primary", href: "#/runs" }, "Run your first check")));
  }
  const { current: c, previous: p } = o;
  const label = brandNames(r.kit, brand, name);
  const shares = brandShares(r.prompts, brand);
  const pairs = r.prompts.reduce((s, x) => s + x.e.filter((cell) => cell.r > 0).length, 0);
  const mentions = r.engines.reduce((s, e) => s + e.mentions, 0);
  const mine = r.engines.reduce((s, e) => s + e.myMentions, 0);
  const answers = r.engines.reduce((s, e) => s + e.responses, 0);
  const personas = new Set(r.prompts.map((x) => x.persona).filter(Boolean)).size;
  const topics = new Set(r.prompts.map((x) => x.topic)).size;
  const steps = workflowSteps({ ...r.status, ...r.steps }, { competitors: (r.kit.competitors ?? []).length, personas, prompts: r.prompts.length, topics, engines: r.engines.length, answers });
  const engines = [...r.engines].sort((a, b) => (b.visibility ?? 0) - (a.visibility ?? 0));
  const idle = (state.engines ?? []).filter((e) => e.label && !r.engines.some((x) => x.id === e.id));
  const named = Math.round(c.visibility * c.responses);

  return h("div", { class: "page" },
    cover({ name, domain: brand, run: o.run, steps, engines: r.engines.length, topic: r.kit.industry ?? "its market" }),
    h("section", { class: "score" },
      h("div", {}, h("h2", {}, logo(brand, ""), `${name}’s AI visibility`),
        h("p", { class: "sub" }, `${name} appears in `, h("b", {}, pct(c.visibility)), ` of ${c.responses} AI answers, from the ${r.prompts.length} prompts you track.`)),
      h("div", { class: "sc-body" }, scoreGauge(c.visibility),
        h("div", { class: "mgrid" },
          stat("Average position", c.avg_rank === null ? "not measured" : c.avg_rank.toFixed(1), h("span", { class: "mtd" }, "Lower is better. 1 means named first.")),
          stat("Share of voice", pct(o.shareOfVoice), h("span", { class: "mtd" }, `${mine} of ${mentions} brand mentions are yours.`)),
          stat("Citations", String(c.citations), delta(c.citations, p?.citations, { scale: 1 })),
          stat("Responses", String(c.responses), h("span", { class: "mtd" }, `${r.prompts.length} prompts on ${r.engines.length} engines. ${named} name you.`)))),
      h("p", { class: "note" }, `Mentioned means an engine named ${name} in its answer. Cited means an answer listed a ${brand} page as a source. The two are counted apart: ${name} is mentioned in ${named} answers and cited in ${c.citations}.`)),
    h("div", { class: "grid2" },
      h("section", { class: "card" },
        h("div", { class: "ch" }, h("h3", {}, "Share of AI engines"), h("span", { class: "hint" }, "Visibility by engine")),
        h("div", { class: "bars" }, engines.map((e, i) => bar({ own: i === 0, name: e.label, value: e.visibility, text: percent((e.visibility ?? 0) * 100),
          sub: `Position ${oneDecimal(e.position)} · ${e.citations} citations · ${e.responses} responses · ${e.myMentions} mentions of you` }))),
        h("div", { class: "trendbox" }, h("div", { class: "ch" }, h("b", { class: "ink" }, "Trend over time"), h("span", { class: "hint" }, "Last 8 weeks")),
          lineChart(o.series.map((s) => ({ label: s.label, value: s.visibility })))),
        idle.length ? h("div", { class: "more" }, idle.map((e) => h("div", {}, h("span", { class: "cell" }, e.label, h("span", { class: "hint" }, "\u00a0not run yet")), h("a", { class: "hint", href: "#/runs" }, "Add in Runs")))) : null,
        h("p", { class: "insight" }, engines.length > 1
          ? `${engines[0].label} names you most often (${percent(engines[0].visibility * 100)}). ${engines.at(-1).label} names you least (${percent(engines.at(-1).visibility * 100)}).`
          : "Run the check on more engines to see which one names you most often.")),
      competitorCard(shares, label, { answers: pairs, prompts: r.prompts.length })),
    h("section", { class: "card" },
      h("div", { class: "ch" }, h("h3", {}, "Topics you win and lose"), h("span", { class: "hint" }, "Pooled from the raw answers, not averaged")),
      h("div", { class: "scroll" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Topic"), ...["Visibility", "Avg rank", "Citations", "Responses"].map((t) => h("th", { class: "r" }, t)))),
        h("tbody", {}, topicTable(r.prompts).map((t) => h("tr", {},
          h("td", { class: "ink" }, t.topic),
          h("td", { class: "r", style: tint(t.visibility ?? 0, 18) }, visibilityDot(t.visibility)),
          h("td", { class: "r" }, oneDecimal(t.position)), h("td", { class: "r" }, String(t.citations)), h("td", { class: "r" }, String(t.responses)))))))));
}
