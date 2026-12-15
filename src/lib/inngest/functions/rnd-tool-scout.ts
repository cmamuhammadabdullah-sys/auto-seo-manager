import { inngest } from "../client";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateToolIdeaForProject } from "@/lib/seo/tool-scout";
import { dripPublishNextPage } from "@/lib/deploy/drip-publisher";
export const rndToolScout = inngest.createFunction(
  { id: "rnd-tool-scout", triggers: [{ cron: "0 4 * * 1,3,5" }, { event: "seo/tool-scout.requested" }], concurrency: [{ limit: 1 }], retries: 1 },
  async ({ event, step }) => {
    const data = (event?.data || {}) as { projectId?: string };
    const hubs = await step.run("find-hub-projects", async () => {
      const admin = getSupabaseAdmin();
      const q = admin.from("projects").select("id").eq("site_status", "active");
      const { data: list } = data.projectId ? await q.eq("id", data.projectId) : await q.eq("is_agency_hub", true).limit(5);
      return (list ?? []).map((h) => h.id);
    });
    let published = 0;
    for (const pid of hubs) {
      await step.run(`drip-or-scout-${pid}`, async () => {
        const { data: ghConn } = await getSupabaseAdmin().from("site_connections").select("id").eq("project_id", pid).eq("platform", "github_pr").maybeSingle();
        if (ghConn && process.env.GITHUB_TOKEN) {
          await dripPublishNextPage(pid);
          published++;
        } else {
          await generateToolIdeaForProject(pid);
        }
      });
    }
    return { ok: true, hubsProcessed: hubs.length, autoPublished: published };
  }
);
