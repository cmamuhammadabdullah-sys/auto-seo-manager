import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import { seoDeepAudit } from "@/lib/inngest/functions/seo-deep-audit";
import { rndToolScout } from "@/lib/inngest/functions/rnd-tool-scout";
import { ceoDailyBriefCron, weeklyLifetimeLoop } from "@/lib/inngest/functions/dept6-crons";
export const maxDuration = 60;
export const { GET, POST, PUT } = serve({ client: inngest, functions: [seoDeepAudit, rndToolScout, ceoDailyBriefCron, weeklyLifetimeLoop] });
