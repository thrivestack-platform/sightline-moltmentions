// Runs: start a check (quoted first), watch it, and see what past checks cost.
import { date, emptyState, errorText, get, h, pageHead, panel, payFlow, usd } from "../ui.js";

export async function render({ state, brand, reload }) {
  const q = encodeURIComponent(brand);
  const [status, kit, spend] = await Promise.all([get(`/api/status?brand=${q}`), get(`/api/kit?brand=${q}`), get("/api/spend")]);
  const history = spend.transactions.filter((t) => t.action === "runs.start");
  const wanted = new Set(kit.engines?.length ? kit.engines : ["chatgpt"]);

  const engines = h("div", { class: "checks" }, state.engines.map((e) =>
    h("label", { class: "check" }, h("input", { type: "checkbox", value: e.id, checked: wanted.has(e.id) }), e.label)));
  const err = h("p", { class: "error", role: "alert", hidden: true });
  const start = h("button", { class: "btn primary", onclick: () => {
    const picked = [...engines.querySelectorAll("input:checked")].map((i) => i.value);
    if (!picked.length) {
      err.textContent = "Choose at least one engine.";
      err.hidden = false;
      return;
    }
    err.hidden = true;
    payFlow({ title: "Start a check", intro: `Asks all ${status.promptCount} tracked prompts on the engines you picked.`, request: { kind: "run", brand, engines: picked }, confirmLabel: "Run it", onDone: reload });
  } }, "Start a check");

  const progress = h("p", {});
  const run = status.run;
  const describe = (r) => (r.status === "succeeded" ? `Finished ${date(r.completed_at)}. ${r.progress_total} answers collected.` : `Running: ${r.progress_current} of ${r.progress_total} answers.`);
  if (run) progress.textContent = describe(run);
  else progress.textContent = "No check has run yet.";
  if (run && run.status !== "succeeded") {
    const timer = setInterval(async () => {
      if (!progress.isConnected) return clearInterval(timer);
      try {
        const s = await get(`/api/status?brand=${q}`);
        progress.textContent = describe(s.run);
        if (s.run.status === "succeeded") {
          clearInterval(timer);
          reload();
        }
      } catch (e) {
        progress.textContent = errorText(e);
      }
      return undefined;
    }, 3000);
  }

  return h("div", { class: "page" }, pageHead("Runs", "A check asks every tracked prompt on the engines you pick."),
    panel("Latest check", null, progress),
    panel("Start a new check", `${status.promptCount} prompts tracked. Each engine adds to the price; you see the total first.`,
      status.promptCount ? h("div", {}, engines, err, h("div", { class: "actions" }, start))
        : emptyState("No prompts to ask", "Add prompts first.", h("a", { class: "btn primary", href: "#/prompts" }, "Add prompts"))),
    panel("What past checks cost", null,
      history.length
        ? h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Prompts"), h("th", { class: "r" }, "Billed"))),
            h("tbody", {}, history.map((t) => h("tr", {}, h("td", {}, date(t.at)), h("td", {}, String(t.quantity)), h("td", { class: "r" }, usd(-t.micros)))))))
        : h("p", { class: "hint" }, "Nothing billed yet.")));
}
