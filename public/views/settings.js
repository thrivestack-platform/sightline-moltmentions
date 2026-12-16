// Settings: brands (rename, archive, add), theme.
import { currentTheme, refreshBootstrap, setTheme } from "../app.js";
import { confirmDialog, date, errorText, h, modal, pageHead, panel, segmented, send, toast } from "../ui.js";

export async function render({ state, reload, go }) {
  const rename = (b) => {
    const input = h("input", { value: b.name, "aria-label": "Brand name", maxlength: "120" });
    const save = async () => {
      const name = input.value.trim();
      if (!name || name === b.name) return m.close();
      try {
        await send("PATCH", `/api/brands/${encodeURIComponent(b.id)}`, { name });
        m.close();
        await refreshBootstrap();
        reload();
      } catch (e) {
        toast(errorText(e), "bad");
      }
      return undefined;
    };
    input.addEventListener("keydown", (e) => e.key === "Enter" && save());
    const m = modal(h("div", {}, h("label", { class: "field" }, "Brand name", input),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => m.close() }, "Cancel"),
        h("button", { class: "btn primary", type: "button", onclick: save }, "Save"))), { title: `Rename ${b.name}` });
  };
  const archive = async (b) => {
    if (!(await confirmDialog({ title: `Archive ${b.name}?`, text: "Its prompts stop being tracked and it leaves your brand list. This cannot be undone here.", confirmLabel: "Archive", danger: true }))) return;
    try {
      await send("DELETE", `/api/brands/${encodeURIComponent(b.id)}`);
      await refreshBootstrap();
      toast(`${b.name} archived.`);
      go(state.brands.length ? "#/brands" : "#/onboarding/new");
      reload();
    } catch (e) {
      toast(errorText(e), "bad");
    }
  };
  const themeBox = h("div", {});
  const drawTheme = (value) => themeBox.replaceChildren(segmented([{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }, { value: "system", label: "System" }], value, (v) => { setTheme(v); drawTheme(v); }));
  drawTheme(currentTheme());

  return h("div", { class: "page" }, pageHead("Settings", null, h("a", { class: "btn primary", href: "#/onboarding/new" }, "Add a brand")),
    panel("Brands", null, h("div", { class: "scroll" }, h("table", {}, h("tbody", {}, state.brands.map((b) =>
      h("tr", {}, h("td", {}, h("strong", {}, b.name), h("div", { class: "hint" }, b.domain)), h("td", {}, `Added ${date(b.createdAt)}`),
        h("td", { class: "r" }, h("button", { class: "btn small", onclick: () => rename(b) }, "Rename"), " ", h("button", { class: "btn small", onclick: () => archive(b) }, "Archive")))))))),
    panel("Theme", null, themeBox),
    panel("About this copy", null, h("p", { class: "hint" }, state.mock ? "Demo mode: Sightline is running on a fake API with example data. Nothing here costs money." : "Live: Sightline is running on its own MoltMentions account. The key stays on the server.")));
}
