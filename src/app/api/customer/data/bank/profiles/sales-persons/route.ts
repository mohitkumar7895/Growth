import { NextRequest, NextResponse } from "next/server";
import { execute, query, queryOne } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import {
  allocateSequenceCode,
  ensureCustomerBankSchema,
  formatCompleteAddress,
  logCustomerBankAudit,
  normalizeEmailLower,
  packSensitiveIds,
  toIsoDateString,
  toUpperTrimmed,
  withTransaction,
} from "@/lib/customerBankDb";
import { cbProfileSchema } from "@/lib/customerBankValidations";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim() || "";
    const activeOnly = searchParams.get("activeOnly") === "1";
    const includeArchived = searchParams.get("includeArchived") === "1";

    const conds: string[] = [];
    const params: unknown[] = [];

    if (!includeArchived) conds.push("sp.is_archived = 0");
    if (activeOnly) conds.push("sp.is_active = 1");
    if (q) {
      conds.push(
        "(sp.sales_person_code LIKE ? OR sp.name LIKE ? OR sp.phone_number LIKE ? OR sp.email_id LIKE ?)"
      );
      const t = `%${q}%`;
      params.push(t, t, t, t);
    }

    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

    const rawSalesPersons = await query<Record<string, unknown>>(
      `SELECT sp.id, sp.sales_person_code, sp.name, sp.father_husband_name,
              sp.gender, DATE_FORMAT(NULLIF(sp.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
              sp.pan_masked, sp.pan_encrypted, sp.aadhaar_last4, sp.aadhaar_masked, sp.aadhaar_encrypted,
              sp.address_line1, sp.address_line2, sp.address_line3,
              sp.city, sp.district, sp.state, sp.pincode, sp.complete_address,
              sp.phone_number, sp.email_id, sp.photo_url,
              sp.is_active, sp.is_archived, sp.created_at, sp.updated_at,
              (SELECT COUNT(DISTINCT dsp.deal_id)
               FROM customer_bank_deal_sales_persons dsp
               JOIN customer_bank_deals d ON d.id = dsp.deal_id
               WHERE dsp.sales_person_id = sp.id AND d.is_archived = 0) AS deals_count,
              (SELECT DATE_FORMAT(MAX(COALESCE(NULLIF(d2.deal_date, '0000-00-00'), DATE(d2.created_at))), '%Y-%m-%d')
                FROM customer_bank_deal_sales_persons dsp2
                JOIN customer_bank_deals d2 ON d2.id = dsp2.deal_id
                WHERE dsp2.sales_person_id = sp.id AND d2.is_archived = 0) AS last_deal_date
       FROM customer_bank_sales_persons sp
       ${where}
       ORDER BY sp.id DESC
       LIMIT 300`,
      params
    );

    const salesPersons = rawSalesPersons.map((r) => {
      const { pan_encrypted, aadhaar_encrypted, ...rest } = r;
      const panFull = decryptSensitiveText(pan_encrypted as string | null) || (r.pan_masked as string | null) || null;
      const aadhaarFull =
        decryptSensitiveText(aadhaar_encrypted as string | null) ||
        (r.aadhaar_masked as string | null) ||
        (r.aadhaar_last4 ? `XXXX XXXX ${String(r.aadhaar_last4)}` : null);
      return {
        ...rest,
        pan_masked: panFull,
        aadhaar_masked: aadhaarFull,
      };
    });

    return NextResponse.json({ salesPersons }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err, "Failed to fetch Sales Person Codes");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.create");
    await ensureCustomerBankSchema();
    const body = await req.json();
    const ip = getClientIp(req);

    if (body?.action === "revealSensitive" && body?.id) {
      await requireCustomerBankUser("customer_bank.sensitive.view");
      const sp = await queryOne<{
        id: number;
        sales_person_code: string;
        pan_encrypted: string | null;
        pan_masked: string | null;
        aadhaar_encrypted: string | null;
        aadhaar_masked: string | null;
      }>(
        `SELECT id, sales_person_code, pan_encrypted, pan_masked, aadhaar_encrypted, aadhaar_masked
         FROM customer_bank_sales_persons WHERE id = ? LIMIT 1`,
        [Number(body.id)]
      );
      if (!sp) return NextResponse.json({ error: "Sales Person not found" }, { status: 404 });
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "VIEW_SENSITIVE_DATA",
        entityType: "sales_person",
        entityId: sp.sales_person_code,
        details: `Revealed sensitive PAN/Aadhaar for Sales Person ${sp.sales_person_code}`,
        ipAddress: ip,
      });
      return NextResponse.json({
        pan: decryptSensitiveText(sp.pan_encrypted) || sp.pan_masked,
        aadhaar: decryptSensitiveText(sp.aadhaar_encrypted) || sp.aadhaar_masked,
      });
    }

    const parsed = cbProfileSchema.safeParse({
      ...body,
      name: body?.name ?? body?.customer_name,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid Sales Person fields" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const packed = packSensitiveIds({
      pan: toUpperTrimmed(d.pan_number),
      aadhaar: d.aadhaar_number?.trim() || null,
    });
    const upperName = toUpperTrimmed(d.name) || "";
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
    const lowerEmail = normalizeEmailLower(d.email_id) || "";

    const created = await withTransaction(async (conn) => {
      const code = await allocateSequenceCode(conn, "SALES_PERSON");
      const [ins] = await conn.execute(
        `INSERT INTO customer_bank_sales_persons
         (sales_person_code, name, father_husband_name, gender, date_of_birth,
          pan_masked, pan_encrypted, pan_hash,
          aadhaar_last4, aadhaar_masked, aadhaar_encrypted, aadhaar_hash,
          address_line1, address_line2, address_line3, city, district, state, pincode,
          complete_address, phone_number, email_id, photo_url, is_active, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          upperName,
          upperFather,
          d.gender,
          cleanDob,
          packed.pan_masked,
          packed.pan_encrypted,
          packed.pan_hash,
          packed.aadhaar_last4,
          packed.aadhaar_masked,
          packed.aadhaar_encrypted,
          packed.aadhaar_hash,
          upperAddr1,
          upperAddr2,
          upperAddr3,
          upperCity,
          upperDistrict,
          upperState,
          upperPin,
          formattedAddress,
          d.phone_number.trim(),
          lowerEmail,
          d.photo_url?.trim() || null,
          d.is_active ?? 1,
          actor.id,
          actor.id,
        ]
      );
      return { id: (ins as { insertId: number }).insertId, sales_person_code: code };
    });

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "CREATE_SALES_PERSON",
      entityType: "sales_person",
      entityId: created.sales_person_code,
      details: `Created Sales Person ${created.sales_person_code} (${d.name.trim()})`,
      ipAddress: ip,
    });

    return NextResponse.json({ success: true, ...created }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create Sales Person Code");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.edit");
    await ensureCustomerBankSchema();
    const body = await req.json();
    const ip = getClientIp(req);
    const id = Number(body?.id);

    if (!id) {
      return NextResponse.json({ error: "Sales Person ID is required" }, { status: 400 });
    }

    const existing = await queryOne<Record<string, unknown>>(
      `SELECT * FROM customer_bank_sales_persons WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!existing) {
      return NextResponse.json({ error: "Sales Person not found" }, { status: 404 });
    }

    if (body?.action === "toggleActive") {
      const nextActive = body.is_active ? 1 : 0;
      await execute(
        `UPDATE customer_bank_sales_persons SET is_active = ?, updated_by = ? WHERE id = ?`,
        [nextActive, actor.id, id]
      );
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: nextActive ? "ACTIVATE_SALES_PERSON" : "DEACTIVATE_SALES_PERSON",
        entityType: "sales_person",
        entityId: String(existing.sales_person_code),
        details: `${nextActive ? "Activated" : "Marked Inactive"} Sales Person ${String(existing.sales_person_code)}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true, is_active: nextActive });
    }

    const parsed = cbProfileSchema.safeParse({
      ...body,
      name: body?.name ?? body?.customer_name,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid Sales Person fields" },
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
    const upperName = toUpperTrimmed(d.name) || "";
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
    const lowerEmail = normalizeEmailLower(d.email_id) || "";

    await execute(
      `UPDATE customer_bank_sales_persons
       SET name = ?, father_husband_name = ?, gender = ?, date_of_birth = ?,
           pan_masked = ?, pan_encrypted = ?, pan_hash = ?,
           aadhaar_last4 = ?, aadhaar_masked = ?, aadhaar_encrypted = ?, aadhaar_hash = ?,
           address_line1 = ?, address_line2 = ?, address_line3 = ?,
           city = ?, district = ?, state = ?, pincode = ?,
           complete_address = ?, phone_number = ?, email_id = ?,
           photo_url = CASE WHEN ? = 1 THEN ? ELSE photo_url END,
           is_active = ?, updated_by = ?
       WHERE id = ?`,
      [
        upperName,
        upperFather,
        d.gender,
        cleanDob,
        packed.pan_masked,
        packed.pan_encrypted,
        packed.pan_hash,
        packed.aadhaar_last4,
        packed.aadhaar_masked,
        packed.aadhaar_encrypted,
        packed.aadhaar_hash,
        upperAddr1,
        upperAddr2,
        upperAddr3,
        upperCity,
        upperDistrict,
        upperState,
        upperPin,
        formattedAddress,
        d.phone_number.trim(),
        lowerEmail,
        d.photo_url !== undefined ? 1 : 0,
        d.photo_url?.trim() || null,
        d.is_active ?? 1,
        actor.id,
        id,
      ]
    );

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "UPDATE_SALES_PERSON",
      entityType: "sales_person",
      entityId: String(existing.sales_person_code),
      details: `Updated Sales Person ${String(existing.sales_person_code)} (${d.name.trim()})`,
      ipAddress: ip,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update Sales Person Code");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.archive");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "Sales Person ID is required" }, { status: 400 });
    }

    const existing = await queryOne<{ id: number; sales_person_code: string; name: string }>(
      `SELECT id, sales_person_code, name FROM customer_bank_sales_persons WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!existing) {
      return NextResponse.json({ error: "Sales Person not found" }, { status: 404 });
    }

    const dealUse = await queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM customer_bank_deal_sales_persons WHERE sales_person_id = ?`,
      [id]
    );
    if (Number(dealUse?.cnt || 0) > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete ${existing.sales_person_code} because it is assigned to ${dealUse?.cnt} deal(s). Mark Inactive instead.`,
        },
        { status: 409 }
      );
    }

    await execute(`DELETE FROM customer_bank_sales_persons WHERE id = ?`, [id]);

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "DELETE_SALES_PERSON",
      entityType: "sales_person",
      entityId: existing.sales_person_code,
      details: `Deleted unused Sales Person '${existing.sales_person_code}' (${existing.name})`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to delete Sales Person Code");
  }
}
