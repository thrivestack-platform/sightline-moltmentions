// First-time setup: four short screens. Each one reads what already exists, so leaving halfway
// and coming back never asks (or charges) for the same thing twice.
import { plainFrame } from "../chrome.js";
import { bare, clear, errorText, get, h, payFlow, send, toast } from "../ui.js";

const ROLES = ["Marketing lead", "Content or SEO", "Founder", "Agency", "Something else"];
const MARKETS = [["US", "United States"], ["GB", "United Kingdom"], ["CA", "Canada"], ["AU", "Australia"], ["DE", "Germany"], ["FR", "France"], ["IN", "India"], ["BR", "Brazil"]];
const LANGUAGES = ["English", "Spanish", "Portuguese", "German", "French"];
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

const stem = (domain) => domain.split(".")[0].replace(/^./, (c) => c.toUpperCase());
// The four screens, as the side list names them. Index + 1 is the step number.
const STEPS = [["You", "Who you are"], ["Your brand", "We read your website"], ["Your market", "Competitors and topics"], ["First check", "Ask the AI engines"]];
const field = (label, input, hint) => h("label", { class: "field" }, label, hint ? h("span", { class: "hint" }, hint) : null, input);

export async function renderOnboarding(root, ctx) {
  const { state, go, refreshBootstrap, selectBrand } = ctx;
  const profile = JSON.parse(localStorage.getItem("sl.profile") ?? "{}");
  let step = 1;
  let domain = null;
  let promptCount = 0;
  let kit = null;
  let competitors = [];
  let topics = [];

  if (!ctx.fresh && state.brand) {
    try {
      const status = await get(`/api/status?brand=${encodeURIComponent(state.brand.domain)}`);
      if (status.stage !== "done") {
        domain = state.brand.domain;
        promptCount = status.promptCount;
        step = { kit: 2, prompts: 3, run: 4 }[status.stage];
      }
    } catch {
      // Start from the first screen if the status cannot be read.
    }
  }

  const frame = (title, lead, ...content) => {
    clear(root);
    const steps = h("ol", { class: "onb-steps", "aria-label": "Setup steps" }, STEPS.map(([name, text], i) => {
      const n = i + 1;
      const state_ = n < step ? "done" : n === step ? "now" : "todo";
      return h("li", { class: state_, "aria-current": n === step ? "step" : null },
        h("span", { class: "dot", "aria-hidden": "true" }, n < step ? "✓" : String(n)),
        h("span", { class: "txt" }, h("b", {}, name), h("small", {}, text)));
    }));
    root.append(plainFrame(state,
      h("div", { class: "onb-layout" },
        h("aside", { class: "onb-side" }, h("p", { class: "kick" }, "Set up a brand"), steps,
          state.brands.length ? h("a", { class: "onb-back", href: "#/brands" }, "‹ Back to brands") : null),
        h("div", { class: "onb-card card" },
          h("div", { class: "brandline" }, `Step ${step} of 4`),
          h("div", { class: "progress", role: "progressbar", "aria-valuemin": "1", "aria-valuemax": "4", "aria-valuenow": String(step), "aria-label": `Step ${step} of 4` },
            [1, 2, 3, 4].map((n) => h("span", { class: n <= step ? "on" : "" }))),
          h("h1", {}, title),
          lead ? h("p", { class: "sub" }, lead) : null,
          ...content))));
    root.querySelector("input, select, button.primary")?.focus();
  };

  const back = () => h("button", { class: "btn", type: "button", onclick: () => { step -= 1; draw(); } }, "Back");
  const errorLine = () => h("p", { class: "error", role: "alert", hidden: true });

  function screenYou() {
    const err = errorLine();
    const name = h("input", { value: profile.name ?? "", placeholder: "Priya Shah", autocomplete: "name", required: true });
    const role = h("select", {}, ROLES.map((r) => h("option", { selected: r === profile.role }, r)));
    const site = h("input", { value: domain ?? profile.website ?? "", placeholder: "acme.com", inputmode: "url", autocomplete: "off", required: true });
    const submit = h("button", { class: "btn primary", type: "submit" }, "Continue");
    frame("Let's find out what AI says about you", "Two minutes. We read your website, then ask the AI engines what your buyers would ask.",
      h("form", { class: "form-stack", onsubmit: async (e) => {
        e.preventDefault();
        err.hidden = true;
        const host = site.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
        if (!name.value.trim() || !DOMAIN.test(host)) {
          err.textContent = "Enter your name and a website such as acme.com.";
          err.hidden = false;
          return;
        }
        submit.disabled = true;
        try {
          await send("POST", "/api/brands", { domain: host, name: stem(host) });
        } catch (error) {
          if (error.code !== "BRAND_EXISTS") {
            err.textContent = errorText(error);
            err.hidden = false;
            submit.disabled = false;
            return;
          }
        }
        localStorage.setItem("sl.profile", JSON.stringify({ name: name.value.trim(), role: role.value, website: host }));
        await refreshBootstrap();
        selectBrand(host);
        domain = host;
        step = 2;
        draw();
      } },
        field("Your name", name), field("Your role", role), field("Company website", site), err,
        h("div", { class: "actions" }, submit)));
  }

  function screenBrand() {
    const market = h("select", {}, MARKETS.map(([code, label]) => h("option", { value: code }, label)));
    const language = h("select", {}, LANGUAGES.map((l) => h("option", {}, l)));
    frame("Is this your company?", `We will read ${domain} and write up what we find: what you do, who you sell to, and who you compete with.`,
      h("div", { class: "found" }, h("strong", {}, stem(domain)), h("div", { class: "hint" }, domain)),
      h("div", { class: "grid2" }, field("Market", market), field("Language", language)),
      h("div", { class: "actions" }, back(),
        h("button", { class: "btn primary", type: "button", onclick: () => payFlow({
          title: "Read your website",
          intro: "This builds your brand profile. You can edit all of it in the next step.",
          request: { kind: "build_kit", brand: domain },
          confirmLabel: "Read it",
          onDone: async () => {
            try {
              await send("PUT", "/api/kit", { brand: domain, hq_country_code: market.value, language: language.value, target_markets: [market.value] });
            } catch (e) {
              toast(errorText(e), "bad");
            }
            step = 3;
            draw();
          },
        }) }, "Read my website")));
  }

  async function screenMarket() {
    frame("Your market", "Here is what we understood. Untick anything that is wrong.", h("p", { class: "hint" }, "Loading what we found…"));
    try {
      kit = await get(`/api/kit?brand=${encodeURIComponent(domain)}`);
    } catch (e) {
      return frame("Your market", null, h("p", { class: "error", role: "alert" }, errorText(e)), h("div", { class: "actions" }, back()));
    }
    competitors = kit.competitors ?? [];
    topics = kit.ai_topics ?? [];
    return drawMarket(new Set(competitors), new Set(topics));
  }

  function drawMarket(pickedC, pickedT) {
    const err = errorLine();
    const checks = (list, picked) => h("div", { class: "checks" }, list.map((item) =>
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: picked.has(item), onchange: (e) => (e.target.checked ? picked.add(item) : picked.delete(item)) }), bare(item))));
    const addC = h("input", { placeholder: "Add a competitor, such as wave.com" });
    const addT = h("input", { placeholder: "Add a topic, such as invoicing for freelancers" });
    const add = (input, list, picked, valid) => () => {
      const v = input.value.trim().toLowerCase();
      if (!v || !valid(v) || list.includes(v)) return;
      list.push(v);
      picked.add(v);
      drawMarket(pickedC, pickedT);
    };
    frame("Your market", "Here is what we understood. Untick anything that is wrong.",
      h("div", { class: "found" }, h("p", {}, kit.description || "No description found."), h("div", { class: "hint" }, [kit.industry, kit.business_model].filter(Boolean).join(" · "))),
      h("h3", {}, "Who do you compete with?"), checks(competitors, pickedC),
      h("div", { class: "row" }, addC, h("button", { class: "btn", type: "button", onclick: add(addC, competitors, pickedC, (v) => DOMAIN.test(v)) }, "Add")),
      h("h3", {}, "Which topics should we ask about?"), checks(topics, pickedT),
      h("div", { class: "row" }, addT, h("button", { class: "btn", type: "button", onclick: add(addT, topics, pickedT, (v) => v.length <= 120) }, "Add")),
      err,
      h("div", { class: "actions" }, back(),
        h("button", { class: "btn primary", type: "button", onclick: async () => {
          if (!pickedT.size) {
            err.textContent = "Choose at least one topic.";
            err.hidden = false;
            return;
          }
          try {
            await send("PUT", "/api/kit", { brand: domain, competitors: [...pickedC], ai_topics: [...pickedT] });
            kit = { ...kit, ai_topics: [...pickedT], competitors: [...pickedC] };
            step = 4;
            draw();
          } catch (e) {
            err.textContent = errorText(e);
            err.hidden = false;
          }
        } }, "Continue")));
  }

  function screenCheck() {
    const topicList = (kit?.ai_topics ?? topics).slice(0, 5);
    const engines = h("div", { class: "checks" }, state.engines.map((e) =>
      h("label", { class: "check" }, h("input", { type: "checkbox", name: "engine", value: e.id, checked: e.id === "chatgpt" }), e.label)));
    const count = h("select", {}, [2, 3, 5].map((n) => h("option", { value: n, selected: n === 3 }, `${n} per topic`)));
    const err = errorLine();
    const runIt = () => {
      const picked = [...engines.querySelectorAll("input:checked")].map((i) => i.value);
      if (!picked.length) {
        err.textContent = "Choose at least one engine.";
        err.hidden = false;
        return;
      }
      err.hidden = true;
      payFlow({
        title: "Ask the engines",
        intro: "This asks every prompt you track on the engines you picked.",
        request: { kind: "run", brand: domain, engines: picked },
        confirmLabel: "Run it",
        onDone: async () => {
          await refreshBootstrap();
          toast("Your first check is in.");
          go("#/overview");
        },
      });
    };
    frame("Run your first check", promptCount ? `You already have ${promptCount} prompts. Pick the engines to ask.` : `We will write prompts for your ${topicList.length} topics, then ask the engines.`,
      h("h3", {}, "Engines"), engines, h("p", { class: "hint" }, "Each engine adds to the price. You will see the total before anything is spent."),
      promptCount ? null : field("How many prompts", count),
      err,
      h("div", { class: "actions" }, back(),
        h("button", { class: "btn primary", type: "button", onclick: () => {
          if (promptCount) return runIt();
          return payFlow({
            title: "Write your prompts",
            intro: `${topicList.join(", ")}`,
            request: { kind: "add_prompts", brand: domain, topics: topicList, count: Number(count.value) },
            confirmLabel: "Write them",
            onDone: () => { promptCount = topicList.length * Number(count.value); runIt(); },
          });
        } }, promptCount ? "Choose engines and continue" : "Write prompts and continue")));
  }

  async function draw() {
    if (step === 1) return screenYou();
    if (step === 2) return screenBrand();
    if (step === 3) return screenMarket();
    if (!kit) {
      try {
        kit = await get(`/api/kit?brand=${encodeURIComponent(domain)}`);
      } catch {
        kit = { ai_topics: [] };
      }
    }
    return screenCheck();
  }
  return draw();
}
