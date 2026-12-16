// Brand logos. The public MoltMentions API has no logo endpoint (only its MCP tool get_brand_logos does,
// and that tool reads Google's favicon service), so Sightline does the same lookup on its own server.
// The browser only ever asks this server for /api/logo, which keeps the page's CSP closed to other sites.
const FAVICON_URL = "https://t1.gstatic.com/faviconV2";
const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const DAY_MS = 24 * 60 * 60 * 1000;

// A real public domain: dotted labels, a letter-only last label. No IPs, ports, paths, credentials or "localhost".
const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const DOMAIN_RE = new RegExp(`^(?:${LABEL}\\.)+[a-z]{2,63}$`, "i");

export const isLogoDomain = (value) => typeof value === "string" && value.length <= 253 && DOMAIN_RE.test(value);

const isSmallPng = (buffer, maxBytes) =>
  buffer.length > PNG_SIGNATURE.length && buffer.length <= maxBytes && buffer.subarray(0, 8).equals(PNG_SIGNATURE);

export function createLogoService({
  fetchImpl = fetch,
  now = Date.now,
  hitTtlMs = DAY_MS,
  missTtlMs = 10 * 60 * 1000,
  timeoutMs = 4000,
  maxBytes = 100 * 1024,
  maxEntries = 200,
} = {}) {
  const cache = new Map(); // domain -> { value: {type, body} | null, expires }
  const pending = new Map(); // domain -> Promise, so one page of brands makes one request per domain

  async function lookup(domain) {
    try {
      const url = `${FAVICON_URL}?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=64&url=${encodeURIComponent(`https://${domain}`)}`;
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok || !String(res.headers.get("content-type") ?? "").toLowerCase().startsWith("image/png")) return null;
      const declared = Number(res.headers.get("content-length"));
      if (declared > maxBytes) return null;
      const body = Buffer.from(await res.arrayBuffer());
      return isSmallPng(body, maxBytes) ? { type: "image/png", body } : null;
    } catch {
      // Offline, slow or blocked: the page falls back to the brand's initial, and we try again after missTtlMs.
      return null;
    }
  }

  function remember(domain, value) {
    cache.delete(domain);
    cache.set(domain, { value, expires: now() + (value ? hitTtlMs : missTtlMs) });
    while (cache.size > maxEntries) cache.delete(cache.keys().next().value);
  }

  return {
    size: () => cache.size,
    async get(input) {
      if (!isLogoDomain(input)) return null;
      const domain = input.toLowerCase();
      const hit = cache.get(domain);
      if (hit && hit.expires > now()) return hit.value;
      if (!pending.has(domain)) {
        pending.set(domain, lookup(domain).then((value) => (remember(domain, value), value)).finally(() => pending.delete(domain)));
      }
      return pending.get(domain);
    },
  };
}
