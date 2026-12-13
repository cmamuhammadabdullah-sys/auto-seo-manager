import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyProjectAccess } from "@/lib/auth/project-access";
import { inngest } from "@/lib/inngest/client";
const INITIAL_STEPS = [
  { step_key: "dept1_technical", department_number: 1, status_message: "Queued for Technical Crawler" },
  { step_key: "dept2_intelligence", department_number: 2, status_message: "Queued for Market & Competitor Intel" },
  { step_key: "dept3_onpage_linking", department_number: 3, status_message: "Queued for Link Graph & Schema" },
  { step_key: "dept4_content_geo", department_number: 4, status_message: "Queued for E-E-A-T & GEO" },
  { step_key: "dept5_executive_qa", department_number: 5, status_message: "Queued for Executive QA Review" },
];
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = getSupabaseAdmin();
  const { data: run } = await admin.from("seo_runs").select("*").eq("project_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!run) return NextResponse.json({ run: null, steps: [] });
  const { data: steps } = await admin.from("run_steps").select("*").eq("run_id", run.id).order("department_number", { ascending: true });
  return NextResponse.json({ run, steps: steps ?? [] });
}
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await verifyProjectAccess(id, user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = getSupabaseAdmin();
  await admin.from("seo_runs").update({ status: "cancelled", current_department: "Superseded by new run" }).eq("project_id", id).in("status", ["queued", "running"]);
  const { data: run, error } = await admin.from("seo_runs").insert({ project_id: id, trigger_type: "manual", status: "queued", current_department: "Queued in Inngest...", progress_pct: 0 }).select("*").single();
  if (error || !run) return NextResponse.json({ error: error?.message ?? "Run create failed" }, { status: 500 });
  await admin.from("run_steps").insert(INITIAL_STEPS.map((s) => ({ run_id: run.id, step_key: s.step_key, department_number: s.department_number, status: "pending", status_message: s.status_message })));
  const { ids } = await inngest.send({ name: "seo/run.requested", data: { runId: run.id, projectId: id } });
  if (ids?.[0]) await admin.from("seo_runs").update({ external_job_id: ids[0] }).eq("id", run.id);
  const { data: steps } = await admin.from("run_steps").select("*").eq("run_id", run.id).order("department_number", { ascending: true });
  return NextResponse.json({ ok: true, run, steps: steps ?? [] });
}
