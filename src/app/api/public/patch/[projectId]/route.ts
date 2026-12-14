import { NextResponse, connection } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { normalizePathname } from "@/lib/connectors/types";
export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  await connection();
  const { projectId } = await params;
  const url = new URL(req.url);
  const reqPath = normalizePathname(url.searchParams.get("path") || "/");
  const { data: logs } = await getSupabaseAdmin().from("change_logs").select("target_url, change_type, new_state, applied_at").eq("project_id", projectId).eq("status", "applied").in("change_type", ["meta_tags", "json_ld"]).order("applied_at", { ascending: false }).limit(50);
  const matched = (logs ?? []).filter((l) => normalizePathname(l.target_url) === reqPath);
  return NextResponse.json({ projectId, path: reqPath, patches: matched }, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" } });
}
