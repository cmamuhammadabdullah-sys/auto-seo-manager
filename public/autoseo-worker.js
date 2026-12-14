// AutoSEO 16-Shard Cloudflare Edge Worker (Free Tier + 60s Cache + AdSense /ads.txt)
const SHARD_CACHE = (globalThis.__autoseoShardCache ||= new Map());
const CACHE_TTL_MS = 60000;
function normalizePathname(rawPathname) {
  let path = (rawPathname || "/").split("?")[0].split("#")[0].toLowerCase();
  if (!path.startsWith("/")) path = "/" + path;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
}
async function computeShardId(normalizedPath) {
  const bytes = new TextEncoder().encode(normalizedPath);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const firstByte = new Uint8Array(digest)[0];
  return ((firstByte >> 4) & 0x0f).toString(16);
}
async function verifyHmac(request, secret, rawBody) {
  const ts = request.headers.get("X-AutoSEO-Timestamp") || "";
  const sig = request.headers.get("X-AutoSEO-Signature") || "";
  if (!ts || !sig || Math.abs(Date.now() - Number(ts)) > 300000) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${rawBody}`));
  const expected = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return sig === expected;
}
async function getCachedJson(env, kvKey) {
  const cached = SHARD_CACHE.get(kvKey);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  const data = (await env.AUTOSEO_KV.get(kvKey, "json")) || {};
  SHARD_CACHE.set(kvKey, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}
function escAttr(v) { return String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const siteId = env.SITE_ID || "default";
    if (url.pathname.startsWith("/__autoseo/")) {
      const rawBody = request.method === "PUT" ? await request.text() : "";
      const valid = await verifyHmac(request, env.AUTOSEO_SECRET || "", rawBody);
      if (!valid) return new Response(JSON.stringify({ error: "Invalid signature" }), { status: 401 });
      if (url.pathname === "/__autoseo/health") return new Response(JSON.stringify({ ok: true, mode: "16-shard-kv-adsense", cacheTtlSec: 60 }), { headers: { "Content-Type": "application/json" } });
      if (url.pathname === "/__autoseo/shards" && request.method === "GET") {
        const shard = url.searchParams.get("shard") || "0";
        const patches = (await env.AUTOSEO_KV.get(`site:${siteId}:shard:${shard}`, "json")) || {};
        return new Response(JSON.stringify({ shard, patches }), { headers: { "Content-Type": "application/json" } });
      }
      if (url.pathname === "/__autoseo/shards" && request.method === "PUT") {
        const body = JSON.parse(rawBody || "{}");
        const kvKey = `site:${siteId}:shard:${body.shard}`;
        await env.AUTOSEO_KV.put(kvKey, JSON.stringify(body.patches || {}));
        SHARD_CACHE.delete(kvKey);
        return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
      }
      if (url.pathname === "/__autoseo/config" && request.method === "PUT") {
        const body = JSON.parse(rawBody || "{}");
        const cfgKey = `site:${siteId}:config`;
        await env.AUTOSEO_KV.put(cfgKey, JSON.stringify({ adsTxt: body.adsTxt || "", adsenseClientId: body.adsenseClientId || "" }));
        SHARD_CACHE.delete(cfgKey);
        return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
      }
    }
    const siteCfg = await getCachedJson(env, `site:${siteId}:config`);
    if (url.pathname === "/ads.txt" && siteCfg.adsTxt) {
      return new Response(siteCfg.adsTxt, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    const originRes = await fetch(request);
    const ct = originRes.headers.get("content-type") || "";
    if (!ct.includes("text/html")) return originRes;
    const normPath = normalizePathname(url.pathname);
    const shardId = await computeShardId(normPath);
    const shardMap = await getCachedJson(env, `site:${siteId}:shard:${shardId}`);
    const patch = shardMap[normPath] || {};
    if (!shardMap[normPath] && !siteCfg.adsenseClientId) return originRes;
    let foundTitle = false; let foundDesc = false; let foundCanon = false;
    const rewriter = new HTMLRewriter()
      .on("title", { element(el) { if (patch.title) { foundTitle = true; el.setInnerContent(patch.title); } } })
      .on("meta[name=description]", { element(el) { if (patch.metaDescription) { foundDesc = true; el.setAttribute("content", patch.metaDescription); } } })
      .on("link[rel=canonical]", { element(el) { if (patch.canonicalUrl) { foundCanon = true; el.setAttribute("href", patch.canonicalUrl); } } })
      .on("head", { element(el) { el.onEndTag((end) => {
        let extra = "";
        if (patch.title && !foundTitle) extra += `<title>${escAttr(patch.title)}</title>`;
        if (patch.metaDescription && !foundDesc) extra += `<meta name="description" content="${escAttr(patch.metaDescription)}">`;
        if (patch.canonicalUrl && !foundCanon) extra += `<link rel="canonical" href="${escAttr(patch.canonicalUrl)}">`;
        if (patch.jsonLd) extra += `<script type="application/ld+json" data-autoseo="1">${JSON.stringify(patch.jsonLd)}</script>`;
        if (siteCfg.adsenseClientId) extra += `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${escAttr(siteCfg.adsenseClientId)}" crossorigin="anonymous"></script>`;
        if (extra) end.before(extra, { html: true });
      }); } });
    return rewriter.transform(originRes);
  }
};
