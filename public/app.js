// Sightline: the shell (menu, header), the router and the first-load checks.
import { $, clear, errorPanel, get, h, skeleton, usd2 } from "./ui.js";

export const state = { mock: false, engines: [], cap: { capMicros: 0, spentMicros: 0 }, availableMicros: 0, brands: [], brand: null };

const NAV = [
  ["overview", "Overview"], ["prompts", "Prompts"], ["runs", "Runs"], ["competitors", "Competitors"], ["sources", "Sources"],
  ["brandkit", "Brand kit"], ["actions", "Actions"], ["spend", "Spend"], ["settings", "Settings"],
];
const root = $("#root");

function applyTheme(theme) {
  const resolved = theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;
  document.documentElement.dataset.theme = resolved;
  localStorage.setItem("sl.theme", theme);
}
export const currentTheme = () => localStorage.getItem("sl.theme") ?? "dark";
export const setTheme = applyTheme;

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
  root.append(h("div", { class: "onb" }, h("div", { class: "onb-card" }, h("h1", {}, "Sightline can't start"), errorPanel(error, () => location.reload()))));
}

function shell(active, content) {
  const select = h("select", { "aria-label": "Brand", onchange: (e) => { selectBrand(e.target.value); route(); } },
    state.brands.map((b) => h("option", { value: b.domain, selected: b.domain === state.brand?.domain }, b.name)));
  const balance = h("a", { class: "chip", id: "balance-chip", href: "#/spend", title: "Balance on the Sightline account" }, `Balance ${usd2(state.availableMicros)}`);
  return h("div", { class: "shell" },
    h("aside", { class: "side" },
      h("a", { class: "logo", href: "#/overview" }, h("span", { class: "mark" }), "Sightline"),
      h("nav", { class: "nav", "aria-label": "Main" }, NAV.map(([id, label]) => h("a", { href: `#/${id}`, "aria-current": id === active ? "page" : null }, label)))),
    h("div", { class: "main" },
      h("header", { class: "topbar" }, select, state.mock ? h("span", { class: "banner" }, "Demo: fake data, no cost") : null, h("span", { class: "spacer" }), balance),
      h("main", { id: "view" }, content)));
}

let token = 0;
export async function route() {
  const mine = ++token;
  const [name = "", arg] = location.hash.replace(/^#\/?/, "").split("/");

  if (!state.brands.length || name === "onboarding") {
    const { renderOnboarding } = await import("./views/onboarding.js");
    return renderOnboarding(root, { state, go, fresh: arg === "new", refreshBootstrap, selectBrand });
  }
  if (!name) {
    try {
      const status = await get(`/api/status?brand=${encodeURIComponent(state.brand.domain)}`);
      if (mine !== token) return undefined;
      return go(status.stage === "done" ? "#/overview" : "#/onboarding");
    } catch {
      return go("#/overview");
    }
  }
  const active = NAV.some(([id]) => id === name) ? name : "overview";
  const view = h("div", { class: "page" }, skeleton(6));
  clear(root);
  root.append(shell(active, view));
  document.title = `${NAV.find(([id]) => id === active)[1]} · Sightline`;
  try {
    const mod = await import(`./views/${active}.js`);
    const content = await mod.render({ state, go, reload: route, brand: state.brand.domain });
    if (mine === token) view.replaceWith(content);
  } catch (error) {
    if (mine === token) view.replaceChildren(errorPanel(error, route));
  }
  return undefined;
}

document.addEventListener("balance-changed", async () => {
  try {
    await refreshBootstrap();
    const chip = $("#balance-chip");
    if (chip) chip.textContent = `Balance ${usd2(state.availableMicros)}`;
  } catch {
    // The chip keeps its last value; the next page load refreshes it.
  }
});

window.addEventListener("hashchange", route);
applyTheme(currentTheme());
refreshBootstrap().then(route, fatal);
