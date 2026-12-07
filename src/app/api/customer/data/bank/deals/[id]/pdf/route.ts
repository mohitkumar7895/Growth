import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { generateDealSummaryPdf } from "@/lib/dealPdf";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseJsonList<T>(raw: unknown): T[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { id } = await context.params;
    const dealId = Number(id);
    if (!Number.isInteger(dealId) || dealId <= 0) {
      return NextResponse.json({ error: "Invalid deal ID" }, { status: 400 });
    }

    const deal = await queryOne<Record<string, unknown>>(
      `SELECT *, DATE_FORMAT(deal_date, '%Y-%m-%d') AS formatted_deal_date,
              DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS formatted_created_at
       FROM customer_bank_deals WHERE id = ? LIMIT 1`,
      [dealId]
    );
    if (!deal) {
      return NextResponse.json({ error: "Deal not found" }, { status: 404 });
    }

    const [participants, salesPersons] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT dc.customer_type, c.customer_code, c.customer_name, c.father_husband_name, c.gender,
                DATE_FORMAT(NULLIF(c.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
                c.phone_number, c.email_id,
                c.pan_masked, c.pan_encrypted, c.aadhaar_masked, c.aadhaar_encrypted, c.aadhaar_last4, c.complete_address
         FROM customer_bank_deal_customers dc
         JOIN customer_bank_customers c ON c.id = dc.customer_id
         WHERE dc.deal_id = ? AND dc.is_archived = 0
         ORDER BY FIELD(dc.customer_type, 'Buyer', 'Seller'), dc.sort_order ASC, dc.id ASC`,
        [dealId]
      ),
      query<Record<string, unknown>>(
        `SELECT sp.sales_person_code, sp.name, sp.father_husband_name, sp.gender,
                DATE_FORMAT(NULLIF(sp.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
                sp.phone_number, sp.email_id, sp.pan_masked, sp.pan_encrypted,
                sp.aadhaar_masked, sp.aadhaar_encrypted, sp.aadhaar_last4, sp.complete_address
         FROM customer_bank_deal_sales_persons dsp
         JOIN customer_bank_sales_persons sp ON sp.id = dsp.sales_person_id
         WHERE dsp.deal_id = ?
         ORDER BY dsp.sort_order ASC, dsp.id ASC`,
        [dealId]
      ),
    ]);

    const photos = parseJsonList<string>(deal.photo_urls);
    const documents = parseJsonList<{ name: string; url: string }>(deal.document_urls);

    const pdfBuf = generateDealSummaryPdf({
      dealCode: String(deal.deal_code),
      projectName: String(deal.project_name_snapshot || ""),
      unitNumber: String(deal.unit_number_snapshot || ""),
      completePropertyDetails: String(deal.complete_property_details || ""),
      propertyType: String(deal.property_type || ""),
      propertySize: deal.property_size_display
        ? `${deal.property_size_display} ${deal.property_size_unit || ""}`.trim()
        : "—",
      dealType: String(deal.deal_type || ""),
      dealDate: String(deal.formatted_deal_date || "Pending"),
      dealStatus: String(deal.deal_status || ""),
      createdAt: String(deal.formatted_created_at || deal.created_at || ""),
      remarks: String(deal.remarks || ""),
      salesPersons: salesPersons.map((sp) => ({
        code: String(sp.sales_person_code),
        name: String(sp.name),
        phone: sp.phone_number ? String(sp.phone_number) : null,
        email: sp.email_id ? String(sp.email_id) : null,
        fatherHusbandName: sp.father_husband_name ? String(sp.father_husband_name) : null,
        gender: sp.gender ? String(sp.gender) : null,
        dateOfBirth: sp.date_of_birth ? String(sp.date_of_birth) : null,
        panNumber:
          decryptSensitiveText(sp.pan_encrypted as string | null) ||
          (sp.pan_masked ? String(sp.pan_masked) : null),
        aadhaarNumber:
          decryptSensitiveText(sp.aadhaar_encrypted as string | null) ||
          (sp.aadhaar_masked ? String(sp.aadhaar_masked) : null) ||
          (sp.aadhaar_last4 ? `XXXX XXXX ${String(sp.aadhaar_last4)}` : null),
        address: sp.complete_address ? String(sp.complete_address) : null,
      })),
      participants: participants.map((p) => {
        const panFull =
          decryptSensitiveText(p.pan_encrypted as string | null) ||
          (p.pan_masked ? String(p.pan_masked) : null);
        const aadhaarFull =
          decryptSensitiveText(p.aadhaar_encrypted as string | null) ||
          (p.aadhaar_masked ? String(p.aadhaar_masked) : null) ||
          (p.aadhaar_last4 ? `XXXX XXXX ${String(p.aadhaar_last4)}` : null);
        return {
          role: String(p.customer_type),
          code: String(p.customer_code),
          name: String(p.customer_name),
          phone: String(p.phone_number || ""),
          email: p.email_id ? String(p.email_id) : null,
          fatherHusbandName: p.father_husband_name ? String(p.father_husband_name) : null,
          gender: p.gender ? String(p.gender) : null,
          dateOfBirth: p.date_of_birth ? String(p.date_of_birth) : null,
          panMasked: panFull,
          aadhaarMasked: aadhaarFull,
          address: p.complete_address ? String(p.complete_address) : null,
        };
      }),
      photosCount: photos.length,
      documents,
    });

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "DOWNLOAD_DEAL_PDF",
      entityType: "deal",
      entityId: String(deal.deal_code),
      details: `Downloaded PDF summary for ${String(deal.deal_code)}`,
      ipAddress: getClientIp(req),
    });

    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${String(deal.deal_code)}-Deal-Summary.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return apiError(err, "Failed to generate Deal PDF");
  }
}
