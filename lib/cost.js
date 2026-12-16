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
      return `Write ${plural(item.quantity, "prompt")}`;
    case "runs.start":
      return `Ask ${plural(item.prompts, "prompt")} on ${plural(item.engines?.length ?? 0, "engine")}`;
    case "page_audits.create":
      return "Audit one page";
    case "crawl_insights.create":
      return "Scan the whole site";
    case "content_ideas.recommendations":
      return "Write content recommendations";
    default:
      return item.action;
  }
}

// Turn the estimate response (`data`) into what the page shows. `capRemainingMicros` is what the
// daily spend limit still allows; a plan above it cannot run.
export function summarizeQuote(data, capRemainingMicros = Infinity) {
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
