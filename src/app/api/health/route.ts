import { NextResponse, connection } from "next/server";
import { verifyLockbox } from "@/lib/security/encryption";
import { getSupabaseAdmin } from "@/lib/supabase/server";
export async function GET() {
  await connection();
  const checks: Record<string, string> = {};
  let allGood = true;
  try {
    checks.lockbox = verifyLockbox() ? "verified" : "failed";
    if (checks.lockbox !== "verified") allGood = false;
  } catch (e) {
    allGood = false;
    checks.lockbox = e instanceof Error ? e.message : "error";
  }
  try {
    const { error } = await getSupabaseAdmin().from("workspaces").select("id", { count: "exact", head: true });
    if (error) throw error;
    checks.database = "connected";
  } catch (e) {
    allGood = false;
    checks.database = e instanceof Error ? e.message : "error";
  }
  checks.gemini = process.env.GEMINI_API_KEY ? "configured" : "missing";
  if (checks.gemini !== "configured") allGood = false;
  return NextResponse.json({ ok: allGood, timestamp: new Date().toISOString(), checks }, { status: allGood ? 200 : 500 });
}
