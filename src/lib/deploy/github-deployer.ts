export interface RepoFile { path: string; content: string; }
async function ghFetch(endpoint: string, token: string, method = "GET", body?: unknown) {
  const res = await fetch(`https://api.github.com${endpoint}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "AutoSEO-Manager", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}
export async function listRepoHtmlPaths(owner: string, repo: string, branch = "main"): Promise<string[]> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return ["/"];
  const ref = await ghFetch(`/repos/${owner}/${repo}/git/ref/heads/${branch}`, token);
  if (!ref.ok || !ref.json.object?.sha) return ["/"];
  const tree = await ghFetch(`/repos/${owner}/${repo}/git/trees/${ref.json.object.sha}`, token);
  const entries = Array.isArray(tree.json.tree) ? (tree.json.tree as Array<{ path: string }>) : [];
  const paths = entries.map((e) => e.path).filter((p) => p.endsWith(".html")).map((p) => (p === "index.html" ? "/" : `/${p.replace(/\.html$/, "")}`));
  return paths.length ? Array.from(new Set(paths)) : ["/"];
}
export async function commitFilesToExistingRepo(params: { owner: string; repo: string; branch?: string; files: RepoFile[]; commitMessage: string }) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is not configured in Vercel.");
  const branch = params.branch || "main";
  const refRes = await ghFetch(`/repos/${params.owner}/${params.repo}/git/ref/heads/${branch}`, token);
  if (!refRes.ok || !refRes.json.object?.sha) throw new Error("Could not read branch ref");
  const baseSha = String(refRes.json.object.sha);
  const commitObj = await ghFetch(`/repos/${params.owner}/${params.repo}/git/commits/${baseSha}`, token);
  const baseTreeSha = String(commitObj.json.tree?.sha || "");
  const treeItems: Array<{ path: string; mode: string; type: string; sha: string }> = [];
  for (const f of params.files) {
    const blob = await ghFetch(`/repos/${params.owner}/${params.repo}/git/blobs`, token, "POST", { content: f.content, encoding: "utf-8" });
    if (!blob.ok) throw new Error(`Blob failed for ${f.path}`);
    treeItems.push({ path: f.path, mode: "100644", type: "blob", sha: String(blob.json.sha) });
  }
  const tree = await ghFetch(`/repos/${params.owner}/${params.repo}/git/trees`, token, "POST", { base_tree: baseTreeSha, tree: treeItems });
  if (!tree.ok) throw new Error("Git tree create failed");
  const newCommit = await ghFetch(`/repos/${params.owner}/${params.repo}/git/commits`, token, "POST", { message: params.commitMessage, tree: String(tree.json.sha), parents: [baseSha] });
  if (!newCommit.ok) throw new Error("Git commit failed");
  const upd = await ghFetch(`/repos/${params.owner}/${params.repo}/git/refs/heads/${branch}`, token, "PATCH", { sha: String(newCommit.json.sha) });
  if (!upd.ok) throw new Error("Git ref update failed");
  return { commitSha: String(newCommit.json.sha) };
}
export async function deploySiteToGitHubRepo(params: { repoSlug: string; description: string; files: RepoFile[]; commitMessage: string }) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is not configured in Vercel Environment Variables.");
  const me = await ghFetch("/user", token);
  if (!me.ok || !me.json.login) throw new Error("Invalid GITHUB_TOKEN");
  const owner = String(me.json.login);
  const cleanSlug = params.repoSlug.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "autoseo-site";
  let createdNew = false;
  const createRes = await ghFetch("/user/repos", token, "POST", { name: cleanSlug, description: params.description.slice(0, 200), private: false, auto_init: true });
  if (createRes.ok) { createdNew = true; await new Promise((r) => setTimeout(r, 1500)); }
  else if (createRes.status !== 422) { throw new Error(createRes.json.message || `GitHub repo create HTTP ${createRes.status}`); }
  await commitFilesToExistingRepo({ owner, repo: cleanSlug, branch: "main", files: params.files, commitMessage: params.commitMessage });
  return { owner, repo: cleanSlug, createdNew, repoUrl: `https://github.com/${owner}/${cleanSlug}`, vercelImportUrl: `https://vercel.com/new/clone?repository-url=https://github.com/${owner}/${cleanSlug}` };
}
