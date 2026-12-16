// The report template's score gauge: a half circle in three bands (Weak, Mixed, Strong) with a
// round marker where the brand's visibility sits. Imported by overview.js; takes a fraction 0..1.
import { h, s } from "../ui.js";
import { gaugeNeedle, tier } from "./tier.js";

export function scoreGauge(visibility) {
  const measured = typeof visibility === "number";
  const { cx, cy } = gaugeNeedle(visibility);
  const { label, kind } = tier(visibility);
  const svg = s("svg", { class: "gauge", viewBox: "0 0 200 112", role: "img", "aria-label": measured ? `Visibility ${Math.round(visibility * 100)} percent, ${label}` : "Visibility not measured" },
    s("path", { class: "g-bad", d: "M20.0 100.0A80 80 0 0 1 73.4 24.6" }),
    s("path", { class: "g-mid", d: "M77.2 23.3A80 80 0 0 1 145.4 34.1" }),
    s("path", { class: "g-good", d: "M148.6 36.5A80 80 0 0 1 180.0 100.0" }),
    measured ? s("circle", { class: "g-needle", cx: cx.toFixed(1), cy: cy.toFixed(1), r: 8 }) : null);
  return h("div", { class: "gcol" },
    h("div", { class: "gwrap" }, svg, h("div", { class: "gv" }, h("b", {}, measured ? `${Math.round(visibility * 100)}%` : "n/a"))),
    measured ? h("span", { class: `tag ${kind}` }, label) : h("span", { class: "tag" }, "Not measured"));
}
