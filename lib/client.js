// Small client for the MoltMentions public API. No dependencies: uses Node's fetch.
import { randomUUID } from "node:crypto";

export const DEFAULT_BASE_URL = "https://api.moltmentions.dev";

export class ApiError extends Error {
  constructor({ status, name, description, solution, requestId }) {
    super(description || name || `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.code = name || "UNKNOWN_ERROR";
    this.description = description || "";
    this.solution = solution || "";
    this.requestId = requestId || "";
  }
}

// Errors from the API carry name, description and solution (no `message` field).
async function toApiError(response) {
  let body = {};
  try {
    body = await response.json();
  } catch {
    // Not JSON: keep the status only.
  }
  const e = body.error ?? body;
  return new ApiError({
    status: response.status,
    name: e.name,
    description: e.description,
    solution: e.solution,
    requestId: body.meta?.request_id ?? response.headers.get("x-request-id"),
  });
}

export function createClient({ apiKey, baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch, timeoutMs = 30_000 }) {
  if (!apiKey) throw new Error("createClient needs an apiKey");

  async function call(method, path, { query, body, idempotent } = {}) {
    const url = new URL(path, baseUrl);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    }
    const headers = { Authorization: `Bearer ${apiKey}`, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    // Calls that start billed work carry an idempotency key, so a retry never pays twice.
    if (idempotent) headers["Idempotency-Key"] = randomUUID();

    let response;
    try {
      response = await fetchImpl(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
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
    if (!response.ok) throw await toApiError(response);
    return response.json();
  }

  return {
    get: (path, query) => call("GET", path, { query }),
    post: (path, body, options = {}) => call("POST", path, { body, ...options }),
    put: (path, body) => call("PUT", path, { body }),
    patch: (path, body) => call("PATCH", path, { body }),
    del: (path, query) => call("DELETE", path, { query }),
  };
}
