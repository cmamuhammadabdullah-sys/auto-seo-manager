import crypto from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { spyCompetitors } from "@/lib/seo/competitor-spy";
export async function runCompetitorRadarForProject(projectId: string, competitors: string[]): Promise<string[]> {
  const admin = getSupabaseAdmin();
  const snaps = await spyCompetitors(competitors);
  const alerts: string[] = [];
  for (const s of snaps) {
    const sigStr = `${s.title}|${s.h1}|${s.topH2s.join(",")}|${s.hasTables}|${s.hasInputs}`;
    const hash = crypto.createHash("sha256").update(sigStr).digest("hex");
    const { data: prev } = await admin.from("competitor_snapshots").select("snapshot_hash, snapshot_data").eq("project_id", projectId).eq("competitor_domain", s.domain).order("captured_at", { ascending: false }).limit(1).maybeSingle();
    let diffAlert: string | null = null;
    if (prev && prev.snapshot_hash !== hash) {
      diffAlert = `Competitor ${s.domain} updated title/H1/structure (Words: ${s.wordCount}, Tables: ${s.hasTables}, Inputs: ${s.hasInputs})`;
      alerts.push(diffAlert);
    }
    if (!prev || prev.snapshot_hash !== hash) {
      await admin.from("competitor_snapshots").insert({ project_id: projectId, competitor_domain: s.domain, snapshot_hash: hash, snapshot_data: s as unknown as Record<string, unknown>, diff_alert: diffAlert });
    }
  }
  return alerts;
}
