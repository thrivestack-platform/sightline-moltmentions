// Turn any error into a message a person can act on.
import { ApiError } from "./client.js";
import { CostGateError } from "./cost.js";

export class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = "InputError";
  }
}

const KNOWN = {
  MISSING_API_KEY: "Sightline has no API key. Ask the person who runs this app to set MOLTMENTIONS_API_KEY.",
  INVALID_API_KEY: "Sightline's API key was not accepted. Ask the person who runs this app to check MOLTMENTIONS_API_KEY.",
  RATE_LIMITED: "The API is busy right now (too many requests at once). Wait a few seconds and try again.",
  API_KEY_EXPIRED: "Sightline's API key has expired. Ask the person who runs this app to create a new one.",
  API_KEY_REVOKED: "Sightline's API key was revoked. Ask the person who runs this app to create a new one.",
  ACCOUNT_SUSPENDED: "The MoltMentions account behind this app is suspended.",
  INVALID_URL: "That page address is not valid. Use a full https:// address.",
  URL_UNREACHABLE: "The page could not be reached. Check that it is public and loads in a browser.",
  NO_ACTIVE_PROMPTS: "There are no prompts to ask yet. Add some on the Prompts page first.",
  RUN_IN_PROGRESS: "A check is already running for this brand. Wait for it to finish.",
  INSUFFICIENT_BALANCE: "The balance is too low for this. Add credit in the MoltMentions dashboard.",
  BRAND_EXISTS: "That brand already exists.",
  entitlement_exhausted: "The plan's prompt limit has been reached. Remove a prompt or upgrade the plan.",
  concurrency_limited: "The API is busy with another paid action. Nothing was charged. Wait a moment and try again.",
};

export function describeError(error) {
  if (error instanceof InputError) return { status: 400, code: "INVALID_REQUEST", message: error.message };
  if (error instanceof CostGateError) return { status: 409, code: error.code, message: error.message };
  if (error instanceof ApiError) {
    const detail = [error.description, error.solution].filter(Boolean).join(" ");
    const message = KNOWN[error.code] ?? (error.status === 402 ? KNOWN.INSUFFICIENT_BALANCE : detail);
    return {
      status: error.status >= 400 && error.status < 600 ? error.status : 502,
      code: error.code,
      message: message || "The MoltMentions API returned an error.",
      requestId: error.requestId || undefined,
    };
  }
  return { status: 500, code: "UNEXPECTED_ERROR", message: "Something went wrong in the app. See the server log." };
}
