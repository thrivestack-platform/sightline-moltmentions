// Small client for the MoltMentions public API. No dependencies: uses Node's fetch.
import { randomUUID } from "node:crypto";

export const DEFAULT_BASE_URL = "https://api.moltmentions.dev";

export class ApiError extends Error {
  constructor({ status, name, description, solution, requestId, retryAfterSec }) {
    super(description || name || `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.code = name || "UNKNOWN_ERROR";
    this.description = description || "";
    this.solution = solution || "";
    this.requestId = requestId || "";
    this.retryAfterSec = retryAfterSec;
  }
}

// The API reports errors in two shapes. Calls that reach a service carry name, description and
// solution. Calls stopped at the front door (bad key, too many requests) carry code and message.
// Read both, so the person always sees what the API actually said.
async function toApiError(response) {
  let body = {};
  try {
    body = await response.json();
  } catch {
    // Not JSON: keep the status only.
  }
  const e = body.error ?? body;
  const retryAfter = Number(e.details?.retry_after_sec ?? response.headers.get("retry-after"));
  return new ApiError({
    status: response.status,
    name: e.name ?? e.code,
    description: e.description ?? e.message,
    solution: e.solution,
    requestId: body.meta?.request_id ?? response.headers.get("x-request-id"),
    retryAfterSec: Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter : undefined,
  });
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The API allows 10 read calls a second with bursts of 20. Stay well under that on purpose: a burst
// of 10, then 8 a second, which leaves room for page reloads that land while the API's own count is
// still draining. A page that needs many reads then slows down a little instead of being refused.
export function createLimiter({ capacity = 10, perSecond = 8, now = Date.now, sleep = defaultSleep } = {}) {
  let tokens = capacity;
  let last = now();
  async function take() {
    for (;;) {
      const t = now();
      tokens = Math.min(capacity, tokens + ((t - last) * perSecond) / 1000);
      last = t;
      if (tokens >= 1) {
        tokens -= 1;
        return;
      }
      await sleep(Math.ceil(((1 - tokens) * 1000) / perSecond));
    }
  }
  return { take };
}

const MAX_RETRIES = 3;
const MAX_WAIT_MS = 10_000;

export function createClient({ apiKey, baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch, timeoutMs = 30_000, sleep = defaultSleep, limiter = createLimiter({ sleep }) }) {
  if (!apiKey) throw new Error("createClient needs an apiKey");

  async function call(method, path, { query, body, idempotent, timeoutMs: callTimeoutMs } = {}) {
    const url = new URL(path, baseUrl);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    }
    const headers = { Authorization: `Bearer ${apiKey}`, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    // Calls that start billed work carry an idempotency key, so a retry never pays twice.
    if (idempotent) headers["Idempotency-Key"] = randomUUID();

    // A 429 means the API refused the call before doing anything, so trying again is safe. The headers
    // (and so the idempotency key) are built once, which means a retried paid call is never paid twice.
    for (let attempt = 0; ; attempt += 1) {
      await limiter.take();
      let response;
      try {
        response = await fetchImpl(url, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(callTimeoutMs ?? timeoutMs),
        });
      } catch (cause) {
        const timedOut = cause?.name === "TimeoutError" || cause?.name === "AbortError";
        throw new ApiError({
          status: 0,
          name: timedOut ? "REQUEST_TIMEOUT" : "NETWORK_ERROR",
          description: timedOut ? "The API did not answer in time." : `Could not reach ${new URL(baseUrl).host}.`,
          solution: "Check the connection and MOLTMENTIONS_API_URL, then try again.",
        });
      }
      if (response.ok) return response.json();
      const error = await toApiError(response);
      if (response.status !== 429 || attempt >= MAX_RETRIES) throw error;
      await sleep(Math.min(Math.max((error.retryAfterSec ?? 1) * 1000, 100), MAX_WAIT_MS));
    }
  }

  return {
    get: (path, query) => call("GET", path, { query }),
    post: (path, body, options = {}) => call("POST", path, { body, ...options }),
    put: (path, body, options = {}) => call("PUT", path, { body, ...options }),
    patch: (path, body) => call("PATCH", path, { body }),
    del: (path, query) => call("DELETE", path, { query }),
  };
}
