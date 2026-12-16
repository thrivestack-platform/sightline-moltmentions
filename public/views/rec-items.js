// The pieces of the Recommendations pages, built to match the MoltMentions recommendations report:
// an expandable row (priority tag, title, owner chip, status), labelled blocks inside it, and a
// copy-ready prompt to hand to an AI agent.
import { h, toast } from "../ui.js";
import { logo } from "./logo.js";
import { draftMessage, fixPrompt, ideaPrompt, priorityTag, statusTag } from "./rec-model.js";
import { safeHttpUrl } from "./safe-url.js";

const has = (x) => x !== "" && x != null && !(Array.isArray(x) && !x.length);

export const block = (title, ...content) => {
  const body = content.filter(Boolean);
  return body.length ? h("section", { class: "rec-blk" }, h("h4", {}, title), ...body) : null;
};

// Copies with the clipboard API; where a browser blocks it, selects the text and uses the older
// copy command. If both fail the text stays selected so the person can press Ctrl or Cmd+C.
const copy = async (text, button, pre) => {
  const done = () => {
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy"; }, 1800);
  };
  try {
    await navigator.clipboard.writeText(text);
    return done();
  } catch {
    const range = document.createRange();
    range.selectNodeContents(pre);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    if (document.execCommand("copy")) return done();
    return toast("Copy is blocked in this browser. The text is selected: press Ctrl or Cmd+C.", "bad");
  }
};

// A code or prompt box with a Copy button.
export const codeBox = (text) => {
  const button = h("button", { class: "btn small", type: "button" }, "Copy");
  const pre = h("pre", {}, text);
  button.addEventListener("click", () => copy(text, button, pre));
  return h("div", { class: "rec-code" }, pre, button);
};

// Two links that open the prompt in a chat. A link cut short loses only the end of the prompt, and
// the full text is on the Copy button. These are plain links, so nothing opens until it is clicked.
const MAX_LINK_PROMPT = 1500;
const short = (text) => {
  if (text.length <= MAX_LINK_PROMPT) return text;
  const cut = text.slice(0, MAX_LINK_PROMPT);
  const at = cut.lastIndexOf("\n");
  return `${at > 800 ? cut.slice(0, at) : cut}\n\n(Cut short here. The full prompt is on my clipboard and I will paste it.)`;
};
export const aiLinks = (prompt, verb) => h("div", { class: "ai-links" },
  h("a", { class: "btn small", href: `https://claude.ai/new?q=${encodeURIComponent(short(prompt))}`, target: "_blank", rel: "noopener noreferrer" }, `${verb} with Claude`),
  h("a", { class: "btn small", href: `https://chatgpt.com/?q=${encodeURIComponent(short(prompt))}`, target: "_blank", rel: "noopener noreferrer" }, `${verb} with ChatGPT`));

// A short list of sites, each with its logo (which simply disappears when there is none).
const siteList = (sites) => h("ul", { class: "cl" }, ...sites.map((s) => h("li", {},
  logo(s.domain), h("span", {}, s.domain),
  s.tag ? h("span", { class: "tg" }, s.tag) : null,
  s.retrievals ? h("span", { class: "n" }, `${s.retrievals} citations`) : null)));

const rolechip = (text) => (has(text) ? h("span", { class: "rolechip" }, text) : null);

function row({ priority, title, status, chip, body }) {
  const p = priorityTag(priority);
  return h("li", { class: "rec-item" },
    h("details", {},
      h("summary", {},
        h("span", { class: `rec-tag ${p.cls}` }, p.text), h("span", { class: "ttl" }, title), chip, status),
      h("div", { class: "rec-body" }, ...body)));
}

export function checkItem(check, domain) {
  const st = statusTag(check.s);
  const prompt = fixPrompt(check, domain);
  const pageUrl = safeHttpUrl(check.pu);
  const on = pageUrl
    ? h("a", { href: pageUrl, target: "_blank", rel: "noopener noreferrer" }, check.pl ? `${check.pl} · ${pageUrl}` : pageUrl)
    : h("span", {}, check.pl ?? check.pu ?? `Whole site · ${domain}`);
  return row({
    priority: check.p,
    title: check.t.replaceAll("_", " "),
    status: h("span", { class: `rec-st ${st.cls}` }, st.text),
    chip: rolechip(check.own),
    body: [
      h("div", { class: "fixrow" }, h("div", { class: "fix-on" }, h("h4", {}, "Fix on"), on), aiLinks(prompt, "Fix")),
      block("What this checks", has(check.what) ? h("p", {}, check.what) : null),
      block("Why fix it", has(check.why) ? h("p", {}, check.why) : null),
      block("How to fix",
        safeHttpUrl(check.url) ? h("p", {}, h("a", { href: safeHttpUrl(check.url), target: "_blank", rel: "noopener noreferrer" }, "Open the guide")) : null,
        has(check.code) ? h("div", {}, h("h5", {}, "Suggested code"), codeBox(check.code)) : null),
      block("Hand it to your agent", h("p", { class: "hint" }, "Paste this into your AI tool."), codeBox(prompt)),
    ],
  });
}

const statTile = (label, value) => h("div", {}, h("span", {}, label), h("b", {}, value));

export function ideaItem(idea, kind, domain, ctx = {}) {
  const prompt = ideaPrompt(idea, kind, domain);
  const winning = idea.winning ?? [];
  const cited = has(idea.total) ? `${idea.ours ?? 0} of ${idea.total}` : "None yet";
  const steps = kind === "earned"
    ? [idea.sourceUrl ? "Open the page AI cites and find the right thread or piece." : "Find where this topic is discussed.", "Fill the [brackets] in the draft so it fits.", "Send or post it. The next check shows whether it worked."]
    : ["Write it, answer first.", `Publish it on ${domain}.`, "The next check shows whether AI cites the page."];
  const source = kind === "earned" && safeHttpUrl(idea.sourceUrl)
    ? block("Where AI cites today", h("p", {}, h("a", { href: idea.sourceUrl, target: "_blank", rel: "noopener noreferrer" }, idea.sourceUrl), idea.sourceType ? h("span", { class: "hint" }, ` · ${idea.sourceType}`) : null))
    : null;
  const sites = ctx.sites ?? [];
  const evidence = has(idea.total)
    ? `${ctx.brandName ?? domain} is cited ${idea.ours ?? 0} of ${idea.total} times ${kind === "owned" ? "for this question" : "on this topic"}.`
    : "No citation evidence yet. Proposed from your category.";
  return row({
    priority: idea.priority,
    title: idea.title,
    status: null,
    chip: rolechip(idea.role),
    body: [
      h("div", { class: "rec-kv" }, statTile("Your AI citations", cited), winning.length ? statTile("Cited instead", `${winning.length} rival${winning.length === 1 ? "" : "s"}`) : null),
      block("Why this matters", has(idea.rationale) ? h("p", {}, idea.rationale) : null, has(idea.priorityReason) ? h("p", { class: "hint" }, idea.priorityReason) : null, h("p", { class: "evl" }, evidence)),
      source,
      block("Who AI cites instead", winning.length ? siteList(winning.slice(0, 5).map((d) => ({ domain: d }))) : null),
      block("Most-cited sites in this run", sites.length ? siteList(sites) : null),
      block("Recommendation", h("ol", { class: "rec-steps" }, ...steps.map((s) => h("li", {}, s)))),
      h("section", { class: "rec-blk" }, h("div", { class: "handrow" }, h("h4", {}, "Hand it to your agent"), aiLinks(prompt, "Create")),
        h("p", { class: "hint" }, "Paste this into your AI tool."), codeBox(prompt)),
      kind === "earned"
        ? block("Message template", h("p", { class: "hint" }, "A fixed template, not written by AI for you. Fill the [brackets] before you send it."), codeBox(draftMessage(idea, ctx.brandName ?? domain)))
        : null,
      has(idea.topic) || has(idea.contentType)
        ? h("dl", { class: "rec-dl" }, has(idea.topic) ? h("div", {}, h("dt", {}, "Topic"), h("dd", {}, idea.topic)) : null, has(idea.contentType) ? h("div", {}, h("dt", {}, "Content type"), h("dd", {}, idea.contentType)) : null)
        : null,
    ],
  });
}

// A dashed "Next step" panel with the paid action as a button, shown when a part has not been run.
export const nextStep = (text, button) => h("div", { class: "rec-next" }, h("p", { class: "rec-next-h" }, "Next step ➜"), h("p", {}, text), button);
