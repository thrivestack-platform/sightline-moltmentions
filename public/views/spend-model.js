// The recommendation steps are labelled Technical (site checks) or Content (what to publish), as in the template.
const KINDS = { "crawl_insights.create": "Technical", "page_audits.create": "Technical", "content_ideas.recommendations": "Content", "recommendations.content.generate": "Content" };

// Groups the wallet's charges by what they paid for, biggest first. Pure, so it is tested without a page.
export function spendByStep(transactions, names = {}) {
  const groups = new Map();
  for (const t of transactions ?? []) {
    const micros = Math.abs(t.micros ?? 0);
    if (!micros) continue;
    const g = groups.get(t.action) ?? { action: t.action, kind: KINDS[t.action] ?? "", name: names[t.action] ?? t.action, micros: 0, count: 0 };
    groups.set(t.action, { ...g, micros: g.micros + micros, count: g.count + 1 });
  }
  return [...groups.values()].sort((a, b) => b.micros - a.micros);
}
