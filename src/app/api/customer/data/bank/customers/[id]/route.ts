import { NextRequest, NextResponse } from "next/server";
import { query, queryOne, execute } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import {
  ensureCustomerBankSchema,
  formatCompleteAddress,
  logCustomerBankAudit,
  normalizeEmailLower,
  packSensitiveIds,
  toIsoDateString,
  toUpperTrimmed,
} from "@/lib/customerBankDb";
import { cbUpdateCustomerSchema } from "@/lib/customerBankValidations";
import { apiError, getClientIp } from "@/lib/security";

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
    const customerId = Number(id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return NextResponse.json({ error: "Invalid customer ID" }, { status: 400 });
    }

    const rawCustomer = await queryOne<Record<string, unknown>>(
      `SELECT id, customer_code, customer_name, father_husband_name,
              gender, DATE_FORMAT(NULLIF(date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
              pan_masked, pan_encrypted, aadhaar_last4, aadhaar_masked, aadhaar_encrypted, aadhaar_consent_note,
              address_line1, address_line2, address_line3, city, district, state, pincode,
              complete_address, phone_number, email_id, photo_url, is_active, is_archived,
              created_at, updated_at
       FROM customer_bank_customers
       WHERE id = ?
       LIMIT 1`,
      [customerId]
    );

    if (!rawCustomer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const { pan_encrypted, aadhaar_encrypted, ...restCustomer } = rawCustomer;
    const panFull =
      decryptSensitiveText(pan_encrypted as string | null) ||
      (rawCustomer.pan_masked as string | null) ||
      null;
    const aadhaarFull =
      decryptSensitiveText(aadhaar_encrypted as string | null) ||
      (rawCustomer.aadhaar_masked as string | null) ||
      (rawCustomer.aadhaar_last4 ? `XXXX XXXX ${String(rawCustomer.aadhaar_last4)}` : null);
    const customer = {
      ...restCustomer,
      pan_masked: panFull,
      aadhaar_masked: aadhaarFull,
    };

    const deals = await query<Record<string, unknown>>(
      `SELECT dc.id AS deal_customer_id, dc.customer_type, dc.is_archived AS link_archived,
              d.id AS deal_id, d.deal_code, d.project_id, d.property_id,
              d.project_name_snapshot AS project_name, d.unit_number_snapshot AS unit_number,
              d.complete_property_details, d.property_type,
              d.property_size_display AS property_size, d.property_size_unit,
              d.deal_type, DATE_FORMAT(d.deal_date, '%Y-%m-%d') AS deal_date,
              d.deal_status, d.remarks, d.photo_urls, d.document_urls,
              DATE_FORMAT(d.created_at, '%Y-%m-%d %H:%i') AS deal_created_at,
              (SELECT GROUP_CONCAT(CONCAT(sp.sales_person_code, ' · ', sp.name) ORDER BY dsp.sort_order ASC, dsp.id ASC SEPARATOR ', ')
               FROM customer_bank_deal_sales_persons dsp
               JOIN customer_bank_sales_persons sp ON sp.id = dsp.sales_person_id
               WHERE dsp.deal_id = d.id) AS sales_person_names
       FROM customer_bank_deal_customers dc
       JOIN customer_bank_deals d ON d.id = dc.deal_id
       WHERE dc.customer_id = ? AND dc.is_archived = 0 AND d.is_archived = 0
       ORDER BY COALESCE(d.deal_date, DATE(d.created_at)) DESC, d.created_at DESC`,
      [customerId]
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

    // Fetch co-participants for all deals this customer belongs to
    const dealIds = deals.map((d) => Number(d.deal_id));
    let coParticipants: Array<Record<string, unknown>> = [];
    if (dealIds.length > 0) {
      const ph = dealIds.map(() => "?").join(",");
      coParticipants = await query<Record<string, unknown>>(
        `SELECT dc.deal_id, dc.customer_type, c.id AS customer_id, c.customer_code, c.customer_name, c.phone_number
         FROM customer_bank_deal_customers dc
         JOIN customer_bank_customers c ON c.id = dc.customer_id
         WHERE dc.deal_id IN (${ph}) AND dc.is_archived = 0 AND c.is_archived = 0`,
        dealIds
      );
    }

    return NextResponse.json(
      {
        customer,
        deals,
        coParticipants,
        stats: {
          noOfDeals: deals.length,
          lastDealDate,
          daysSinceLastDeal,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return apiError(err, "Failed to load customer details");
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.edit");
    await ensureCustomerBankSchema();

    const { id } = await context.params;
    const customerId = Number(id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return NextResponse.json({ error: "Invalid customer ID" }, { status: 400 });
    }

    const existing = await queryOne<Record<string, unknown>>(
      `SELECT * FROM customer_bank_customers WHERE id = ? LIMIT 1`,
      [customerId]
    );
    if (!existing) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = cbUpdateCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid customer fields" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const packed = packSensitiveIds({
      pan: toUpperTrimmed(d.pan_number),
      aadhaar: d.aadhaar_number,
      existing: {
        pan_masked: existing.pan_masked as string | null,
        pan_encrypted: existing.pan_encrypted as string | null,
        pan_hash: existing.pan_hash as string | null,
        aadhaar_last4: existing.aadhaar_last4 as string | null,
        aadhaar_masked: existing.aadhaar_masked as string | null,
        aadhaar_encrypted: existing.aadhaar_encrypted as string | null,
        aadhaar_hash: existing.aadhaar_hash as string | null,
      },
    });
    const upperName = toUpperTrimmed(d.customer_name) || "";
    const upperFather = toUpperTrimmed(d.father_husband_name);
    const upperAddr1 = toUpperTrimmed(d.address_line1);
    const upperAddr2 = toUpperTrimmed(d.address_line2);
    const upperAddr3 = toUpperTrimmed(d.address_line3);
    const upperCity = toUpperTrimmed(d.city);
    const upperDistrict = toUpperTrimmed(d.district);
    const upperState = toUpperTrimmed(d.state);
    const upperPin = toUpperTrimmed(d.pincode);
    const formattedAddress = formatCompleteAddress({
      address_line1: upperAddr1,
      address_line2: upperAddr2,
      address_line3: upperAddr3,
      city: upperCity,
      district: upperDistrict,
      state: upperState,
      pincode: upperPin,
      complete_address: d.complete_address,
    });
    const cleanDob = toIsoDateString(d.date_of_birth);
    const lowerEmail = normalizeEmailLower(d.email_id);

    await execute(
      `UPDATE customer_bank_customers
       SET customer_name = ?, father_husband_name = ?,
           gender = CASE WHEN ? = 1 THEN ? ELSE gender END,
           date_of_birth = CASE WHEN ? = 1 THEN ? ELSE date_of_birth END,
           pan_masked = ?, pan_encrypted = ?, pan_hash = ?,
           aadhaar_last4 = ?, aadhaar_masked = ?, aadhaar_encrypted = ?, aadhaar_hash = ?,
           aadhaar_consent_note = ?,
           address_line1 = CASE WHEN ? = 1 THEN ? ELSE address_line1 END,
           address_line2 = CASE WHEN ? = 1 THEN ? ELSE address_line2 END,
           address_line3 = CASE WHEN ? = 1 THEN ? ELSE address_line3 END,
           city = CASE WHEN ? = 1 THEN ? ELSE city END,
           district = CASE WHEN ? = 1 THEN ? ELSE district END,
           state = CASE WHEN ? = 1 THEN ? ELSE state END,
           pincode = CASE WHEN ? = 1 THEN ? ELSE pincode END,
           complete_address = ?, phone_number = ?, email_id = ?,
           photo_url = CASE WHEN ? = 1 THEN ? ELSE photo_url END,
           is_active = COALESCE(?, is_active),
           updated_by = ?
       WHERE id = ?`,
      [
        upperName,
        upperFather,
        d.gender !== undefined ? 1 : 0,
        d.gender?.trim() || null,
        d.date_of_birth !== undefined ? 1 : 0,
        cleanDob,
        packed.pan_masked,
        packed.pan_encrypted,
        packed.pan_hash,
        packed.aadhaar_last4,
        packed.aadhaar_masked,
        packed.aadhaar_encrypted,
        packed.aadhaar_hash,
        d.aadhaar_consent_note?.trim() || (existing.aadhaar_consent_note as string | null) || null,
        d.address_line1 !== undefined ? 1 : 0,
        upperAddr1,
        d.address_line2 !== undefined ? 1 : 0,
        upperAddr2,
        d.address_line3 !== undefined ? 1 : 0,
        upperAddr3,
        d.city !== undefined ? 1 : 0,
        upperCity,
        d.district !== undefined ? 1 : 0,
        upperDistrict,
        d.state !== undefined ? 1 : 0,
        upperState,
        d.pincode !== undefined ? 1 : 0,
        upperPin,
        formattedAddress,
        d.phone_number.trim(),
        lowerEmail,
        d.photo_url !== undefined ? 1 : 0,
        d.photo_url?.trim() || null,
        d.is_active ?? null,
        actor.id,
        customerId,
      ]
    );

    if (Array.isArray(d.deal_customer_updates)) {
      for (const u of d.deal_customer_updates) {
        await execute(
          `UPDATE customer_bank_deal_customers SET customer_type = ? WHERE id = ? AND customer_id = ?`,
          [u.customer_type, u.deal_customer_id, customerId]
        );
      }
    }

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "UPDATE_CUSTOMER",
      entityType: "customer",
      entityId: String(existing.customer_code),
      details: `Updated customer '${d.customer_name.trim()}' (${existing.customer_code})`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update customer");
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.archive");
    await ensureCustomerBankSchema();

    const { id } = await context.params;
    const customerId = Number(id);
    const body = await req.json();
    const archived = body?.is_archived ? 1 : 0;

    await execute(
      `UPDATE customer_bank_customers SET is_archived = ?, updated_by = ? WHERE id = ?`,
      [archived, actor.id, customerId]
    );

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: archived ? "ARCHIVE_CUSTOMER" : "RESTORE_CUSTOMER",
      entityType: "customer",
      entityId: customerId,
      details: `${archived ? "Archived" : "Restored"} customer #${customerId}`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update customer archive status");
  }
}
