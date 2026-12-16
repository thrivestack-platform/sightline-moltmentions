// Cost helpers. The API prices everything in micro-dollars (1,000,000 = $1).
// Nothing is spent before the person has seen and confirmed the quoted total.

export const MICROS_PER_USD = 1_000_000;

export function usd(micros) {
  return `$${(micros / MICROS_PER_USD).toFixed(4)}`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// A readable name for one priced step.
export function lineLabel(item) {
  switch (item.action) {
    case "brand_kit.enrich":
      return "Read your website and build the brand profile";
    case "prompts.add":
    case "prompts.generate":
      return `Write ${plural(item.quantity, "prompt")}`;
    case "runs.start":
      return `Ask ${plural(item.prompts, "prompt")} on ${plural(item.engines?.length ?? 0, "engine")}`;
    case "runs.keep":
      return `Keep the answers of your latest run (${plural(item.quantity, "row")})`;
    case "page_audits.create":
      return "Audit one page";
    case "crawl_insights.create":
      return "Scan the whole site";
    case "content_ideas.recommendations":
    case "recommendations.content.generate":
      return "Write content recommendations";
    default:
      return item.action;
  }
}

// What the API really charges per unit, from its price list, where its own estimate has come back lower.
// The quote shown to a person is never below this, so "confirm the exact amount" stays true.
const PRICE_FLOORS = { "prompts.generate": 30_000 };

// Returns a copy of the estimate (`data`) with each step raised to its documented price if the
// estimate was lower, and the total (and whether the balance covers it) recomputed.
export function applyPriceFloors(data) {
  const items = (data.items ?? []).map((item) => {
    const unit = PRICE_FLOORS[item.action];
    const floor = unit === undefined ? 0 : unit * (item.quantity ?? 1);
    return floor > item.cost_micros ? { ...item, unit_micros: unit, cost_micros: floor } : item;
  });
  const total = items.reduce((sum, item) => sum + item.cost_micros, 0);
  const raised = total > data.total_micros;
  return raised ? { ...data, items, total_micros: total, enough: data.enough === true && total <= data.available_micros } : data;
}

// Turn the estimate response (`data`) into what the page shows. `capRemainingMicros` is what the
// daily spend limit still allows; a plan above it cannot run.
export function summarizeQuote(rawData, capRemainingMicros = Infinity) {
  const data = applyPriceFloors(rawData);
  const lines = (data.items ?? []).map((item) => ({ label: lineLabel(item), micros: item.cost_micros }));
  const totalMicros = data.total_micros;
  const capped = totalMicros > capRemainingMicros;
  return {
    lines,
    totalMicros,
    availableMicros: data.available_micros,
    capRemainingMicros: Number.isFinite(capRemainingMicros) ? capRemainingMicros : null,
    capped,
    enough: data.enough === true && !capped,
  };
}

export class CostGateError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "CostGateError";
    this.code = code;
  }
}

// The only way to start spending: the plan must exist, the amount confirmed must equal the quoted
// total, and neither the balance nor the daily limit may be exceeded.
export function assertConfirmed(plan, confirmedMicros) {
  if (!plan) throw new CostGateError("This quote has expired or was already used. Check the cost again.", "PLAN_NOT_FOUND");
  if (plan.quote.capped) {
    throw new CostGateError("This would go over today's spending limit. Try a smaller plan, or try again tomorrow.", "DAILY_LIMIT");
  }
  if (!plan.quote.enough) {
    throw new CostGateError("The balance does not cover this plan. Add credit, or choose a smaller plan.", "INSUFFICIENT_BALANCE");
  }
  if (confirmedMicros !== plan.quote.totalMicros) {
    throw new CostGateError("The confirmed amount does not match the quote. Check the cost again.", "QUOTE_MISMATCH");
  }
}
