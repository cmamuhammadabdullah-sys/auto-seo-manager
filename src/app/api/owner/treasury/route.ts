import { NextResponse, connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getSystemSettings } from "@/lib/system-settings";
import { getTreasurySummary } from "@/lib/dept6/cfo-treasury";
export async function POST(req: Request) {
  await connection();
  const sb = await createSupabaseServerClient();
  const { data: { user } } = await sb.auth.getUser();
  const settings = await getSystemSettings();
  if (!user || settings.owner_user_id !== user.id) return NextResponse.json({ error: "Owner only" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const entryType = ["revenue_pkr", "rd_spend_pkr", "domain_purchase_pkr"].includes(body.entryType) ? body.entryType : "revenue_pkr";
  const amount = Number(body.amountPkr);
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 140) : "Logged entry";
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Enter valid positive PKR amount" }, { status: 400 });
  const rdAlloc = entryType === "revenue_pkr" ? Number((amount * 0.1).toFixed(2)) : 0;
  const { error } = await getSupabaseAdmin().from("treasury_ledger").insert({ entry_type: entryType, amount_pkr: amount, rd_allocation_pkr: rdAlloc, note });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const summary = await getTreasurySummary();
  return NextResponse.json({ ok: true, summary });
}
