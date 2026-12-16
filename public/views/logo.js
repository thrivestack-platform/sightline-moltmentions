// A brand's logo from this server's /api/logo. It simply disappears when there is none.
import { h } from "../ui.js";

export function logo(domain, name = "") {
  if (!domain) return null;
  const img = h("img", { class: "logo", src: `/api/logo?domain=${encodeURIComponent(domain)}`, alt: name, title: name || undefined, width: "18", height: "18", loading: "lazy", decoding: "async" });
  img.addEventListener("error", () => img.remove());
  return img;
}
