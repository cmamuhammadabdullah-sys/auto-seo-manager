import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = getSupabaseAdmin();
  const [{ data: pages }, { data: recs }, { data: logs }, { data: ideas }] = await Promise.all([
    admin.from("crawl_pages").select("url, title, meta_description, h1, word_count, page_intent, internal_link_rank").eq("project_id", id),
    admin.from("seo_recommendations").select("target_url, change_type, rationale, proposed_payload").eq("project_id", id).limit(100),
    admin.from("change_logs").select("target_url, change_type, status, new_state, applied_at").eq("project_id", id).limit(100),
    admin.from("daily_tool_ideas").select("target_keyword, proposed_title, proposed_slug, math_formula_spec, status").eq("project_id", id),
  ]);
  const pack = { exportedAt: new Date().toISOString(), handoverType: "single_site_buyer_pack", project: { brand_name: project.brand_name, root_url: project.root_url, niche: project.niche, seo_health_score: project.seo_health_score, adsense_pub_id: project.adsense_pub_id }, pages: pages ?? [], recommendations: recs ?? [], appliedChanges: logs ?? [], microTools: ideas ?? [] };
  const slug = String(project.brand_name || "site").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return new NextResponse(JSON.stringify(pack, null, 2), { status: 200, headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="buyer-handover-${slug}.json"` } });
}
