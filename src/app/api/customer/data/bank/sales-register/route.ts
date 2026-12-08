import { NextRequest, NextResponse } from "next/server";
import { requireCustomerBankUser } from "@/lib/auth";
import { ensureCustomerBankSchema } from "@/lib/customerBankDb";
import {
  aggregateSalesDeals,
  collectSalesYears,
  filterSalesDeals,
  loadAllSalesDeals,
  parseSalesFilters,
  parseSalesView,
  totalsForSalesDeals,
} from "@/lib/salesRegister";
import { apiError } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const view = parseSalesView(searchParams.get("view"));
    const filters = parseSalesFilters(searchParams);

    const all = await loadAllSalesDeals();
    const filtered = filterSalesDeals(all, filters);

    return NextResponse.json(
      {
        view,
        rows: aggregateSalesDeals(filtered, view),
        totals: totalsForSalesDeals(filtered),
        years: collectSalesYears(all),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return apiError(err, "Failed to load Sales Register");
  }
}
