// In-memory stores for quoted plans and running jobs. Fine for a sample app; a real product
// would keep these in a database. Entries are replaced, never mutated.
import { randomUUID } from "node:crypto";

const PLAN_TTL_MS = 15 * 60 * 1000;

export function createPlanStore({ now = () => Date.now() } = {}) {
  const plans = new Map();
  return {
    save(plan) {
      const id = randomUUID();
      plans.set(id, { ...plan, id, createdAt: now() });
      return plans.get(id);
    },
    // A plan can be started once, and only while its quote is fresh.
    take(id) {
      const plan = plans.get(id);
      plans.delete(id);
      if (!plan || now() - plan.createdAt > PLAN_TTL_MS) return undefined;
      return plan;
    },
  };
}

export function createJobStore() {
  const jobs = new Map();
  const update = (id, patch) => jobs.set(id, { ...jobs.get(id), ...patch });
  let running = 0;

  return {
    get: (id) => jobs.get(id),
    // Paid calls run one at a time: the key allows only a few at once.
    isBusy: () => running > 0,
    start(work, { onDone } = {}) {
      const id = randomUUID();
      jobs.set(id, { id, status: "running", steps: [], result: null, error: null });
      running += 1;
      const report = (name, state, detail = "") => {
        const current = jobs.get(id);
        const exists = current.steps.some((s) => s.name === name);
        const steps = exists
          ? current.steps.map((s) => (s.name === name ? { name, state, detail } : s))
          : [...current.steps, { name, state, detail }];
        update(id, { steps });
      };
      work(report)
        .then((result) => {
          update(id, { status: "done", result });
          onDone?.(result);
        })
        .catch((error) => update(id, { status: "failed", error }))
        .finally(() => {
          running -= 1;
        });
      return id;
    },
  };
}
