import { inngest } from "../client";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateToolIdeaForProject } from "@/lib/seo/tool-scout";
export const rndToolScout = inngest.createFunction(
  { id: "rnd-tool-scout", triggers: [{ cron: "0 4 * * 1,3,5" }, { event: "seo/tool-scout.requested" }], concurrency: [{ limit: 1 }], retries: 1 },
  async ({ event, step }) => {
    const data = (event?.data || {}) as { projectId?: string };
    const targetIds = await step.run("find-hub-projects", async () => {
      if (data.projectId) return [data.projectId];
      const { data: hubs } = await getSupabaseAdmin().from("projects").select("id").eq("is_agency_hub", true).eq("site_status", "active").limit(10);
      return (hubs ?? []).map((h) => h.id);
    });
    const created: string[] = [];
    for (const pid of targetIds) {
      const res = await step.run(`scout-${pid}`, async () => { const out = await generateToolIdeaForProject(pid); return out.idea?.id || ""; });
      if (res) created.push(res);
    }
    return { ok: true, count: created.length };
  }
);
