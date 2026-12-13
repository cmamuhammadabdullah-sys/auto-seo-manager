import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSystemSettings } from "@/lib/system-settings";
import { generateAndSendDailyBrief } from "@/lib/dept6/daily-brief";
import { syncSearchCentralSignals } from "@/lib/dept6/evolution-lab";
export const maxDuration = 60;
export async function POST() {
  await connection();
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  const settings = await getSystemSettings();
  if (!user || settings.owner_user_id !== user.id) return NextResponse.json({ error: "Owner only" }, { status: 403 });
  await syncSearchCentralSignals().catch(() => 0);
  const out = await generateAndSendDailyBrief();
  return NextResponse.json({ ok: true, ...out });
}
