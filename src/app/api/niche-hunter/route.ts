import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSystemSettings } from "@/lib/system-settings";
import { buildAndLaunchStandaloneSite, runDeepNicheResearch } from "@/lib/seo/niche-hunter";
export const maxDuration = 60;
export async function POST(req: Request) {
  await connection();
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  const settings = await getSystemSettings();
  if (!user || settings.owner_user_id !== user.id) return NextResponse.json({ error: "Owner only" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  try {
    if ((body.action === "build_homepage" || body.action === "launch_site") && typeof body.blueprintId === "string") {
      const out = await buildAndLaunchStandaloneSite(body.blueprintId, body.action === "launch_site");
      return NextResponse.json({ ok: true, ...out });
    }
    const out = await runDeepNicheResearch(String(body.focusArea || ""));
    return NextResponse.json({ ok: true, ...out });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Research failed" }, { status: 500 }); }
}
