export async function pingIndexNow(params: { host: string; key: string; keyLocation: string; urlList: string[] }) {
  if (!params.urlList.length) return { ok: true, skipped: true };
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: params.host, key: params.key, keyLocation: params.keyLocation, urlList: params.urlList.slice(0, 100) }),
    });
    return { ok: res.ok, status: res.status };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "IndexNow error" }; }
}
