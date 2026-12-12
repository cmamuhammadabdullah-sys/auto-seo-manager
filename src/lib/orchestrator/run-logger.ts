import { getSupabaseAdmin } from "@/lib/supabase/server";
export async function markRunProgress(runId: string, department: string, progressPct: number) {
  await getSupabaseAdmin().from("seo_runs").update({ status: "running", current_department: department, progress_pct: progressPct, started_at: new Date().toISOString() }).eq("id", runId);
}
export async function markStep(runId: string, deptNum: number, stepKey: string, status: "running" | "completed" | "failed", statusMessage: string, checkpointData?: Record<string, unknown>, durationMs?: number) {
  const now = new Date().toISOString();
  await getSupabaseAdmin().from("run_steps").upsert({
    run_id: runId,
    step_key: stepKey,
    department_number: deptNum,
    status,
    status_message: statusMessage,
    checkpoint_data: checkpointData ?? null,
    duration_ms: durationMs ?? null,
    started_at: status === "running" ? now : undefined,
    completed_at: status === "completed" ? now : undefined,
  }, { onConflict: "run_id,step_key" });
}
export async function assertRunBudget(runId: string) {
  const { data } = await getSupabaseAdmin().from("seo_runs").select("spent_usd, max_budget_usd").eq("id", runId).single();
  if (data && Number(data.spent_usd) >= Number(data.max_budget_usd)) {
    await getSupabaseAdmin().from("seo_runs").update({ status: "budget_exceeded", error_message: "Run budget cap reached" }).eq("id", runId);
    throw new Error("RUN_BUDGET_EXCEEDED");
  }
}
export async function markRunCompleted(runId: string, projectId: string, healthScore: number, summary: Record<string, unknown>) {
  const admin = getSupabaseAdmin();
  await admin.from("seo_runs").update({ status: "completed", current_department: "All 5 Departments Complete", progress_pct: 100, executive_summary: summary, completed_at: new Date().toISOString() }).eq("id", runId);
  await admin.from("projects").update({ seo_health_score: healthScore, updated_at: new Date().toISOString() }).eq("id", projectId);
}
