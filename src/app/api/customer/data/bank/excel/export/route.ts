import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { apiError, getClientIp } from "@/lib/security";
import {
  addSalesRegisterDetailSheet,
  filterSalesDeals,
  loadAllSalesDeals,
  parseSalesFilters,
} from "@/lib/salesRegister";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.excel.export");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const isTemplate = searchParams.get("template") === "1";
    const includeSensitive = !isTemplate && searchParams.get("masked") !== "1";

    const q = searchParams.get("q")?.trim() || "";
    const projectId = searchParams.get("projectId");
    const unitNumber = searchParams.get("unitNumber")?.trim() || "";
    const dealCode = searchParams.get("dealCode")?.trim() || "";
    const customerCode = searchParams.get("customerCode")?.trim() || "";
    const customerName = searchParams.get("customerName")?.trim() || "";
    const customerType = searchParams.get("customerType");
    const dealType = searchParams.get("dealType");
    const propertyType = searchParams.get("propertyType");
    const dealStatus = searchParams.get("dealStatus");
    const phone = searchParams.get("phone")?.trim() || "";
    const email = searchParams.get("email")?.trim() || "";
    const dateFrom = searchParams.get("dateFrom")?.trim() || "";
    const dateTo = searchParams.get("dateTo")?.trim() || "";
    const sizeMin = searchParams.get("sizeMin")?.trim() || "";
    const sizeMax = searchParams.get("sizeMax")?.trim() || "";
    const selectedIdsRaw = searchParams.get("selectedIds")?.trim() || "";

    const conds: string[] = ["dc.is_archived = 0 AND d.is_archived = 0 AND c.is_archived = 0"];
    const params: unknown[] = [];

    if (selectedIdsRaw) {
      const ids = selectedIdsRaw
        .split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (ids.length > 0) {
        conds.push(`dc.id IN (${ids.map(() => "?").join(",")})`);
        params.push(...ids);
      }
    }

    if (projectId && projectId !== "All") {
      conds.push("d.project_id = ?");
      params.push(Number(projectId));
    }
    if (unitNumber && unitNumber !== "All") {
      conds.push("d.unit_number_snapshot LIKE ?");
      params.push(`%${unitNumber}%`);
    }
    if (dealCode) {
      conds.push("d.deal_code LIKE ?");
      params.push(`%${dealCode}%`);
    }
    if (customerCode) {
      conds.push("c.customer_code LIKE ?");
      params.push(`%${customerCode}%`);
    }
    if (customerName) {
      conds.push("(c.customer_name LIKE ? OR c.father_husband_name LIKE ?)");
      params.push(`%${customerName}%`, `%${customerName}%`);
    }
    if (customerType && customerType !== "All") {
      conds.push("dc.customer_type = ?");
      params.push(customerType);
    }
    if (dealType && dealType !== "All") {
      conds.push("d.deal_type = ?");
      params.push(dealType);
    }
    if (propertyType && propertyType !== "All") {
      conds.push("d.property_type = ?");
      params.push(propertyType);
    }
    if (dealStatus && dealStatus !== "All") {
      conds.push("d.deal_status = ?");
      params.push(dealStatus);
    }
    if (phone) {
      conds.push("c.phone_number LIKE ?");
      params.push(`%${phone}%`);
    }
    if (email) {
      conds.push("c.email_id LIKE ?");
      params.push(`%${email}%`);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      conds.push("d.deal_date >= ?");
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      conds.push("d.deal_date <= ?");
      params.push(dateTo);
    }
    if (sizeMin !== "" && Number.isFinite(Number(sizeMin))) {
      conds.push("d.property_size_numeric >= ?");
      params.push(Number(sizeMin));
    }
    if (sizeMax !== "" && Number.isFinite(Number(sizeMax))) {
      conds.push("d.property_size_numeric <= ?");
      params.push(Number(sizeMax));
    }
    if (q) {
      conds.push(
        `(d.deal_code LIKE ? OR c.customer_code LIKE ? OR c.customer_name LIKE ?
          OR c.phone_number LIKE ? OR d.project_name_snapshot LIKE ? OR d.unit_number_snapshot LIKE ?)`
      );
      const t = `%${q}%`;
      params.push(t, t, t, t, t, t);
    }

    const rows = isTemplate
      ? [
          {
            deal_code: "",
            photo_url: "",
            customer_code: "",
            customer_name: "Sample Client Name",
            father_husband_name: "Father Name",
            phone_number: "+91 9800000000",
            email_id: "sample@example.com",
            gender: "Male",
            date_of_birth: "1988-05-14",
            pan_masked: "ABCDE1234F",
            aadhaar_masked: "1234",
            complete_address: "Sector 132, Noida, UP - 201304",
            customer_type: "Buyer",
            deal_type: "Fresh",
            complete_property_details: "Sample Unit Details (Delete this sample row before importing)",
            unit_number: "A-101",
            project_name: "ORION ONE32",
            property_type: "Office Suit",
            property_size_display: "525",
            property_size_unit: "Sq. Ft.",
            deal_date: "2026-12-01",
            deal_status: "In Progress",
            sales_person_names: "GR-SPID-001",
            deal_created_at: "",
          } as Record<string, unknown>,
        ]
      : await query<Record<string, unknown>>(
          `SELECT d.deal_code, c.photo_url, c.customer_code, c.customer_name, c.father_husband_name,
                  c.phone_number, c.email_id, c.gender,
                  DATE_FORMAT(NULLIF(c.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
                  c.pan_masked, c.pan_encrypted, c.aadhaar_masked, c.aadhaar_last4, c.aadhaar_encrypted,
                  c.complete_address,
                  dc.customer_type, d.deal_type, d.complete_property_details,
                  d.unit_number_snapshot AS unit_number, d.project_name_snapshot AS project_name,
                  d.property_type, d.property_size_display, d.property_size_unit,
                  d.deal_date, d.deal_status,
                  (SELECT GROUP_CONCAT(CONCAT(sp.sales_person_code, ' - ', sp.name) ORDER BY dsp.sort_order ASC, dsp.id ASC SEPARATOR ', ')
                   FROM customer_bank_deal_sales_persons dsp
                   JOIN customer_bank_sales_persons sp ON sp.id = dsp.sales_person_id
                   WHERE dsp.deal_id = d.id) AS sales_person_names,
                  DATE_FORMAT(d.created_at, '%Y-%m-%d %H:%i') AS deal_created_at
           FROM customer_bank_deal_customers dc
           JOIN customer_bank_deals d ON d.id = dc.deal_id
           JOIN customer_bank_customers c ON c.id = dc.customer_id
           WHERE ${conds.join(" AND ")}
           ORDER BY d.deal_code ASC, FIELD(dc.customer_type, 'Buyer', 'Seller'), c.customer_code ASC`,
          params
        );

    const wb = new ExcelJS.Workbook();
    wb.creator = "Growth Realtech Customer Data Bank";
    wb.created = new Date();

    // =========================================================================
    // Sheet 1: Master Data (Exact 23-Column Structure matching User Specification)
    // =========================================================================
    const masterWs = wb.addWorksheet("Master Data");
    masterWs.mergeCells("A1:W1");
    const titleCell = masterWs.getCell("A1");
    titleCell.value = `GROWTH REALTECH — CUSTOMER DATA BANK${isTemplate ? " (IMPORT TEMPLATE)" : " (FULL MASTER EXPORT)"}`;
    titleCell.font = { bold: true, size: 14, color: { argb: "FFE0C796" } };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0C3323" } };
    titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    masterWs.getRow(1).height = 30;

    // Row 2 blank spacer matching Excel template
    masterWs.getRow(2).height = 10;

    const masterHeaders = [
      "DEAL ID",
      "PHOTO",
      "CLIENT ID",
      "CLIENT NAME",
      "FATHER / HUSBAND NAME",
      "PHONE NO",
      "EMAIL ID",
      "GENDER",
      "DOB",
      "PAN NO.",
      "AADHAAR CARD NO.",
      "ADDRESS",
      "CUSTOMER TYPE\n(BUYER / SELLER)",
      "DEAL TYPE\n(FRESH / RESALE)",
      "COMPLETE PROPERTY DETAILS",
      "UNIT NO",
      "PROJECT NAME",
      "PROPERTY TYPE\n(FLAT / SHOP / STUDIO / OFFICE / OFFICE SUIT / LAND / PLOT)",
      "SIZE",
      "DEAL DATE (ATS Date)",
      "DEAL STATUS\n(IN PROGRESS / UNDER TRANSFER / COMPLETED)",
      "SALES PERSON",
      "CREATION DATE",
    ];

    const masterWidths = [16, 10, 17, 24, 24, 18, 28, 12, 14, 16, 20, 44, 20, 18, 48, 14, 22, 22, 16, 18, 22, 26, 20];
    masterWidths.forEach((w, i) => {
      masterWs.getColumn(i + 1).width = w;
    });

    const headerRow = masterWs.getRow(3);
    headerRow.height = 38;
    masterHeaders.forEach((h, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { bold: true, size: 10.5, color: { argb: "FFE0C796" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164B34" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = {
        top: { style: "thin", color: { argb: "FFC6A66C" } },
        bottom: { style: "medium", color: { argb: "FFC6A66C" } },
        left: { style: "thin", color: { argb: "FF246C49" } },
        right: { style: "thin", color: { argb: "FF246C49" } },
      };
    });

    masterWs.views = [{ state: "frozen", ySplit: 3 }];
    masterWs.autoFilter = { from: "A3", to: "W3" };

    rows.forEach((r, idx) => {
      const rowNum = 4 + idx;
      const panVal = includeSensitive
        ? decryptSensitiveText(r.pan_encrypted as string | null) || (r.pan_masked as string | null) || ""
        : (r.pan_masked as string | null) || "";
      const aadhaarVal = includeSensitive
        ? decryptSensitiveText(r.aadhaar_encrypted as string | null) ||
          (r.aadhaar_masked as string | null) ||
          (r.aadhaar_last4 ? `XXXX XXXX ${String(r.aadhaar_last4)}` : "")
        : (r.aadhaar_masked as string | null) ||
          (r.aadhaar_last4 ? `XXXX XXXX ${String(r.aadhaar_last4)}` : "");

      const dealDateObj =
        r.deal_date instanceof Date
          ? r.deal_date
          : r.deal_date
          ? new Date(String(r.deal_date))
          : null;

      const sizeText = r.property_size_display
        ? `${r.property_size_display}${r.property_size_unit ? ` ${r.property_size_unit}` : ""}`
        : "";

      const xlRow = masterWs.getRow(rowNum);
      xlRow.values = [
        String(r.deal_code || ""),
        r.photo_url ? "YES" : "NO",
        String(r.customer_code || ""),
        String(r.customer_name || ""),
        String(r.father_husband_name || ""),
        String(r.phone_number || ""),
        String(r.email_id || ""),
        String(r.gender || ""),
        String(r.date_of_birth || ""),
        panVal,
        aadhaarVal,
        String(r.complete_address || ""),
        String(r.customer_type || ""),
        String(r.deal_type || ""),
        String(r.complete_property_details || ""),
        String(r.unit_number || ""),
        String(r.project_name || ""),
        String(r.property_type || ""),
        sizeText,
        dealDateObj && !Number.isNaN(dealDateObj.getTime()) ? dealDateObj : "",
        String(r.deal_status || ""),
        String(r.sales_person_names || ""),
        String(r.deal_created_at || ""),
      ];
      xlRow.getCell(20).numFmt = "yyyy-mm-dd";
      xlRow.eachCell((cell) => {
        cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
        cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8E3" } } };
        if (idx % 2 === 1) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F7F2" } };
        }
      });
    });

    // =========================================================================
    // Sheet 2: Filter (Derived Compact Reporting Sheet matching Template)
    // =========================================================================
    const filterWs = wb.addWorksheet("Filter");
    filterWs.getColumn(1).width = 52;
    filterWs.getColumn(2).width = 16;
    filterWs.getColumn(3).width = 16;
    filterWs.getColumn(4).width = 26;
    filterWs.getColumn(5).width = 20;

    filterWs.getCell("A1").value = "PROJECT NAME";
    filterWs.getCell("B1").value = projectId && projectId !== "All" ? `Project #${projectId}` : "(All)";
    filterWs.getCell("A2").value = "UNIT NO";
    filterWs.getCell("B2").value = unitNumber || "(All)";
    filterWs.getCell("A1").font = { bold: true, color: { argb: "FF0C3323" } };
    filterWs.getCell("A2").font = { bold: true, color: { argb: "FF0C3323" } };

    const filterHeaderRow = filterWs.getRow(4);
    filterHeaderRow.height = 28;
    const filterHeaders = [
      "COMPLETE PROPERTY DETAILS",
      "DEAL TYPE",
      "CUSTOMER TYPE",
      "CUSTOMER NAME",
      "PHONE NO",
    ];
    filterHeaders.forEach((h, i) => {
      const cell = filterHeaderRow.getCell(i + 1);
      cell.value = h;
      cell.font = { bold: true, color: { argb: "FFE0C796" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0C3323" } };
      cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    });
    filterWs.views = [{ state: "frozen", ySplit: 4 }];

    rows.forEach((r, idx) => {
      const xlRow = filterWs.getRow(5 + idx);
      xlRow.values = [
        String(r.complete_property_details || ""),
        String(r.deal_type || ""),
        String(r.customer_type || ""),
        String(r.customer_name || ""),
        String(r.phone_number || ""),
      ];
      xlRow.eachCell((cell) => {
        cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
        cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8E3" } } };
      });
    });

    // =========================================================================
    // Sheet 3: SALES REGISTER (deal-wise register for Monthly / Annual / Client / Project analysis)
    // =========================================================================
    if (!isTemplate) {
      const salesFilters = parseSalesFilters(searchParams);
      const salesDeals = filterSalesDeals(await loadAllSalesDeals(), {
        ...salesFilters,
        projectId:
          salesFilters.projectId ?? (projectId && projectId !== "All" ? Number(projectId) : undefined),
        dealType: salesFilters.dealType ?? (dealType && dealType !== "All" ? dealType : undefined),
        dealStatus:
          salesFilters.dealStatus ?? (dealStatus && dealStatus !== "All" ? dealStatus : undefined),
      });
      addSalesRegisterDetailSheet(wb, salesDeals);
    }

    const buf = await wb.xlsx.writeBuffer();
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const filename = isTemplate
      ? `growth-realtech-customer-data-bank-import-template.xlsx`
      : `growth-realtech-customer-data-bank-${includeSensitive ? "full" : "masked"}-${today}.xlsx`;

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: includeSensitive ? "EXPORT_FULL_EXCEL" : "EXPORT_TEMPLATE_EXCEL",
      entityType: "excel",
      details: `Exported ${rows.length} rows (${filename})`,
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent") || "",
    });

    return new NextResponse(Buffer.from(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (err) {
    return apiError(err, "Failed to export Customer Data Bank Excel file");
  }
}
