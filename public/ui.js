// Small building blocks shared by every page. No framework. Text from the API is always written
// with textContent (never innerHTML), so nothing in an answer or a prompt can run as code.

const SVG_NS = "http://www.w3.org/2000/svg";

// Native append() would print the word "null" for an empty slot. Views write `cond ? node : null`
// freely, so make append and replaceChildren skip empty values everywhere.
for (const method of ["append", "replaceChildren"]) {
  const native = Element.prototype[method];
  Element.prototype[method] = function patched(...items) {
    return native.apply(this, items.flat(Infinity).filter((i) => i !== null && i !== undefined && i !== false));
  };
}

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  applyProps(node, props);
  append(node, children);
  return node;
}

export function s(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, String(v));
  append(node, children);
  return node;
}

function applyProps(node, props) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "style") {
      // The page's CSP forbids style="" attributes, but setting properties from script is allowed.
      for (const rule of String(value).split(";")) {
        const at = rule.indexOf(":");
        if (at > 0) node.style.setProperty(rule.slice(0, at).trim(), rule.slice(at + 1).trim());
      }
    }
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "value" || key === "checked" || key === "disabled" || key === "selected") node[key] = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
}

function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

// A saved competitor looks like "make.com[Make, Integromat]"; people see just the domain. Same rule as lib/kit.js.
export const bare = (value) => String(value ?? "").replace(/\s*\[.*\]\s*$/s, "").trim();

export const $ = (selector, root = document) => root.querySelector(selector);
export const clear = (node) => node.replaceChildren();

// ---- Formatting ----
export const usd = (micros) => `$${(micros / 1_000_000).toFixed(4)}`;
export const usd2 = (micros) => `$${(micros / 1_000_000).toFixed(2)}`;
export const pct = (v) => (v === null || v === undefined ? "not measured" : `${Math.round(v * 100)}%`);
export const date = (iso) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

export function delta(now, before, { digits = 0, scale = 100, lowerIsBetter = false } = {}) {
  if (now === null || now === undefined || before === null || before === undefined) return null;
  const diff = (now - before) * scale;
  if (Math.abs(diff) < 0.5 / 10 ** digits) return h("span", { class: "delta flat" }, "no change");
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  return h("span", { class: `delta ${good ? "up" : "down"}` }, `${diff > 0 ? "+" : ""}${diff.toFixed(digits)}${scale === 100 ? " pts" : ""}`);
}

// ---- Talking to the Sightline server ----
export class AppError extends Error {
  constructor(message, code, requestId) {
    super(message);
    this.code = code;
    this.requestId = requestId;
  }
}

export async function call(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AppError("Sightline could not be reached. Is the server still running?", "NETWORK");
  }
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const e = json.error ?? {};
    throw new AppError(e.message ?? "Something went wrong.", e.code, e.requestId);
  }
  return json.data;
}
export const get = (path) => call("GET", path);
export const send = (method, path, body) => call(method, path, body ?? {});

export const errorText = (e) => `${e.message}${e.requestId ? ` (request ${e.requestId})` : ""}`;

import { tier } from "./views/tier.js";

// ---- Pieces ----
export function toast(message, kind = "ok") {
  const box = $("#toasts") ?? document.body.appendChild(h("div", { id: "toasts", role: "status", "aria-live": "polite" }));
  const node = h("div", { class: `toast ${kind}` }, message);
  box.append(node);
  setTimeout(() => node.remove(), 4500);
}

export const skeleton = (rows = 4) => h("div", { class: "skeleton", "aria-busy": "true", "aria-label": "Loading" }, Array.from({ length: rows }, () => h("div", { class: "bar" })));

export const emptyState = (title, text, action) =>
  h("div", { class: "empty" }, h("h3", {}, title), h("p", { class: "muted" }, text), action ?? null);

export const errorPanel = (error, retry) =>
  h("div", { class: "card error-panel", role: "alert" }, h("h3", {}, "This page could not load"), h("p", {}, errorText(error)), retry ? h("button", { class: "btn", onclick: retry }, "Try again") : null);

export const panel = (title, sub, ...body) =>
  h("section", { class: "card" }, title ? h("div", { class: "ch" }, h("div", {}, h("h3", {}, title), sub ? h("p", { class: "hint" }, sub) : null)) : null, ...body);

export const tag = (text, kind = "") => h("span", { class: `tag ${kind}` }, text);

export const pageHead = (title, sub, ...actions) =>
  h("div", { class: "phead page-head" }, h("div", {}, h("h1", {}, title), sub ? h("p", { class: "sub" }, sub) : null), h("div", { class: "acts" }, ...actions));

export const stat = (label, value, change) =>
  h("div", { class: "mt" }, h("span", { class: "kick" }, label), h("b", {}, value), change ?? h("span", { class: "mtd" }, " "));

// A visibility value as the report draws it: a coloured dot, the percentage and the tier word.
export const visibilityDot = (value) => {
  if (value === null || value === undefined) return h("span", { class: "muted" }, "not measured");
  const { label, kind } = tier(value);
  return h("span", { class: "vc" }, h("i", { class: `d-${kind}` }), `${Math.round(value * 100)}%`, h("small", {}, label));
};

export function segmented(options, value, onChange) {
  return h(
    "div",
    { class: "seg", role: "group" },
    options.map((o) =>
      h("button", { type: "button", "aria-pressed": String(o.value === value), onclick: () => onChange(o.value) }, o.label),
    ),
  );
}

// Nothing in Sightline opens a popup or an overlay. Confirmations, prices, details and small forms
// all appear as an inline panel in the page itself: under the page header, or at the end of the
// onboarding card. Only one is open at a time. The name stays `modal` so callers do not change.
let openSheet = null;

// Puts an inline panel in the page flow: under the page header, or at the end of the onboarding card.
function placeInline(node) {
  const host = document.querySelector("#view") ?? document.querySelector(".onb-card") ?? document.body;
  const head = host.querySelector(":scope > .page > .page-head, :scope > .page-head");
  if (head) head.after(node);
  else if (host.id === "view") host.prepend(node);
  else host.append(node);
  return host;
}

export function modal(content, { title, onClose } = {}) {
  openSheet?.close();
  const previous = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (openSheet?.sheet === sheet) openSheet = null;
    sheet.remove();
    previous?.focus?.();
    onClose?.();
  };
  const sheet = h(
    "section",
    { class: "inline-sheet", role: "region", "aria-label": title ?? "Details", onkeydown: (e) => e.key === "Escape" && close() },
    h("button", { class: "icon-btn close", type: "button", "aria-label": "Close", onclick: close }, "×"),
    title ? h("h2", {}, title) : null,
    content,
  );
  placeInline(sheet);
  openSheet = { sheet, close };
  sheet.scrollIntoView({ block: "nearest", behavior: "smooth" });
  (sheet.querySelector("input, select, textarea, button.primary") ?? sheet.querySelector("button"))?.focus({ preventScroll: true });
  return { close, overlay: sheet };
}

export function confirmDialog({ title, text, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    const m = modal(
      h("div", {}, h("p", {}, text),
        h("div", { class: "actions" },
          h("button", { class: "btn", onclick: () => { finish(false); m.close(); } }, "Cancel"),
          h("button", { class: `btn ${danger ? "danger" : "primary"}`, onclick: () => { finish(true); m.close(); } }, confirmLabel))),
      { title, onClose: () => finish(false) },
    );
  });
}

// ---- Line chart (SVG). values are 0..1 or null ----
export function lineChart(points, { height = 190 } = {}) {
  const W = 640;
  const H = height;
  const pad = { l: 38, r: 26, t: 12, b: 26 };
  const x = (i) => pad.l + (points.length < 2 ? 0 : (i * (W - pad.l - pad.r)) / (points.length - 1));
  const y = (v) => pad.t + (1 - v) * (H - pad.t - pad.b);
  const grid = [0, 0.25, 0.5, 0.75, 1].map((g) =>
    s("g", {}, s("line", { x1: pad.l, x2: W - pad.r, y1: y(g), y2: y(g), class: "grid" }), s("text", { x: pad.l - 6, y: y(g) + 4, class: "axis", "text-anchor": "end" }, `${g * 100}%`)),
  );
  const segments = [];
  let current = [];
  points.forEach((p, i) => {
    if (p.value === null || p.value === undefined) {
      if (current.length) segments.push(current);
      current = [];
    } else current.push([x(i), y(p.value)]);
  });
  if (current.length) segments.push(current);
  const lines = segments.map((seg) => s("path", { d: seg.map((pt, i) => `${i ? "L" : "M"}${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(" "), class: "line" }));
  const dots = points.map((p, i) =>
    p.value === null || p.value === undefined ? null : s("circle", { cx: x(i), cy: y(p.value), r: 3.5, class: "dot" }, s("title", {}, `${p.label}: ${Math.round(p.value * 100)}%`)),
  );
  const labels = points.map((p, i) => (i % Math.ceil(points.length / 8) === 0 ? s("text", { x: x(i), y: H - 6, class: "axis", "text-anchor": "middle" }, p.label) : null));
  return s("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": "Visibility over time" }, ...grid, ...lines, ...dots, ...labels);
}

export const barRow = (label, value, text, { own = false } = {}) =>
  h("div", { class: `bar-row ${own ? "own" : ""}` }, h("span", { class: "nm" }, label), h("span", { class: "trk" }, h("i", { style: `width:${Math.round(Math.max(0, Math.min(1, value ?? 0)) * 100)}%` })), h("span", { class: "v" }, text));

// ---- The cost gate, as a dialog ----
// quote -> show every line and the total -> the person confirms that amount -> the server runs it.
export function payFlow({ title, intro, request, confirmLabel = "Run it", onDone }) {
  const body = h("div", { class: "payflow" }, skeleton(3));
  const m = modal(body, { title });
  const fail = (e, retry) => {
    clear(body);
    body.append(h("p", { class: "error", role: "alert" }, errorText(e)), h("div", { class: "actions" },
      h("button", { class: "btn", onclick: m.close }, "Close"), retry ? h("button", { class: "btn primary", onclick: retry }, "Try again") : null));
  };

  async function quote() {
    clear(body);
    body.append(skeleton(3));
    let plan;
    try {
      plan = await send("POST", "/api/plan", request);
    } catch (e) {
      return fail(e, quote);
    }
    const q = plan.quote;
    clear(body);
    const reason = q.capped
      ? `This is over today's spending limit (${usd(q.capRemainingMicros)} left). Choose a smaller plan or try tomorrow.`
      : !q.enough
        ? "The balance does not cover this. Add credit in MoltMentions, or choose a smaller plan."
        : null;
    const go = h("button", { class: "btn primary", disabled: Boolean(reason), onclick: () => start(plan) }, `${confirmLabel}, spend ${usd(q.totalMicros)}`);
    body.append(
      intro ? h("p", { class: "muted" }, intro) : null,
      h("table", { class: "quote" }, h("tbody", {}, ...q.lines.map((l) => h("tr", {}, h("td", {}, l.label), h("td", { class: "r" }, usd(l.micros)))),
        h("tr", { class: "total" }, h("td", {}, "Total"), h("td", { class: "r" }, usd(q.totalMicros))))),
      h("p", { class: "muted" }, `Balance ${usd(q.availableMicros)}`),
      reason ? h("p", { class: "error", role: "alert" }, reason) : null,
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: m.close }, "Cancel"), go),
    );
  }

  async function start(plan) {
    // After the person confirms the price the dialog goes away; progress shows as a shimmer over the
    // page plus a small status pill, and the next step follows on its own.
    m.close();
    const working = startWorking("Starting");
    let jobId;
    try {
      ({ jobId } = await send("POST", "/api/run", { planId: plan.planId, confirmedMicros: plan.quote.totalMicros }));
    } catch (e) {
      working.stop();
      return failDialog(title, e);
    }
    for (;;) {
      await new Promise((r) => setTimeout(r, 1200));
      let job;
      try {
        job = await get(`/api/jobs/${jobId}`);
      } catch (e) {
        working.stop();
        return failDialog(title, e);
      }
      const active = job.steps.find((st) => st.state === "running") ?? job.steps.at(-1);
      if (active) working.say(active.detail || active.name);
      if (job.status === "failed") {
        working.stop();
        return failDialog(title, new AppError(job.error?.message ?? "It failed.", job.error?.code, job.error?.requestId));
      }
      if (job.status === "done") {
        working.stop();
        document.dispatchEvent(new CustomEvent("balance-changed"));
        toast(`${title} done. Billed ${usd(job.result.billedMicros)}.`);
        onDone?.(job.result);
        return undefined;
      }
    }
  }

  quote();
  return m;
}

// ---- Working state: a status card in the page, with a spinner and a moving bar ----
// The page stays fully readable. Clicks are blocked on it until the job ends.
export function startWorking(text) {
  const label = h("span", { class: "working-text" }, text);
  const card = h("section", { class: "working-card", role: "status", "aria-live": "polite" },
    h("span", { class: "spinner", "aria-hidden": "true" }), label,
    h("span", { class: "working-bar", "aria-hidden": "true" }, h("i")));
  const host = placeInline(card);
  host.classList.add("is-working");
  host.setAttribute("aria-busy", "true");
  card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return {
    say: (t) => { label.textContent = t; },
    stop: () => { host.classList.remove("is-working"); host.removeAttribute("aria-busy"); card.remove(); },
  };
}

function failDialog(title, error) {
  const m = modal(h("div", {}, h("p", { class: "error", role: "alert" }, errorText(error)),
    h("div", { class: "actions" }, h("button", { class: "btn primary", onclick: () => m.close() }, "Close"))), { title: `${title} did not finish` });
}
