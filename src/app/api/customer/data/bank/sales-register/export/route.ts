import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { requireCustomerBankUser } from "@/lib/auth";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import {
  addAllSalesSummarySheets,
  addSalesRegisterDetailSheet,
  filterSalesDeals,
  loadAllSalesDeals,
  parseSalesFilters,
} from "@/lib/salesRegister";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.excel.export");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const filters = parseSalesFilters(searchParams);
    const deals = filterSalesDeals(await loadAllSalesDeals(), filters);

    const wb = new ExcelJS.Workbook();
    wb.creator = "Growth Realtech Customer Data Bank";
    wb.created = new Date();
    addSalesRegisterDetailSheet(wb, deals);
    addAllSalesSummarySheets(wb, deals);

    const buf = await wb.xlsx.writeBuffer();
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const filename = `growth-realtech-sales-register-${today}.xlsx`;

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "EXPORT_SALES_REGISTER",
      entityType: "excel",
      details: `Exported Sales Register (${deals.length} deals) as ${filename}`,
      ipAddress: getClientIp(req),
    });

    return new NextResponse(Buffer.from(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (err) {
    return apiError(err, "Failed to export Sales Register");
  }
}
