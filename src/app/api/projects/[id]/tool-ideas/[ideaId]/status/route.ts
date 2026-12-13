import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { inngest } from "@/lib/inngest/client";
export async function POST(req: Request, { params }: { params: Promise<{ id: string; ideaId: string }> }) {
  await connection();
  const { id, ideaId } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const status = body.status === "built" ? "built" : "skipped";
  const admin = getSupabaseAdmin();
  const { data: idea } = await admin.from("daily_tool_ideas").update({ status }).eq("id", ideaId).eq("project_id", id).select("*").single();
  if (!idea) return NextResponse.json({ error: "Idea missing" }, { status: 404 });
  if (status === "built") {
    const { data: conn } = await admin.from("site_connections").select("id").eq("project_id", id).limit(1).maybeSingle();
    const newToolUrl = `${project.root_url.replace(/\/$/, "")}/${idea.proposed_slug}`;
    const targets = Array.isArray(idea.internal_link_targets) ? (idea.internal_link_targets as Array<{ url: string }>) : [];
    if (conn) {
      for (const t of targets.slice(0, 2)) {
        await admin.from("change_logs").insert({
          project_id: id, connection_id: conn.id, target_url: t.url, change_type: "internal_link", status: "pending_approval",
          previous_state: { sourceUrl: t.url },
          new_state: { action: "add_contextual_link", fromUrl: t.url, toUrl: newToolUrl, suggestedAnchor: idea.target_keyword },
          applied_by: "system:tool_scout_autolink",
        });
      }
    }
    const { data: run } = await admin.from("seo_runs").insert({ project_id: id, trigger_type: "manual", status: "queued", current_department: "Post-tool auto-crawl queued", progress_pct: 0 }).select("id").single();
    if (run) await inngest.send({ name: "seo/run.requested", data: { projectId: id, runId: run.id } }).catch(() => null);
  }
  return NextResponse.json({ ok: true, idea });
}
