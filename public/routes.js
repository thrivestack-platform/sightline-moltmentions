// Where an address in the browser leads. Kept free of the page itself so it can be tested on its own.
//
// The app always opens on the brand picker. From there a person opens a brand's dashboard, or
// creates a brand, which goes through onboarding and then lands on that brand's dashboard.

export const PAGES = ["overview", "topics", "engines", "prompts", "runs", "competitors", "sources", "brandkit", "recommendations", "spend", "settings"];

// Recommendations is a parent with child pages: an overview, three technical groups and two content groups.
export const REC_PAGES = ["overview", "crawl", "entity", "seo", "owned", "earned"];

// hash: location.hash. brandCount: how many brands the account has.
// Returns { redirect } to go somewhere else, or { view } with what to show.
export function resolveRoute(hash, { brandCount }) {
  const [name = "", arg] = String(hash).replace(/^#\/?/, "").split("/");

  // Nothing to pick from yet: start onboarding straight away.
  if (!brandCount) return { view: "onboarding", fresh: true };

  if (!name) return { redirect: "#/brands" };
  if (name === "brands") return { view: "brands" };
  if (name === "onboarding") return { view: "onboarding", fresh: arg === "new" };
  // "Actions" was the old name of Recommendations; old links still land there.
  if (name === "recommendations" || name === "actions") {
    return { view: "page", name: "recommendations", arg: name === "recommendations" && REC_PAGES.includes(arg) ? arg : "overview" };
  }
  return { view: "page", name: PAGES.includes(name) ? name : "overview" };
}
