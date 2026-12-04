import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import { ensureCustomerBankSchema } from "@/lib/customerBankDb";
import { apiError } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { id } = await context.params;
    const salesPersonId = Number(id);
    if (!Number.isInteger(salesPersonId) || salesPersonId <= 0) {
      return NextResponse.json({ error: "Invalid Sales Person ID" }, { status: 400 });
    }

    const rawSp = await queryOne<Record<string, unknown>>(
      `SELECT id, sales_person_code, name, father_husband_name,
              gender, DATE_FORMAT(NULLIF(date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
              pan_masked, pan_encrypted, aadhaar_last4, aadhaar_masked, aadhaar_encrypted,
              address_line1, address_line2, address_line3, city, district, state, pincode,
              complete_address, phone_number, email_id, photo_url, is_active, is_archived,
              created_at, updated_at
       FROM customer_bank_sales_persons
       WHERE id = ? LIMIT 1`,
      [salesPersonId]
    );

    if (!rawSp) {
      return NextResponse.json({ error: "Sales Person not found" }, { status: 404 });
    }

    const { pan_encrypted, aadhaar_encrypted, ...restSp } = rawSp;
    const panFull =
      decryptSensitiveText(pan_encrypted as string | null) ||
      (rawSp.pan_masked as string | null) ||
      null;
    const aadhaarFull =
      decryptSensitiveText(aadhaar_encrypted as string | null) ||
      (rawSp.aadhaar_masked as string | null) ||
      (rawSp.aadhaar_last4 ? `XXXX XXXX ${String(rawSp.aadhaar_last4)}` : null);
    const salesPerson = {
      ...restSp,
      pan_masked: panFull,
      aadhaar_masked: aadhaarFull,
    };

    const deals = await query<Record<string, unknown>>(
      `SELECT d.id AS deal_id, d.deal_code, d.project_id, d.property_id,
              d.project_name_snapshot AS project_name, d.unit_number_snapshot AS unit_number,
              d.complete_property_details, d.property_type,
              d.property_size_display AS property_size, d.property_size_unit,
              d.deal_type, DATE_FORMAT(NULLIF(d.deal_date, '0000-00-00'), '%Y-%m-%d') AS deal_date,
              d.deal_status, d.remarks,
              DATE_FORMAT(d.created_at, '%Y-%m-%d %H:%i') AS deal_created_at
       FROM customer_bank_deal_sales_persons dsp
       JOIN customer_bank_deals d ON d.id = dsp.deal_id
       WHERE dsp.sales_person_id = ? AND d.is_archived = 0
       ORDER BY COALESCE(d.deal_date, DATE(d.created_at)) DESC, d.created_at DESC`,
      [salesPersonId]
    );

    const dealDates = deals
      .map((d) => (d.deal_date ? String(d.deal_date) : d.deal_created_at ? String(d.deal_created_at).slice(0, 10) : null))
      .filter((x): x is string => Boolean(x))
      .sort()
      .reverse();
    const lastDealDate = dealDates[0] || null;
    const daysSinceLastDeal = lastDealDate
      ? Math.max(0, Math.floor((Date.now() - new Date(`${lastDealDate}T00:00:00`).getTime()) / 86_400_000))
      : null;

    const dealIds = deals.map((d) => Number(d.deal_id));
    let participants: Array<Record<string, unknown>> = [];
    if (dealIds.length > 0) {
      const ph = dealIds.map(() => "?").join(",");
      participants = await query<Record<string, unknown>>(
        `SELECT dc.deal_id, dc.customer_type, c.id AS customer_id, c.customer_code, c.customer_name, c.phone_number
         FROM customer_bank_deal_customers dc
         JOIN customer_bank_customers c ON c.id = dc.customer_id
         WHERE dc.deal_id IN (${ph}) AND dc.is_archived = 0 AND c.is_archived = 0`,
        dealIds
      );
    }

    return NextResponse.json(
      {
        salesPerson,
        deals,
        participants,
        stats: {
          noOfDeals: deals.length,
          lastDealDate,
          daysSinceLastDeal,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return apiError(err, "Failed to load Sales Person details");
  }
}
