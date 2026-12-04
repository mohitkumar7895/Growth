import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") === "submissions" ? "submissions" : "links";
    const q = searchParams.get("q")?.trim() || "";
    const status = searchParams.get("status")?.trim() || "All";
    const targetType = searchParams.get("targetType")?.trim() || "All";

    const wb = new ExcelJS.Workbook();
    wb.creator = "Growth Realtech Customer Data Bank";
    wb.created = new Date();

    let count = 0;

    if (type === "submissions") {
      const conds: string[] = [];
      const params: unknown[] = [];
      if (status && status !== "All") {
        conds.push("s.review_status = ?");
        params.push(status);
      }
      if (targetType && targetType !== "All") {
        conds.push("COALESCE(s.target_type, 'deal_client') = ?");
        params.push(targetType);
      }
      if (q) {
        const t = `%${q}%`;
        conds.push(
          `(s.reference_code LIKE ? OR s.customer_name LIKE ? OR s.phone_number LIKE ? OR s.email_id LIKE ? OR c.customer_code LIKE ? OR sp.sales_person_code LIKE ?)`
        );
        params.push(t, t, t, t, t, t);
      }
      const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
      const rows = await query<Record<string, unknown>>(
        `SELECT s.reference_code, COALESCE(s.target_type, 'deal_client') AS target_type,
                s.customer_name, s.father_husband_name, s.phone_number, s.email_id,
                s.gender, DATE_FORMAT(NULLIF(s.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
                s.pan_masked, s.pan_encrypted, s.aadhaar_masked, s.aadhaar_encrypted, s.aadhaar_last4,
                s.complete_address, s.review_status, s.review_notes,
                DATE_FORMAT(s.created_at, '%Y-%m-%d %H:%i') AS submitted_at,
                d.deal_code, c.customer_code, sp.sales_person_code
         FROM customer_bank_submissions s
         LEFT JOIN customer_bank_deals d ON d.id = s.deal_id
         LEFT JOIN customer_bank_customers c ON c.id = COALESCE(s.approved_customer_id, s.customer_id)
         LEFT JOIN customer_bank_sales_persons sp ON sp.id = COALESCE(s.approved_sales_person_id, s.sales_person_id)
         ${where}
         ORDER BY s.created_at DESC
         LIMIT 500`,
        params
      );
      count = rows.length;

      const ws = wb.addWorksheet("KYC Submissions");
      ws.mergeCells("A1:N1");
      ws.getCell("A1").value = "GROWTH REALTECH — CLIENT & SALES PERSON KYC SUBMISSIONS";
      ws.getCell("A1").font = { bold: true, size: 13, color: { argb: "FFE0C796" } };
      ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0C3323" } };
      ws.getRow(1).height = 28;

      const headers = [
        "REF CODE",
        "PROFILE TYPE",
        "TARGET CODE",
        "NAME",
        "FATHER / HUSBAND",
        "PHONE",
        "EMAIL",
        "GENDER",
        "DOB",
        "PAN NO.",
        "AADHAAR NO.",
        "COMPLETE ADDRESS",
        "STATUS",
        "SUBMITTED AT",
      ];
      ws.columns = [
        { width: 15 },
        { width: 16 },
        { width: 16 },
        { width: 22 },
        { width: 22 },
        { width: 16 },
        { width: 26 },
        { width: 10 },
        { width: 13 },
        { width: 16 },
        { width: 18 },
        { width: 42 },
        { width: 14 },
        { width: 18 },
      ];
      const hdr = ws.getRow(3);
      hdr.height = 28;
      headers.forEach((h, i) => {
        const c = hdr.getCell(i + 1);
        c.value = h;
        c.font = { bold: true, color: { argb: "FFE0C796" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164B34" } };
        c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      });
      rows.forEach((r, idx) => {
        const pan = decryptSensitiveText(r.pan_encrypted as string | null) || String(r.pan_masked || "");
        const aadhaar =
          decryptSensitiveText(r.aadhaar_encrypted as string | null) ||
          String(r.aadhaar_masked || (r.aadhaar_last4 ? `XXXX XXXX ${String(r.aadhaar_last4)}` : ""));
        const profileLabel =
          r.target_type === "sales_person"
            ? "Sales Person"
            : r.target_type === "client"
            ? "Client Code"
            : "Deal Client";
        const code = String(r.sales_person_code || r.customer_code || r.deal_code || "New Registration");
        const row = ws.getRow(4 + idx);
        row.values = [
          String(r.reference_code || ""),
          profileLabel,
          code,
          String(r.customer_name || ""),
          String(r.father_husband_name || ""),
          String(r.phone_number || ""),
          String(r.email_id || ""),
          String(r.gender || ""),
          String(r.date_of_birth || ""),
          pan,
          aadhaar,
          String(r.complete_address || ""),
          String(r.review_status || ""),
          String(r.submitted_at || ""),
        ];
      });
    } else {
      const conds: string[] = [];
      const params: unknown[] = [];
      if (status && status !== "All") {
        conds.push("l.status = ?");
        params.push(status);
      }
      if (targetType && targetType !== "All") {
        conds.push("COALESCE(l.target_type, 'deal_client') = ?");
        params.push(targetType);
      }
      if (q) {
        const t = `%${q}%`;
        conds.push(
          `(l.token_prefix LIKE ? OR s.reference_code LIKE ? OR c.customer_code LIKE ? OR c.customer_name LIKE ? OR sp.sales_person_code LIKE ? OR sp.name LIKE ? OR l.notes LIKE ?)`
        );
        params.push(t, t, t, t, t, t, t);
      }
      const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
      const rows = await query<Record<string, unknown>>(
        `SELECT l.token_prefix, COALESCE(l.target_type, 'deal_client') AS target_type,
                l.customer_type, l.status,
                DATE_FORMAT(l.expires_at, '%Y-%m-%d %H:%i') AS expires_at,
                DATE_FORMAT(l.created_at, '%Y-%m-%d %H:%i') AS created_at,
                l.notes, d.deal_code, c.customer_code, c.customer_name,
                sp.sales_person_code, sp.name AS sales_person_name, s.reference_code
         FROM customer_bank_form_links l
         LEFT JOIN customer_bank_deals d ON d.id = l.deal_id
         LEFT JOIN customer_bank_customers c ON c.id = l.customer_id
         LEFT JOIN customer_bank_sales_persons sp ON sp.id = l.sales_person_id
         LEFT JOIN customer_bank_submissions s ON s.form_link_id = l.id
         ${where}
         ORDER BY l.created_at DESC
         LIMIT 500`,
        params
      );
      count = rows.length;

      const ws = wb.addWorksheet("Form Links");
      ws.mergeCells("A1:I1");
      ws.getCell("A1").value = "GROWTH REALTECH — GENERATED CLIENT & SALES PERSON FORM LINKS";
      ws.getCell("A1").font = { bold: true, size: 13, color: { argb: "FFE0C796" } };
      ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0C3323" } };
      ws.getRow(1).height = 28;

      const headers = [
        "TOKEN PREFIX",
        "SUBMISSION REF",
        "PROFILE TYPE",
        "CLIENT / SALES PERSON / DEAL CODE",
        "NAME",
        "STATUS",
        "EXPIRES AT",
        "CREATED AT",
        "NOTES",
      ];
      ws.columns = [
        { width: 16 },
        { width: 16 },
        { width: 16 },
        { width: 24 },
        { width: 24 },
        { width: 16 },
        { width: 18 },
        { width: 18 },
        { width: 32 },
      ];
      const hdr = ws.getRow(3);
      hdr.height = 28;
      headers.forEach((h, i) => {
        const c = hdr.getCell(i + 1);
        c.value = h;
        c.font = { bold: true, color: { argb: "FFE0C796" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164B34" } };
        c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      });
      rows.forEach((r, idx) => {
        const profileLabel =
          r.target_type === "sales_person"
            ? "Sales Person"
            : r.target_type === "client"
            ? "Client Code"
            : "Deal Client";
        const code = String(r.sales_person_code || r.customer_code || r.deal_code || "New Registration");
        const name = String(r.sales_person_name || r.customer_name || "");
        const row = ws.getRow(4 + idx);
        row.values = [
          String(r.token_prefix || ""),
          String(r.reference_code || ""),
          profileLabel,
          code,
          name,
          String(r.status || ""),
          String(r.expires_at || ""),
          String(r.created_at || ""),
          String(r.notes || ""),
        ];
      });
    }

    const buf = await wb.xlsx.writeBuffer();
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const filename = `growth-realtech-${type}-${today}.xlsx`;

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: type === "submissions" ? "EXPORT_SUBMISSIONS_EXCEL" : "EXPORT_LINKS_EXCEL",
      entityType: "excel",
      details: `Exported ${count} ${type} rows (${filename})`,
      ipAddress: getClientIp(req),
    });

    return new NextResponse(Buffer.from(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return apiError(err, "Failed to export links/submissions Excel");
  }
}
