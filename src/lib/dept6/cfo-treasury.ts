import { getSupabaseAdmin } from "@/lib/supabase/server";
export interface TreasurySummary { initialCapitalPkr: number; totalRevenuePkr: number; totalRdAllocatedPkr: number; totalRdSpentPkr: number; availableRdBudgetPkr: number; nextMilestone: string; }
export async function getTreasurySummary(): Promise<TreasurySummary> {
  const { data: rows } = await getSupabaseAdmin().from("treasury_ledger").select("*").order("created_at", { ascending: true });
  let initialCapitalPkr = 0; let totalRevenuePkr = 0; let totalRdAllocatedPkr = 0; let totalRdSpentPkr = 0;
  for (const r of rows ?? []) {
    const amt = Number(r.amount_pkr || 0); const alloc = Number(r.rd_allocation_pkr || 0);
    if (r.entry_type === "initial_capital") { initialCapitalPkr += amt; totalRdAllocatedPkr += alloc; }
    else if (r.entry_type === "revenue_pkr" || r.entry_type === "site_sale_pkr") { totalRevenuePkr += amt; totalRdAllocatedPkr += alloc; }
    else if (r.entry_type === "rd_spend_pkr" || r.entry_type === "domain_purchase_pkr") { totalRdSpentPkr += amt; }
  }
  const availableRdBudgetPkr = Number((totalRdAllocatedPkr - totalRdSpentPkr).toFixed(2));
  const nextMilestone = totalRevenuePkr === 0
    ? "Zero-Cost Mode Active: Earn from your 1st client or site flip, log revenue here, and 10% auto-unlocks R&D upgrades."
    : `10% R&D Reserve Ready: ${availableRdBudgetPkr} PKR available for domains, DataForSEO credits, or scaling.`;
  return { initialCapitalPkr, totalRevenuePkr, totalRdAllocatedPkr, totalRdSpentPkr, availableRdBudgetPkr, nextMilestone };
}
