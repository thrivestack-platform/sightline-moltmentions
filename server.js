// Sightline server. It holds the MoltMentions API key (from .env), calls the API for the browser,
// and makes sure nothing is spent without a quote, a confirmed amount and room under the daily limit.
import http from "node:http";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient, DEFAULT_BASE_URL } from "./lib/client.js";
import { CostGateError, assertConfirmed } from "./lib/cost.js";
import { InputError, describeError } from "./lib/errors.js";
import { createJobStore, createPlanStore } from "./lib/jobs.js";
import { createLogoService, isLogoDomain } from "./lib/logos.js";
import { ENGINES, createPlanner, normalizeDomain } from "./lib/plans.js";
import * as reads from "./lib/reads.js";
import { report } from "./lib/report.js";
import { createSpendTracker } from "./lib/spend.js";
import { createMockApi } from "./mock/mock-api.js";

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const MAX_BODY_BYTES = 16 * 1024;
// Only these files are served, so nothing else in the project can leak.
const STATIC = [
  [/^\/$/, "index.html", "text/html; charset=utf-8"],
  [/^\/(app|ui|routes|chrome)\.js$/, null, "text/javascript; charset=utf-8"],
  [/^\/views\/[a-z-]+\.js$/, null, "text/javascript; charset=utf-8"],
  [/^\/style\.css$/, null, "text/css; charset=utf-8"],
];
const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};
const KIT_FIELDS = [
  "description", "value_offering", "industry", "hq_country_code", "occupation", "business_model", "language", "competitors",
  "ai_topics", "customer_segments", "products_and_services", "target_markets", "brand_identity", "engines",
];

const sendJson = (res, status, payload) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS });
  res.end(JSON.stringify(payload));
};
const ok = (res, data, status = 200) => sendJson(res, status, { data });

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new InputError("The request is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new InputError("Send a valid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

function cleanKit(body) {
  const fields = {};
  for (const key of KIT_FIELDS) {
    const v = body[key];
    if (v === undefined) continue;
    const text = (s) => String(s).trim().slice(0, 600);
    if (Array.isArray(v)) fields[key] = v.map(text).filter(Boolean).slice(0, 30);
    else if (typeof v === "string") fields[key] = text(v);
    else throw new InputError(`${key} must be text or a list of text.`);
  }
  if (!Object.keys(fields).length) throw new InputError("Nothing to save.");
  return fields;
}

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// Blocks DNS rebinding (a hostile site pointing its own name at this machine) and cross-site writes:
// the Host must be a known name, and a browser Origin on a write must be this same site.
function guardRequest(req, allowedHosts) {
  const host = String(req.headers.host ?? "").toLowerCase();
  const hostname = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  if (!allowedHosts.includes(hostname)) throw new GuardError("This address is not allowed.");
  if (["GET", "HEAD"].includes(req.method)) return;
  const origin = req.headers.origin;
  if (origin && new URL(origin).host.toLowerCase() !== host) throw new GuardError("Requests from other sites are not allowed.");
  if (!String(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
    throw new GuardError("Send application/json.");
  }
}
class GuardError extends Error {}

export function createApp({ client, mock = false, spend, planner, logos = createLogoService(), pollMs = 3000, allowedHosts = LOOPBACK_HOSTS }) {
  const plans = createPlanStore();
  const jobs = createJobStore();
  const brand = (url) => normalizeDomain(url.searchParams.get("brand"));
  void pollMs;

  async function route(req, res, url) {
    const { pathname } = url;
    const method = req.method;
    const seg = pathname.split("/").filter(Boolean); // ["api", ...]

    if (seg[0] === "api") {
      if (method === "GET" && pathname === "/api/logo") {
        const domain = url.searchParams.get("domain") ?? "";
        if (!isLogoDomain(domain)) throw new InputError("Give a domain such as stripe.com.");
        const logo = await logos.get(domain);
        if (!logo) return sendJson(res, 404, { error: { name: "NO_LOGO", description: "No logo for that domain." } });
        res.writeHead(200, { "Content-Type": logo.type, "Cache-Control": "public, max-age=86400", ...SECURITY_HEADERS });
        return res.end(logo.body);
      }
      if (method === "GET" && pathname === "/api/bootstrap") {
        const [brands, availableMicros] = await Promise.all([reads.listBrands(client), reads.balance(client)]);
        return ok(res, { mock, engines: ENGINES, cap: { capMicros: spend.capMicros, spentMicros: spend.spentMicros() }, availableMicros, brands });
      }
      if (method === "POST" && pathname === "/api/brands") {
        const body = await readJson(req);
        const domain = normalizeDomain(body.domain);
        const name = String(body.name ?? "").trim().slice(0, 80) || domain;
        const created = await client.post("/v1/account/brands", { brand_domain: domain, name });
        return ok(res, { id: created.data.id, domain: created.data.brand_domain, name: created.data.name }, 201);
      }
      if (seg[1] === "brands" && seg[2] && method === "PATCH") {
        const body = await readJson(req);
        const name = String(body.name ?? "").trim().slice(0, 80);
        if (!name) throw new InputError("Enter a name.");
        await client.patch(`/v1/account/brands/${encodeURIComponent(seg[2])}`, { name });
        return ok(res, { id: seg[2], name });
      }
      if (seg[1] === "brands" && seg[2] && method === "DELETE") {
        await client.del(`/v1/account/brands/${encodeURIComponent(seg[2])}`);
        return ok(res, { id: seg[2], deleted: true });
      }
      if (method === "GET" && pathname === "/api/status") return ok(res, await reads.brandStatus(client, brand(url)));
      if (method === "GET" && pathname === "/api/kit") return ok(res, await reads.getKit(client, brand(url)));
      if (method === "PUT" && pathname === "/api/kit") {
        const body = await readJson(req);
        const saved = await client.put("/v1/answers/brand_kit", { brand_domain: normalizeDomain(body.brand), ...cleanKit(body) });
        return ok(res, saved.data);
      }
      if (method === "GET" && pathname === "/api/overview") return ok(res, await reads.overview(client, brand(url)));
      if (method === "GET" && pathname === "/api/report") return ok(res, await report(client, brand(url)));
      if (method === "GET" && pathname === "/api/prompts") return ok(res, await reads.listPrompts(client, brand(url)));
      if (seg[1] === "prompts" && seg[2] && seg[3] === "answers" && method === "GET") {
        return ok(res, await reads.promptAnswers(client, brand(url), seg[2]));
      }
      if (seg[1] === "prompts" && seg[2] && method === "DELETE") {
        await client.del("/v1/answers/prompts", { brand_domain: brand(url), ids: seg[2] });
        return ok(res, { id: seg[2], deleted: true });
      }
      if (method === "GET" && pathname === "/api/competitors") return ok(res, await reads.competitors(client, brand(url)));
      if (method === "GET" && pathname === "/api/sources") {
        const cls = url.searchParams.get("class");
        return ok(res, await reads.sources(client, brand(url), ["owned", "earned"].includes(cls) ? cls : undefined));
      }
      if (method === "GET" && pathname === "/api/recommendations") return ok(res, await reads.recommendations(client, brand(url)));
      if (seg[1] === "audit" && seg[2] && seg[3] && method === "GET") {
        return ok(res, await reads.auditDetail(client, seg[2] === "crawl" ? "crawl" : "page", seg[3]));
      }
      if (method === "GET" && pathname === "/api/spend") {
        return ok(res, { ...(await reads.spendOverview(client)), cap: { capMicros: spend.capMicros, spentMicros: spend.spentMicros() } });
      }

      if (method === "POST" && pathname === "/api/plan") {
        const body = await readJson(req);
        const { kind, params, quote } = await planner.quote(String(body.kind ?? ""), body);
        const saved = plans.save({ kind, params, quote });
        return ok(res, { planId: saved.id, kind, quote });
      }
      if (method === "POST" && pathname === "/api/run") {
        const body = await readJson(req);
        const plan = plans.take(String(body.planId ?? ""));
        assertConfirmed(plan, body.confirmedMicros);
        if (plan.quote.totalMicros > spend.remainingMicros()) {
          throw new CostGateError("This would go over today's spending limit. Try a smaller plan, or try again tomorrow.", "DAILY_LIMIT");
        }
        if (jobs.isBusy()) throw new CostGateError("Another paid action is running. Wait for it to finish, then try again.", "BUSY");
        return ok(res, { jobId: jobs.start((report) => planner.execute(plan, report)) }, 202);
      }
      if (seg[1] === "jobs" && seg[2] && method === "GET") {
        const job = jobs.get(seg[2]);
        if (!job) return sendJson(res, 404, { error: { code: "JOB_NOT_FOUND", message: "That job does not exist." } });
        return ok(res, { status: job.status, steps: job.steps, result: job.result, error: job.error ? describeError(job.error) : null });
      }
      return sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Not found." } });
    }

    const file = method === "GET" ? STATIC.find(([re]) => re.test(pathname)) : undefined;
    if (file) {
      const rel = file[1] ?? pathname.slice(1);
      const body = await readFile(path.join(PUBLIC_DIR, rel));
      res.writeHead(200, { "Content-Type": file[2], "Cache-Control": "no-cache", ...SECURITY_HEADERS });
      return res.end(body);
    }
    return sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Not found." } });
  }

  return async (req, res) => {
    try {
      guardRequest(req, allowedHosts);
      await route(req, res, new URL(req.url, "http://localhost"));
    } catch (error) {
      if (error instanceof GuardError) return sendJson(res, 403, { error: { code: "FORBIDDEN", message: error.message } });
      const described = describeError(error);
      if (described.code === "UNEXPECTED_ERROR" || described.status === 0) process.stderr.write(`${error.stack ?? error}\n`);
      const { status, ...rest } = described;
      return sendJson(res, status, { error: rest });
    }
  };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  if (Number(process.versions.node.split(".")[0]) < 20) {
    process.stderr.write(`Sightline needs Node 20 or newer. You have ${process.versions.node}.\n`);
    process.exitCode = 1;
    return;
  }
  if (env === process.env) {
    try {
      process.loadEnvFile?.();
    } catch {
      // No .env file: the key can still come from the shell.
    }
  }
  const mock = argv.includes("--mock");
  let apiKey = env.MOLTMENTIONS_API_KEY;
  let baseUrl = env.MOLTMENTIONS_API_URL || DEFAULT_BASE_URL;
  if (mock) {
    apiKey = "mock-key";
    baseUrl = await createMockApi({ seed: !argv.includes("--empty") }).start();
  } else if (!apiKey) {
    process.stderr.write(
      "MOLTMENTIONS_API_KEY is not set.\n" +
        "Copy .env.example to .env and put the key of the Sightline MoltMentions account in it.\n" +
        "Or try the app with a fake API, no key and no cost: npm run demo\n",
    );
    process.exitCode = 1;
    return;
  }
  const capUsd = Number(env.DAILY_SPEND_CAP_USD ?? 5);
  const spend = createSpendTracker({ capMicros: Math.round((Number.isFinite(capUsd) ? capUsd : 5) * 1_000_000) });
  const client = createClient({ apiKey, baseUrl });
  const planner = createPlanner({ client, spend, pollMs: mock ? 300 : 3000 });
  const port = Number(env.PORT) || 3100;
  const host = env.HOST || "127.0.0.1";
  const extraHosts = String(env.ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!mock && !LOOPBACK_HOSTS.includes(host) && host !== "localhost") {
    // The live app spends real money and has no sign-in, so it must not be reachable from other machines.
    process.stderr.write("Sightline has no sign-in. The live app only listens on this computer (HOST=127.0.0.1). Use demo mode for a public copy.\n");
    process.exitCode = 1;
    return;
  }
  const server = http.createServer(createApp({ client, mock, spend, planner, allowedHosts: [...LOOPBACK_HOSTS, ...extraHosts] }));
  server.on("error", (error) => {
    process.stderr.write(`${error.code === "EADDRINUSE" ? `Port ${port} is already in use. Set PORT to another number.` : error.message}\n`);
    process.exitCode = 1;
  });
  server.listen(port, host, () => process.stdout.write(`Sightline ${mock ? "(demo, fake API, no cost) " : ""}is running at http://${host}:${port}\n`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
