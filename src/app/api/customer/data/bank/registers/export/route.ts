import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EFF_DATE_SQL = `COALESCE(NULLIF(d.deal_date, '0000-00-00'), DATE(d.created_at))`;

function daysSince(date: string | null): number | "" {
  if (!date) return "";
  const t = new Date(`${date}T00:00:00`).getTime();
  if (Number.isNaN(t)) return "";
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}

export async function GET(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.excel.export");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") === "sales-persons" ? "sales-persons" : "clients";
    const q = searchParams.get("q")?.trim() || "";
    const isSp = type === "sales-persons";

    const params: unknown[] = [];
    let where = "WHERE t.is_archived = 0";
    if (q) {
      where += isSp
        ? " AND (t.sales_person_code LIKE ? OR t.name LIKE ? OR t.phone_number LIKE ? OR t.email_id LIKE ?)"
        : " AND (t.customer_code LIKE ? OR t.customer_name LIKE ? OR t.phone_number LIKE ? OR t.email_id LIKE ?)";
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const rows = isSp
      ? await query<Record<string, unknown>>(
          `SELECT t.sales_person_code AS code, t.name AS name, t.father_husband_name, t.phone_number, t.email_id,
                  t.gender, DATE_FORMAT(NULLIF(t.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
                  t.pan_masked, t.pan_encrypted, t.aadhaar_masked, t.aadhaar_encrypted, t.aadhaar_last4,
                  t.complete_address, t.city, t.district, t.state, t.pincode, t.photo_url, t.is_active,
                  DATE_FORMAT(t.created_at, '%Y-%m-%d %H:%i') AS created_at_fmt,
                  (SELECT COUNT(DISTINCT dsp.deal_id) FROM customer_bank_deal_sales_persons dsp
                     JOIN customer_bank_deals d ON d.id = dsp.deal_id
                    WHERE dsp.sales_person_id = t.id AND d.is_archived = 0) AS deals_count,
                  (SELECT DATE_FORMAT(MAX(${EFF_DATE_SQL}), '%Y-%m-%d') FROM customer_bank_deal_sales_persons dsp
                     JOIN customer_bank_deals d ON d.id = dsp.deal_id
                    WHERE dsp.sales_person_id = t.id AND d.is_archived = 0) AS last_deal_date
           FROM customer_bank_sales_persons t ${where}
           ORDER BY t.id ASC`,
          params
        )
      : await query<Record<string, unknown>>(
          `SELECT t.customer_code AS code, t.customer_name AS name, t.father_husband_name, t.phone_number, t.email_id,
                  t.gender, DATE_FORMAT(NULLIF(t.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
                  t.pan_masked, t.pan_encrypted, t.aadhaar_masked, t.aadhaar_encrypted, t.aadhaar_last4,
                  t.complete_address, t.city, t.district, t.state, t.pincode, t.photo_url, t.is_active,
                  DATE_FORMAT(t.created_at, '%Y-%m-%d %H:%i') AS created_at_fmt,
                  (SELECT COUNT(DISTINCT dc.deal_id) FROM customer_bank_deal_customers dc
                     JOIN customer_bank_deals d ON d.id = dc.deal_id
                    WHERE dc.customer_id = t.id AND dc.is_archived = 0 AND d.is_archived = 0) AS deals_count,
                  (SELECT DATE_FORMAT(MAX(${EFF_DATE_SQL}), '%Y-%m-%d') FROM customer_bank_deal_customers dc
                     JOIN customer_bank_deals d ON d.id = dc.deal_id
                    WHERE dc.customer_id = t.id AND dc.is_archived = 0 AND d.is_archived = 0) AS last_deal_date
           FROM customer_bank_customers t ${where}
           ORDER BY t.id ASC`,
          params
        );

    const wb = new ExcelJS.Workbook();
    wb.creator = "Growth Realtech Customer Data Bank";
    wb.created = new Date();
    const sheetName = isSp ? "SALES PERSON REGISTER" : "CLIENT REGISTER";
    const ws = wb.addWorksheet(sheetName);

    const headers = [
      isSp ? "SALES PERSON ID" : "CLIENT ID",
      "PHOTO (Y/N)",
      isSp ? "SALES PERSON NAME" : "CLIENT NAME",
      "FATHER / HUSBAND NAME",
      "PHONE NO",
      "EMAIL ID",
      "GENDER",
      "DOB",
      "PAN NO.",
      "AADHAAR NO.",
      "ADDRESS",
      "CITY",
      "DISTRICT",
      "STATE",
      "PINCODE",
      "STATUS",
      "NO OF DEALS",
      "LAST DEAL DATE",
      "DAYS SINCE LAST DEAL",
      "CREATED AT",
    ];
    ws.mergeCells(1, 1, 1, headers.length);
    const title = ws.getCell(1, 1);
    title.value = `GROWTH REALTECH - ${sheetName}`;
    title.font = { bold: true, size: 14, color: { argb: "FFE0C796" } };
    title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0C3323" } };
    title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(1).height = 30;
    ws.getRow(2).height = 8;
    [18, 12, 26, 26, 18, 30, 10, 13, 15, 18, 46, 16, 18, 18, 11, 10, 12, 15, 14, 18].forEach(
      (w, i) => (ws.getColumn(i + 1).width = w)
    );
    const hr = ws.getRow(3);
    headers.forEach((h, i) => (hr.getCell(i + 1).value = h));
    hr.height = 32;
    hr.eachCell((cell) => {
      cell.font = { bold: true, size: 10.5, color: { argb: "FFE0C796" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164B34" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    });
    ws.views = [{ state: "frozen", ySplit: 3 }];
    ws.autoFilter = { from: "A3", to: "T3" };

    rows.forEach((r, idx) => {
      const pan =
        decryptSensitiveText(r.pan_encrypted as string | null) || (r.pan_masked as string | null) || "";
      const aadhaar =
        decryptSensitiveText(r.aadhaar_encrypted as string | null) ||
        (r.aadhaar_masked as string | null) ||
        (r.aadhaar_last4 ? `XXXX XXXX ${String(r.aadhaar_last4)}` : "");
      const lastDeal = r.last_deal_date ? String(r.last_deal_date) : null;
      const row = ws.getRow(4 + idx);
      row.values = [
        String(r.code || ""),
        r.photo_url ? "Y" : "N",
        String(r.name || ""),
        String(r.father_husband_name || ""),
        String(r.phone_number || ""),
        String(r.email_id || ""),
        String(r.gender || ""),
        String(r.date_of_birth || ""),
        pan,
        aadhaar,
        String(r.complete_address || ""),
        String(r.city || ""),
        String(r.district || ""),
        String(r.state || ""),
        String(r.pincode || ""),
        Number(r.is_active ?? 1) === 1 ? "Active" : "Inactive",
        Number(r.deals_count || 0),
        lastDeal || "",
        daysSince(lastDeal),
        String(r.created_at_fmt || ""),
      ];
      row.eachCell((cell) => {
        cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
        cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8E3" } } };
        if (idx % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F7F2" } };
      });
    });

    const buf = await wb.xlsx.writeBuffer();
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const filename = `growth-realtech-${isSp ? "sales-person" : "client"}-register-${today}.xlsx`;

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: isSp ? "EXPORT_SALES_PERSON_REGISTER" : "EXPORT_CLIENT_REGISTER",
      entityType: "excel",
      details: `Exported ${rows.length} rows (${filename})`,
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
    return apiError(err, "Failed to export register");
  }
}
