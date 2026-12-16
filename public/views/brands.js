// The first screen, every time: pick a brand to open its dashboard, or create a new one.
// Creating a brand goes through onboarding and then lands on that brand's dashboard.
import { plainFrame } from "../chrome.js";
import { clear, date, get, h } from "../ui.js";

// The brand's logo from this server's /api/logo, with its initial underneath as the fallback
// (shown while the image loads, and kept when there is no logo).
function logoMark(brand, initial) {
  const mark = h("span", { class: "brand-mark", "aria-hidden": "true" }, h("span", { class: "initial" }, initial));
  if (!brand.domain) return mark;
  const img = h("img", { src: `/api/logo?domain=${encodeURIComponent(brand.domain)}`, alt: "", width: "28", height: "28", loading: "lazy", decoding: "async" });
  img.addEventListener("load", () => mark.classList.add("has-logo"));
  img.addEventListener("error", () => img.remove());
  mark.append(img);
  return mark;
}

export function renderBrands(root, { state, go, selectBrand }) {
  document.title = "Choose a brand · Sightline";
  const stages = new Map();

  // A brand that has not finished setup resumes onboarding. Any other opens its dashboard.
  const open = (brand) => {
    selectBrand(brand.domain);
    go(stages.has(brand.domain) && stages.get(brand.domain) !== "done" ? "#/onboarding" : "#/overview");
  };

  const card = (brand) => {
    const pill = h("span", { class: "tag", hidden: true });
    // The setup state arrives a moment later, so the list itself never waits on it.
    get(`/api/status?brand=${encodeURIComponent(brand.domain)}`)
      .then((status) => {
        stages.set(brand.domain, status.stage);
        pill.className = `tag ${status.stage === "done" ? "good" : "mid"}`;
        pill.textContent = status.stage === "done" ? "Ready" : "Finish setup";
        pill.hidden = false;
      })
      .catch(() => {
        // No label if the status cannot be read; the brand still opens on its dashboard.
      });
    const initial = (brand.name || brand.domain || "?").trim().charAt(0).toUpperCase();
    return h("li", {},
      h("button", { class: "brand-card", type: "button", onclick: () => open(brand) },
        logoMark(brand, initial),
        h("span", { class: "brand-name" }, h("strong", {}, brand.name), h("span", { class: "hint" }, brand.domain)),
        h("span", { class: "brand-meta" }, h("span", { class: "hint" }, brand.createdAt ? `Added ${date(brand.createdAt)}` : ""), pill),
        h("span", { class: "brand-go", "aria-hidden": "true" }, "›")));
  };

  const count = state.brands.length;
  // Same two-column frame as onboarding: a side card, then the main card.
  clear(root);
  root.append(plainFrame(state,
    h("div", { class: "onb-layout" },
      h("aside", { class: "onb-side" },
        h("p", { class: "kick" }, "Your brands"),
        h("p", { class: "side-count" }, h("b", {}, String(count)), count === 1 ? " brand" : " brands"),
        h("p", { class: "hint" }, "Each brand has its own prompts, runs and competitors. Open one to see its dashboard."),
        h("a", { class: "btn primary", href: "#/onboarding/new" }, "+ Create brand")),
      h("div", { class: "onb-card card picker" },
        h("div", { class: "brandline" }, "Welcome back"),
        h("h1", {}, "Choose a brand"),
        h("p", { class: "sub" }, "Open a brand to see its dashboard, or create a new one."),
        h("ul", { class: "brand-list", "aria-label": "Your brands" }, state.brands.map(card))))));
  return undefined;
}
