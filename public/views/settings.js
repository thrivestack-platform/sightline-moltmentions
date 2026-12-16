// Settings: brands (rename, archive, add), theme.
import { currentTheme, refreshBootstrap, setTheme } from "../app.js";
import { confirmDialog, date, errorText, h, pageHead, panel, segmented, send, toast } from "../ui.js";

export async function render({ state, reload, go }) {
  const rename = async (b) => {
    const name = prompt("Brand name", b.name)?.trim();
    if (!name || name === b.name) return;
    try {
      await send("PATCH", `/api/brands/${encodeURIComponent(b.id)}`, { name });
      await refreshBootstrap();
      reload();
    } catch (e) {
      toast(errorText(e), "bad");
    }
  };
  const archive = async (b) => {
    if (!(await confirmDialog({ title: `Archive ${b.name}?`, text: "Its prompts stop being tracked and it leaves your brand list. This cannot be undone here.", confirmLabel: "Archive", danger: true }))) return;
    try {
      await send("DELETE", `/api/brands/${encodeURIComponent(b.id)}`);
      await refreshBootstrap();
      toast(`${b.name} archived.`);
      go(state.brands.length ? "#/overview" : "#/onboarding");
      reload();
    } catch (e) {
      toast(errorText(e), "bad");
    }
  };
  const themeBox = h("div", {});
  const drawTheme = (value) => themeBox.replaceChildren(segmented([{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }, { value: "system", label: "System" }], value, (v) => { setTheme(v); drawTheme(v); }));
  drawTheme(currentTheme());

  return h("div", { class: "page" }, pageHead("Settings", null, h("a", { class: "btn primary", href: "#/onboarding/new" }, "Add a brand")),
    panel("Brands", null, h("table", {}, h("tbody", {}, state.brands.map((b) =>
      h("tr", {}, h("td", {}, h("strong", {}, b.name), h("div", { class: "muted" }, b.domain)), h("td", {}, `Added ${date(b.createdAt)}`),
        h("td", { class: "num" }, h("button", { class: "btn small", onclick: () => rename(b) }, "Rename"), " ", h("button", { class: "btn small", onclick: () => archive(b) }, "Archive"))))))),
    panel("Theme", null, themeBox),
    panel("About this copy", null, h("p", { class: "muted" }, state.mock ? "Demo mode: Sightline is running on a fake API with example data. Nothing here costs money." : "Live: Sightline is running on its own MoltMentions account. The key stays on the server.")));
}
