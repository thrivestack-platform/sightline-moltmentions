// The frame every screen shares, taken from the MoltMentions report template: the dotted top bar
// (title, balance, theme switch, wordmark), the footer, the collapsible rail, and the menu icons.
// It reads the `state` object that app.js owns and uses localStorage keys "sl.theme" and "sl.nav".
import { date, h, s, usd2 } from "./ui.js";

// ---- Theme ----
export function applyTheme(theme) {
  const resolved = theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;
  document.documentElement.dataset.theme = resolved;
  localStorage.setItem("sl.theme", theme);
}
export const currentTheme = () => localStorage.getItem("sl.theme") ?? "dark";
export const setTheme = applyTheme;

function themeSwitch() {
  const moon = h("span", {}, "☾");
  const sun = h("span", {}, "☀");
  const sync = () => {
    const dark = document.documentElement.dataset.theme !== "light";
    moon.classList.toggle("on", dark);
    sun.classList.toggle("on", !dark);
  };
  const button = h("button", { class: "switch", type: "button", "aria-label": "Switch between light and dark", onclick: () => {
    applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
    sync();
  } }, moon, sun);
  sync();
  return button;
}

// ---- Rail: open, or collapsed to icons ----
export const applyNav = () => { document.body.dataset.nav = localStorage.getItem("sl.nav") === "collapsed" ? "collapsed" : "open"; };
const navCollapsed = () => document.body.dataset.nav === "collapsed";

export function navToggle() {
  const button = h("button", { class: "navtog", id: "navtog", type: "button", "aria-controls": "side-nav" });
  const paint = () => {
    button.setAttribute("aria-expanded", String(!navCollapsed()));
    button.setAttribute("aria-label", navCollapsed() ? "Expand menu" : "Collapse menu");
    button.textContent = navCollapsed() ? "›" : "‹";
  };
  button.addEventListener("click", () => {
    localStorage.setItem("sl.nav", navCollapsed() ? "open" : "collapsed");
    applyNav();
    paint();
  });
  paint();
  return button;
}

// ---- Menu icons: line icons in the template's style ----
const ICONS = {
  overview: [["rect", { x: 3, y: 3, width: 7, height: 9, rx: 1.5 }], ["rect", { x: 14, y: 3, width: 7, height: 5, rx: 1.5 }], ["rect", { x: 14, y: 12, width: 7, height: 9, rx: 1.5 }], ["rect", { x: 3, y: 16, width: 7, height: 5, rx: 1.5 }]],
  topics: [["path", { d: "M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" }]],
  engines: [["rect", { x: 6, y: 6, width: 12, height: 12, rx: 2 }], ["path", { d: "M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" }]],
  prompts: [["path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }]],
  runs: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M12 7v5l3 2" }]],
  competitors: [["circle", { cx: 9, cy: 8, r: 3.5 }], ["path", { d: "M2.5 20a6.5 6.5 0 0 1 13 0" }], ["path", { d: "M16 4.5a3.5 3.5 0 0 1 0 7M18 13.5a6.5 6.5 0 0 1 3.5 6.5" }]],
  sources: [["path", { d: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" }], ["path", { d: "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" }]],
  brandkit: [["path", { d: "M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-2 0-.6-.3-1-.5-1.4-.2-.4-.4-.8-.4-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z" }], ["circle", { cx: 7.5, cy: 10.5, r: 1 }], ["circle", { cx: 12, cy: 7.5, r: 1 }], ["circle", { cx: 16.5, cy: 10.5, r: 1 }]],
  recommendations: [["path", { d: "M9 18h6M10 21h4" }], ["path", { d: "M12 3a6 6 0 0 0-3.5 10.9c.9.7 1.5 1.6 1.5 2.6h4c0-1 .6-1.9 1.5-2.6A6 6 0 0 0 12 3z" }]],
  "rec-overview": [["rect", { x: 3, y: 3, width: 7, height: 9, rx: 1.5 }], ["rect", { x: 14, y: 3, width: 7, height: 5, rx: 1.5 }], ["rect", { x: 14, y: 12, width: 7, height: 9, rx: 1.5 }], ["rect", { x: 3, y: 16, width: 7, height: 5, rx: 1.5 }]],
  "rec-crawl": [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" }]],
  "rec-entity": [["circle", { cx: 12, cy: 8, r: 3.5 }], ["path", { d: "M5 20a7 7 0 0 1 14 0" }]],
  "rec-seo": [["circle", { cx: 11, cy: 11, r: 6.5 }], ["path", { d: "M20 20l-4.2-4.2" }]],
  "rec-owned": [["path", { d: "M6 3h9l4 4v14H6z" }], ["path", { d: "M9 13h7M9 17h4" }]],
  "rec-earned": [["path", { d: "M4 10v4h3l8 4V6L7 10z" }], ["path", { d: "M18 9a4 4 0 0 1 0 6" }]],
  spend: [["rect", { x: 2, y: 6, width: 20, height: 14, rx: 2 }], ["path", { d: "M16 13h2M2 10h20" }]],
  settings: [["path", { d: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" }], ["circle", { cx: 16, cy: 6, r: 2 }], ["circle", { cx: 10, cy: 12, r: 2 }], ["circle", { cx: 18, cy: 18, r: 2 }]],
};

export const icon = (name) =>
  h("span", { class: "ni" }, s("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, ...(ICONS[name] ?? []).map(([tag, attrs]) => s(tag, attrs))));

// ---- Top bar ----
export function topbar({ state, brand = null, lead = "AI Search Visibility" }) {
  const balance = h("a", { id: "balance-chip", href: "#/spend", title: "Balance on the Sightline account" }, "Balance ", h("b", {}, usd2(state.availableMicros)));
  return h("header", { class: "topbar" },
    h("div", { class: "hdr-r" },
      h("span", { class: "meta" },
        brand ? h("a", { class: "pill", href: "#/brands" }, "All brands") : null,
        h("span", { id: "hdr-audit", hidden: true }, "Audited ", h("b", {})),
        state.mock ? h("span", { class: "demo-tag" }, "Demo: fake data, no cost") : null,
        balance, themeSwitch()),
      h("div", { class: "built" },
        h("span", { class: "kick" }, "A sample app"), h("span", { class: "wordmark", "aria-label": "Sightline" }, "Sight", h("b", {}, "line")),
        h("span", { class: "tagline" }, "Built only on the public MoltMentions API"))),
    h("div", { class: "ttl" }, h("span", {}, lead, brand ? " for " : ""), brand ? h("span", { class: "ttl-brand" }, brand.name) : null));
}

// "Audited <date>" beside the balance, shown on the pages that have an audit date.
export const setAudited = (text) => {
  const chip = document.getElementById("hdr-audit");
  if (!chip) return;
  chip.hidden = !text;
  chip.querySelector("b").textContent = text ?? "";
};

export const updateBalance = (micros) => {
  const value = document.querySelector("#balance-chip b");
  if (value) value.textContent = usd2(micros);
};

export const footer = () =>
  h("footer", {}, h("span", {}, "A sample app built on the MoltMentions API"), h("span", {}, date(new Date().toISOString())));

// The frame around screens with no side menu: the brand picker, onboarding, a start-up error.
export const plainFrame = (state, ...content) =>
  h("div", { class: "app plain" }, topbar({ state }), h("main", { class: "main bare", id: "plain" }, ...content), footer());
