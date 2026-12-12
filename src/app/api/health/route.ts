import { NextResponse, connection } from "next/server";
import { verifyLockbox } from "@/lib/security/encryption";
import { getSupabaseAdmin, getCleanSupabaseUrl } from "@/lib/supabase/server";
export async function GET() {
  await connection();
  const checks: Record<string, unknown> = {};
  let allGood = true;
  try { checks.lockbox = verifyLockbox() ? "verified" : "failed"; } catch (e) { allGood = false; checks.lockbox = String(e); }
  try {
    checks.supabaseUrlPath = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://invalid").pathname;
    checks.cleanBase = getCleanSupabaseUrl();
    const { error } = await getSupabaseAdmin().from("workspaces").select("id", { count: "exact", head: true });
    if (error) { allGood = false; checks.database = error; } else { checks.database = "connected"; }
    const { data: sys, error: sysErr } = await getSupabaseAdmin().from("system_settings").select("id, owner_user_id, public_signup_enabled").eq("id", 1).maybeSingle();
    checks.systemSettings = sysErr ? sysErr : { found: Boolean(sys), hasOwner: Boolean(sys?.owner_user_id) };
  } catch (e) { allGood = false; checks.database = String(e); }
  checks.gemini = process.env.GEMINI_API_KEY ? "configured" : "missing";
  return NextResponse.json({ ok: allGood, timestamp: new Date().toISOString(), checks });
}
