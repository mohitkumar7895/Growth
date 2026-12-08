import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { generateProfile360Pdf } from "@/lib/dealPdf";
import { loadPdfPhoto } from "@/lib/pdfPhoto";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { id } = await context.params;
    const salesPersonId = Number(id);
    if (!Number.isInteger(salesPersonId) || salesPersonId <= 0) {
      return NextResponse.json({ error: "Invalid Sales Person ID" }, { status: 400 });
    }

    const sp = await queryOne<Record<string, unknown>>(
      `SELECT id, sales_person_code, name, father_husband_name,
              gender, DATE_FORMAT(NULLIF(date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
              pan_masked, pan_encrypted, aadhaar_last4, aadhaar_masked, aadhaar_encrypted,
              complete_address, phone_number, email_id, photo_url, is_active, is_archived,
              city, district, state, pincode,
              DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at_fmt
       FROM customer_bank_sales_persons
       WHERE id = ? LIMIT 1`,
      [salesPersonId]
    );

    if (!sp) {
      return NextResponse.json({ error: "Sales Person not found" }, { status: 404 });
    }

    const deals = await query<Record<string, unknown>>(
      `SELECT d.deal_code,
              d.project_name_snapshot AS project_name,
              d.unit_number_snapshot AS unit_number,
              d.property_type,
              d.property_size_display AS property_size,
              d.property_size_unit,
              d.deal_type,
              DATE_FORMAT(NULLIF(d.deal_date, '0000-00-00'), '%Y-%m-%d') AS deal_date,
              d.deal_status,
              d.complete_property_details,
              DATE_FORMAT(d.created_at, '%Y-%m-%d %H:%i') AS deal_created_at,
              (SELECT GROUP_CONCAT(CONCAT(dc2.customer_type, ': ', c2.customer_code, ' - ', c2.customer_name, ' (', c2.phone_number, ')') SEPARATOR ', ')
                 FROM customer_bank_deal_customers dc2
                 JOIN customer_bank_customers c2 ON c2.id = dc2.customer_id
                WHERE dc2.deal_id = d.id AND dc2.is_archived = 0) AS other_participants,
              (SELECT GROUP_CONCAT(CONCAT(sp2.sales_person_code, ' - ', sp2.name) SEPARATOR ', ')
                 FROM customer_bank_deal_sales_persons dsp2
                 JOIN customer_bank_sales_persons sp2 ON sp2.id = dsp2.sales_person_id
                WHERE dsp2.deal_id = d.id) AS sales_person_names,
              DATE_FORMAT(d.created_at, '%Y-%m-%d') AS deal_created_date
       FROM customer_bank_deal_sales_persons dsp
       JOIN customer_bank_deals d ON d.id = dsp.deal_id
       WHERE dsp.sales_person_id = ? AND d.is_archived = 0
       ORDER BY COALESCE(d.deal_date, DATE(d.created_at)) DESC, d.created_at DESC`,
      [salesPersonId]
    );

    const dealDates = deals
      .map((d) => (d.deal_date ? String(d.deal_date) : d.deal_created_date ? String(d.deal_created_date) : null))
      .filter((x): x is string => Boolean(x))
      .sort()
      .reverse();
    const lastDealDate = dealDates[0] || null;
    const daysSinceLastDeal = lastDealDate
      ? Math.max(0, Math.floor((Date.now() - new Date(`${lastDealDate}T00:00:00`).getTime()) / 86_400_000))
      : null;

    const panFull =
      decryptSensitiveText(sp.pan_encrypted as string | null) ||
      (sp.pan_masked as string | null) ||
      null;
    const aadhaarFull =
      decryptSensitiveText(sp.aadhaar_encrypted as string | null) ||
      (sp.aadhaar_masked as string | null) ||
      (sp.aadhaar_last4 ? `XXXX XXXX ${String(sp.aadhaar_last4)}` : null);

    const photo = await loadPdfPhoto(sp.photo_url ? String(sp.photo_url) : null);

    const pdfBuf = generateProfile360Pdf({
      photo,
      kind: "SALES PERSON 360",
      profileCode: String(sp.sales_person_code),
      name: String(sp.name || ""),
      fatherHusbandName: sp.father_husband_name ? String(sp.father_husband_name) : null,
      phoneNumber: String(sp.phone_number || ""),
      emailId: sp.email_id ? String(sp.email_id) : null,
      gender: sp.gender ? String(sp.gender) : null,
      dateOfBirth: sp.date_of_birth ? String(sp.date_of_birth) : null,
      panNumber: panFull,
      aadhaarNumber: aadhaarFull,
      completeAddress: sp.complete_address ? String(sp.complete_address) : null,
      city: sp.city ? String(sp.city) : null,
      district: sp.district ? String(sp.district) : null,
      state: sp.state ? String(sp.state) : null,
      pincode: sp.pincode ? String(sp.pincode) : null,
      hasPhoto: Boolean(sp.photo_url),
      statusText: sp.is_archived ? "Archived" : Number(sp.is_active ?? 1) === 1 ? "Active" : "Inactive",
      createdAt: sp.created_at_fmt ? String(sp.created_at_fmt) : null,
      kpis: {
        noOfDeals: deals.length,
        lastDealDate,
        daysSinceLastDeal,
      },
      deals: deals.map((d) => ({
        dealCode: String(d.deal_code),
        role: "Assigned Sales Person",
        projectName: String(d.project_name || ""),
        unitNumber: String(d.unit_number || ""),
        propertyType: String(d.property_type || ""),
        propertySize: d.property_size ? `${d.property_size} ${d.property_size_unit || ""}`.trim() : null,
        dealType: String(d.deal_type || ""),
        dealStatus: String(d.deal_status || ""),
        dealDate: d.deal_date ? String(d.deal_date) : null,
        propertyDetails: d.complete_property_details ? String(d.complete_property_details) : null,
        createdAt: d.deal_created_at ? String(d.deal_created_at) : null,
        salesPersons: d.sales_person_names ? String(d.sales_person_names) : null,
        otherParticipants: d.other_participants ? String(d.other_participants) : null,
      })),
    });

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "DOWNLOAD_SALES_PERSON_360_PDF",
      entityType: "sales_person",
      entityId: String(sp.sales_person_code),
      details: `Downloaded Sales Person 360 PDF for ${String(sp.sales_person_code)}`,
      ipAddress: getClientIp(req),
    });

    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${String(sp.sales_person_code)}-SalesPerson-360.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return apiError(err, "Failed to generate Sales Person 360 PDF");
  }
}
