import { getSupabaseAdmin } from "@/lib/supabase/server";
export interface TreasurySummary {
  initialCapitalPkr: number;
  totalRevenuePkr: number;
  totalRdAllocatedPkr: number;
  totalRdSpentPkr: number;
  availableRdBudgetPkr: number;
  nextMilestone: string;
}
export async function getTreasurySummary(): Promise<TreasurySummary> {
  const { data: rows } = await getSupabaseAdmin().from("treasury_ledger").select("*").order("created_at", { ascending: true });
  let initialCapitalPkr = 0;
  let totalRevenuePkr = 0;
  let totalRdAllocatedPkr = 0;
  let totalRdSpentPkr = 0;
  for (const r of rows ?? []) {
    const amt = Number(r.amount_pkr || 0);
    const alloc = Number(r.rd_allocation_pkr || 0);
    if (r.entry_type === "initial_capital") { initialCapitalPkr += amt; totalRdAllocatedPkr += alloc; }
    else if (r.entry_type === "revenue_pkr") { totalRevenuePkr += amt; totalRdAllocatedPkr += alloc; }
    else if (r.entry_type === "rd_spend_pkr" || r.entry_type === "domain_purchase_pkr") { totalRdSpentPkr += amt; }
  }
  const availableRdBudgetPkr = Number((totalRdAllocatedPkr - totalRdSpentPkr).toFixed(2));
  let nextMilestone = `Build 10% R&D vault (${availableRdBudgetPkr} / 3000 PKR toward next domain/API).`;
  if (totalRevenuePkr === 0 && availableRdBudgetPkr >= 3000) {
    nextMilestone = "Phase 0: Hold your 3,000 PKR! Land 1st client via /report/ audit first, then buy 1 verified .com domain (~3,000 PKR on Cloudflare Registrar).";
  } else if (availableRdBudgetPkr >= 3000) {
    nextMilestone = `Milestone Unlocked (${availableRdBudgetPkr} PKR available): Ready to buy 1 new .com domain (~3,000 PKR) or load $5 DataForSEO credits!`;
  }
  return { initialCapitalPkr, totalRevenuePkr, totalRdAllocatedPkr, totalRdSpentPkr, availableRdBudgetPkr, nextMilestone };
}
