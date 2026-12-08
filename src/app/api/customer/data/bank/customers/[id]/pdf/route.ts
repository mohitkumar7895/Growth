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
    const customerId = Number(id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return NextResponse.json({ error: "Invalid customer ID" }, { status: 400 });
    }

    const customer = await queryOne<Record<string, unknown>>(
      `SELECT id, customer_code, customer_name, father_husband_name,
              gender, DATE_FORMAT(NULLIF(date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
              pan_masked, pan_encrypted, aadhaar_last4, aadhaar_masked, aadhaar_encrypted,
              complete_address, phone_number, email_id, photo_url, is_active, is_archived,
              city, district, state, pincode,
              DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at_fmt
       FROM customer_bank_customers
       WHERE id = ? LIMIT 1`,
      [customerId]
    );

    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const deals = await query<Record<string, unknown>>(
      `SELECT dc.customer_type,
              d.deal_code,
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
              (SELECT GROUP_CONCAT(CONCAT(sp.sales_person_code, ' - ', sp.name) SEPARATOR ', ')
                 FROM customer_bank_deal_sales_persons dsp
                 JOIN customer_bank_sales_persons sp ON sp.id = dsp.sales_person_id
                WHERE dsp.deal_id = d.id) AS sales_person_names,
              (SELECT GROUP_CONCAT(CONCAT(dc2.customer_type, ': ', c2.customer_code, ' - ', c2.customer_name, ' (', c2.phone_number, ')') SEPARATOR ', ')
                 FROM customer_bank_deal_customers dc2
                 JOIN customer_bank_customers c2 ON c2.id = dc2.customer_id
                WHERE dc2.deal_id = d.id AND dc2.is_archived = 0 AND dc2.customer_id <> dc.customer_id) AS other_participants,
              DATE_FORMAT(d.created_at, '%Y-%m-%d') AS deal_created_date
       FROM customer_bank_deal_customers dc
       JOIN customer_bank_deals d ON d.id = dc.deal_id
       WHERE dc.customer_id = ? AND dc.is_archived = 0 AND d.is_archived = 0
       ORDER BY COALESCE(d.deal_date, DATE(d.created_at)) DESC, d.created_at DESC`,
      [customerId]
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
      decryptSensitiveText(customer.pan_encrypted as string | null) ||
      (customer.pan_masked as string | null) ||
      null;
    const aadhaarFull =
      decryptSensitiveText(customer.aadhaar_encrypted as string | null) ||
      (customer.aadhaar_masked as string | null) ||
      (customer.aadhaar_last4 ? `XXXX XXXX ${String(customer.aadhaar_last4)}` : null);

    const photo = await loadPdfPhoto(customer.photo_url ? String(customer.photo_url) : null);

    const pdfBuf = generateProfile360Pdf({
      photo,
      kind: "CLIENT 360",
      profileCode: String(customer.customer_code),
      name: String(customer.customer_name || ""),
      fatherHusbandName: customer.father_husband_name ? String(customer.father_husband_name) : null,
      phoneNumber: String(customer.phone_number || ""),
      emailId: customer.email_id ? String(customer.email_id) : null,
      gender: customer.gender ? String(customer.gender) : null,
      dateOfBirth: customer.date_of_birth ? String(customer.date_of_birth) : null,
      panNumber: panFull,
      aadhaarNumber: aadhaarFull,
      completeAddress: customer.complete_address ? String(customer.complete_address) : null,
      city: customer.city ? String(customer.city) : null,
      district: customer.district ? String(customer.district) : null,
      state: customer.state ? String(customer.state) : null,
      pincode: customer.pincode ? String(customer.pincode) : null,
      hasPhoto: Boolean(customer.photo_url),
      statusText: customer.is_archived ? "Archived" : Number(customer.is_active ?? 1) === 1 ? "Active" : "Inactive",
      createdAt: customer.created_at_fmt ? String(customer.created_at_fmt) : null,
      kpis: {
        noOfDeals: deals.length,
        lastDealDate,
        daysSinceLastDeal,
      },
      deals: deals.map((d) => ({
        dealCode: String(d.deal_code),
        role: d.customer_type ? String(d.customer_type) : null,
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
      action: "DOWNLOAD_CUSTOMER_360_PDF",
      entityType: "customer",
      entityId: String(customer.customer_code),
      details: `Downloaded Customer 360 PDF for ${String(customer.customer_code)}`,
      ipAddress: getClientIp(req),
    });

    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${String(customer.customer_code)}-Customer-360.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return apiError(err, "Failed to generate Customer 360 PDF");
  }
}
