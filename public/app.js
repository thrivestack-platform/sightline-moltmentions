// Sightline: the shell (top bar, side menu), the router and the first-load checks.
// The frame itself (top bar, rail, icons, theme switch) lives in chrome.js and follows the
// MoltMentions report template.
import { applyNav, applyTheme, currentTheme, footer, icon, navToggle, setAudited, setTheme, topbar, updateBalance } from "./chrome.js";
import { resolveRoute } from "./routes.js";
import { $, clear, errorPanel, get, h, skeleton } from "./ui.js";

export { currentTheme, setTheme };
export const state = { mock: false, engines: [], cap: { capMicros: 0, spentMicros: 0 }, availableMicros: 0, brands: [], brand: null };

// Two menus, one below the other, as the two MoltMentions reports have: the AI Visibility report pages,
// then Recommended Actions. Each link is [route, label, count key].
const REPORT_NAV = [
  ["overview", "Overview"], ["topics", "Topics"], ["engines", "AI Engines"], ["prompts", "Prompts"], ["runs", "Runs"], ["competitors", "Competitors"], ["sources", "Sources"],
  ["brandkit", "Brand kit"], ["spend", "Spend"], ["settings", "Settings"],
];
const REC_NAV = [
  { label: null, items: [["overview", "Overview", null, "overview"]] },
  { label: "Technical recommendations", items: [["crawl", "Crawl insights", "crawl", "crawl"], ["entity", "Entity signals", "entity", "entity"], ["seo", "Content and SEO", "seo", "seo"]] },
  { label: "Content recommendations", items: [["owned", "Owned", "owned", "owned"], ["earned", "Earned", "earned", "earned"]] },
];
// Every page that exists, in order (the page title in the tab uses this).
const NAV = [...REPORT_NAV, ["recommendations", "Recommendations"]];
let recCounts = null;
const root = $("#root");

export async function refreshBootstrap() {
  Object.assign(state, await get("/api/bootstrap"));
  const saved = localStorage.getItem("sl.brand");
  state.brand = state.brands.find((b) => b.domain === saved) ?? state.brands[0] ?? null;
}
export const go = (hash) => {
  if (location.hash === hash) route();
  else location.hash = hash;
};
export const selectBrand = (domain) => {
  localStorage.setItem("sl.brand", domain);
  state.brand = state.brands.find((b) => b.domain === domain) ?? state.brand;
};

function fatal(error) {
  clear(root);
  root.append(h("div", { class: "app" }, h("main", { class: "main" }, h("h1", {}, "Sightline can't start"), errorPanel(error, () => location.reload()))));
}

const navTitle = (text) => h("div", { class: "nav-title", role: "presentation" }, text);

// The report pages menu.
function reportNav(active) {
  return h("nav", { class: "side", id: "side-nav", "aria-label": "AI Visibility report" },
    navTitle("AI Visibility report"),
    REPORT_NAV.map(([id, label]) => h("a", { href: `#/${id}`, title: label, "aria-current": id === active ? "page" : null }, icon(id), h("span", { class: "nav-label" }, label))));
}

// The Recommended Actions menu. Counts fill in once the Recommendations page has loaded them.
function recNav(active, arg) {
  const onRec = active === "recommendations";
  return h("nav", { class: "side", id: "rec-nav", "aria-label": "Recommended Actions" },
    navTitle("Recommended Actions"),
    REC_NAV.map((group) => h("div", { class: "nav-group" },
      group.label ? h("span", { class: "nav-glabel" }, group.label) : null,
      group.items.map(([id, label, key, ico]) => h("a", { href: `#/recommendations/${id}`, title: label, "aria-current": onRec && id === arg ? "page" : null },
        icon(`rec-${ico}`), h("span", { class: "nav-label" }, label),
        key ? h("b", { class: "nav-count", "data-rec": key }, recCounts ? String(recCounts[key]) : "") : null)))),
    h("a", { href: "#/spend", title: "Spend" }, icon("spend"), h("span", { class: "nav-label" }, "Spend")));
}

document.addEventListener("rec-meta", (event) => setAudited(event.detail.audited));

document.addEventListener("rec-counts", (event) => {
  recCounts = event.detail;
  for (const el of document.querySelectorAll("[data-rec]")) el.textContent = String(recCounts[el.dataset.rec] ?? "");
});

function shell(active, content, arg) {
  return h("div", { class: "app" },
    topbar({ state, brand: state.brand, lead: active === "recommendations" ? "Close citation gaps" : "AI Search Visibility" }),
    h("div", { class: "shell" },
      h("div", { class: "rail" }, navToggle(), reportNav(active), recNav(active, arg)),
      h("main", { class: "main", id: "view" }, content)),
    footer());
}

let token = 0;
export async function route() {
  const mine = ++token;
  // The app always opens on the brand picker. Creating a brand goes through onboarding and then
  // lands on that brand's dashboard.
  const target = resolveRoute(location.hash, { brandCount: state.brands.length });
  if (target.redirect) return go(target.redirect);
  if (target.view === "onboarding") {
    const { renderOnboarding } = await import("./views/onboarding.js");
    return renderOnboarding(root, { state, go, fresh: target.fresh, refreshBootstrap, selectBrand });
  }
  if (target.view === "brands") {
    const { renderBrands } = await import("./views/brands.js");
    return renderBrands(root, { state, go, selectBrand });
  }
  const active = target.name;
  const view = h("div", { class: "page" }, skeleton(6));
  clear(root);
  root.append(shell(active, view, target.arg));
  document.title = `${NAV.find(([id]) => id === active)[1]} · Sightline`;
  try {
    const mod = await import(`./views/${active}.js`);
    const content = await mod.render({ state, go, reload: route, brand: state.brand.domain, arg: target.arg });
    if (mine === token) view.replaceWith(content);
  } catch (error) {
    if (mine === token) view.replaceChildren(errorPanel(error, route));
  }
  return undefined;
}

document.addEventListener("balance-changed", async () => {
  try {
    await refreshBootstrap();
    updateBalance(state.availableMicros);
  } catch {
    // The chip keeps its last value; the next page load refreshes it.
  }
});

window.addEventListener("hashchange", route);
applyTheme(currentTheme());
applyNav();
refreshBootstrap().then(route, fatal);
