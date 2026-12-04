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

    if (!includeArchived) conds.push("c.is_archived = 0");
    if (activeOnly) conds.push("c.is_active = 1");
    if (q) {
      conds.push(
        "(c.customer_code LIKE ? OR c.customer_name LIKE ? OR c.father_husband_name LIKE ? OR c.phone_number LIKE ? OR c.email_id LIKE ? OR c.complete_address LIKE ?)"
      );
      const t = `%${q}%`;
      params.push(t, t, t, t, t, t);
    }

    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

    const rawClients = await query<Record<string, unknown>>(
      `SELECT c.id, c.customer_code, c.customer_name, c.father_husband_name,
              c.gender, DATE_FORMAT(NULLIF(c.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
              c.pan_masked, c.pan_encrypted, c.aadhaar_last4, c.aadhaar_masked, c.aadhaar_encrypted,
              c.address_line1, c.address_line2, c.address_line3,
              c.city, c.district, c.state, c.pincode, c.complete_address,
              c.phone_number, c.email_id, c.photo_url,
              c.is_active, c.is_archived, c.created_at, c.updated_at,
              COALESCE(stats.deals_count, 0) AS deals_count,
              DATE_FORMAT(stats.last_deal_date, '%Y-%m-%d') AS last_deal_date,
              CASE
                WHEN stats.last_deal_date IS NOT NULL
                THEN GREATEST(0, DATEDIFF(CURDATE(), stats.last_deal_date))
                ELSE NULL
              END AS days_since_last_deal
       FROM customer_bank_customers c
       LEFT JOIN (
         SELECT dc.customer_id,
                COUNT(DISTINCT d.id) AS deals_count,
                MAX(COALESCE(d.deal_date, DATE(d.created_at))) AS last_deal_date
         FROM customer_bank_deal_customers dc
         JOIN customer_bank_deals d ON d.id = dc.deal_id
         WHERE dc.is_archived = 0 AND d.is_archived = 0
         GROUP BY dc.customer_id
       ) stats ON stats.customer_id = c.id
       ${where}
       ORDER BY c.id DESC
       LIMIT 500`,
      params
    );

    const clients = rawClients.map((r) => {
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

    return NextResponse.json({ clients }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err, "Failed to fetch Client Codes");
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
      const cust = await queryOne<{
        id: number;
        customer_code: string;
        pan_encrypted: string | null;
        pan_masked: string | null;
        aadhaar_encrypted: string | null;
        aadhaar_masked: string | null;
      }>(
        `SELECT id, customer_code, pan_encrypted, pan_masked, aadhaar_encrypted, aadhaar_masked
         FROM customer_bank_customers WHERE id = ? LIMIT 1`,
        [Number(body.id)]
      );
      if (!cust) return NextResponse.json({ error: "Client Code not found" }, { status: 404 });
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "VIEW_SENSITIVE_DATA",
        entityType: "customer",
        entityId: cust.customer_code,
        details: `Revealed sensitive PAN/Aadhaar from Client Register for ${cust.customer_code}`,
        ipAddress: ip,
      });
      return NextResponse.json({
        pan: decryptSensitiveText(cust.pan_encrypted) || cust.pan_masked,
        aadhaar: decryptSensitiveText(cust.aadhaar_encrypted) || cust.aadhaar_masked,
      });
    }

    const parsed = cbProfileSchema.safeParse({
      ...body,
      name: body?.customer_name ?? body?.name,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid Client Code fields" },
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
      const code = await allocateSequenceCode(conn, "CUSTOMER");
      const [ins] = await conn.execute(
        `INSERT INTO customer_bank_customers
         (customer_code, customer_name, father_husband_name, gender, date_of_birth,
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
      return { id: (ins as { insertId: number }).insertId, customer_code: code };
    });

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "CREATE_CLIENT_CODE",
      entityType: "customer",
      entityId: created.customer_code,
      details: `Created Client Code ${created.customer_code} (${d.name.trim()})`,
      ipAddress: ip,
    });

    return NextResponse.json({ success: true, ...created }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create Client Code");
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
      return NextResponse.json({ error: "Client ID is required" }, { status: 400 });
    }

    const existing = await queryOne<Record<string, unknown>>(
      `SELECT * FROM customer_bank_customers WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!existing) {
      return NextResponse.json({ error: "Client Code not found" }, { status: 404 });
    }

    if (body?.action === "toggleActive") {
      const nextActive = body.is_active ? 1 : 0;
      await execute(
        `UPDATE customer_bank_customers SET is_active = ?, updated_by = ? WHERE id = ?`,
        [nextActive, actor.id, id]
      );
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: nextActive ? "ACTIVATE_CLIENT_CODE" : "DEACTIVATE_CLIENT_CODE",
        entityType: "customer",
        entityId: String(existing.customer_code),
        details: `${nextActive ? "Activated" : "Marked Inactive"} Client Code ${String(existing.customer_code)}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true, is_active: nextActive });
    }

    const parsed = cbProfileSchema.safeParse({
      ...body,
      name: body?.customer_name ?? body?.name,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid Client Code fields" },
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
      `UPDATE customer_bank_customers
       SET customer_name = ?, father_husband_name = ?, gender = ?, date_of_birth = ?,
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
      action: "UPDATE_CLIENT_CODE",
      entityType: "customer",
      entityId: String(existing.customer_code),
      details: `Updated Client Code ${String(existing.customer_code)} (${d.name.trim()})`,
      ipAddress: ip,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update Client Code");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.archive");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "Client ID is required" }, { status: 400 });
    }

    const existing = await queryOne<{ id: number; customer_code: string; customer_name: string }>(
      `SELECT id, customer_code, customer_name FROM customer_bank_customers WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!existing) {
      return NextResponse.json({ error: "Client Code not found" }, { status: 404 });
    }

    const dealUse = await queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM customer_bank_deal_customers dc
       JOIN customer_bank_deals d ON d.id = dc.deal_id
       WHERE dc.customer_id = ? AND dc.is_archived = 0 AND d.is_archived = 0`,
      [id]
    );
    if (Number(dealUse?.cnt || 0) > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete ${existing.customer_code} because it is linked to ${dealUse?.cnt} deal(s). Mark Inactive instead, or remove them from the deal first.`,
        },
        { status: 409 }
      );
    }

    await execute(`DELETE FROM customer_bank_customers WHERE id = ?`, [id]);

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "DELETE_CLIENT_CODE",
      entityType: "customer",
      entityId: existing.customer_code,
      details: `Deleted unused Client Code '${existing.customer_code}' (${existing.customer_name})`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to delete Client Code");
  }
}
