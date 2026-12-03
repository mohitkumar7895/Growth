import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import {
  allocateSequenceCode,
  ensureCustomerBankSchema,
  formatCompleteAddress,
  logCustomerBankAudit,
  packSensitiveIds,
  withTransaction,
} from "@/lib/customerBankDb";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.submissions.review");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const revealId = searchParams.get("revealId");

    // Authorized sensitive PAN/Aadhaar decryption on a submission before approval
    if (revealId) {
      await requireCustomerBankUser("customer_bank.sensitive.view");
      const sub = await queryOne<{
        id: number;
        reference_code: string;
        pan_encrypted: string | null;
        pan_masked: string | null;
        aadhaar_encrypted: string | null;
        aadhaar_masked: string | null;
      }>(
        `SELECT id, reference_code, pan_encrypted, pan_masked, aadhaar_encrypted, aadhaar_masked
         FROM customer_bank_submissions WHERE id = ? LIMIT 1`,
        [Number(revealId)]
      );
      if (!sub) return NextResponse.json({ error: "Submission not found" }, { status: 404 });

      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "VIEW_SUBMISSION_SENSITIVE",
        entityType: "submission",
        entityId: sub.reference_code,
        details: `Viewed unmasked PAN/Aadhaar in review queue for ${sub.reference_code}`,
        ipAddress: getClientIp(req),
      });

      return NextResponse.json(
        {
          pan: decryptSensitiveText(sub.pan_encrypted) || sub.pan_masked,
          aadhaar: decryptSensitiveText(sub.aadhaar_encrypted) || sub.aadhaar_masked,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const status = searchParams.get("status");
    const conds: string[] = [];
    const params: unknown[] = [];
    if (status && status !== "All") {
      conds.push("s.review_status = ?");
      params.push(status);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

    const submissions = await query(
      `SELECT s.id, s.reference_code, s.form_link_id,
              COALESCE(s.target_type, 'deal_client') AS target_type,
              s.deal_id, s.customer_id, s.sales_person_id, s.customer_type,
              s.customer_name, s.father_husband_name, s.phone_number, s.email_id,
              s.gender, DATE_FORMAT(s.date_of_birth, '%Y-%m-%d') AS date_of_birth,
              s.photo_url, s.address_line1, s.address_line2, s.address_line3,
              s.city, s.district, s.state, s.pincode,
              s.complete_address, s.pan_masked, s.aadhaar_masked, s.aadhaar_last4,
              s.otp_verified, s.consent_given, s.review_status, s.review_notes,
              s.approved_customer_id, s.approved_sales_person_id, s.created_at,
              d.deal_code, d.project_name_snapshot AS project_name,
              d.unit_number_snapshot AS unit_number, d.complete_property_details,
              d.deal_type, DATE_FORMAT(d.deal_date, '%Y-%m-%d') AS deal_date, d.deal_status,
              c.customer_code,
              sp.sales_person_code
       FROM customer_bank_submissions s
       LEFT JOIN customer_bank_deals d ON d.id = s.deal_id
       LEFT JOIN customer_bank_customers c ON c.id = s.customer_id
       LEFT JOIN customer_bank_sales_persons sp ON sp.id = s.sales_person_id
       ${where}
       ORDER BY FIELD(s.review_status, 'Submitted', 'Under Review', 'Approved', 'Rejected'), s.created_at DESC
       LIMIT 150`,
      params
    );

    return NextResponse.json(
      { submissions },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return apiError(err, "Failed to load client form submissions");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.submissions.review");
    await ensureCustomerBankSchema();

    const body = await req.json();
    const id = Number(body?.id);
    const action = String(body?.action || "");
    const ip = getClientIp(req);

    if (!id) {
      return NextResponse.json({ error: "Submission ID is required" }, { status: 400 });
    }

    if (action === "markUnderReview" || action === "reject") {
      const nextReviewStatus = action === "reject" ? "Rejected" : "Under Review";
      const sub = await withTransaction(async (conn) => {
        const [rows] = await conn.execute(
          `SELECT id, reference_code, form_link_id, review_status
           FROM customer_bank_submissions WHERE id = ? FOR UPDATE`,
          [id]
        );
        const existing = (rows as Array<Record<string, unknown>>)[0];
        if (!existing) throw new Error("NOT_FOUND:Submission not found");
        if (existing.review_status === "Approved") {
          throw new Error("CONFLICT:Already approved submissions cannot be rejected");
        }

        await conn.execute(
          `UPDATE customer_bank_submissions
           SET review_status = ?, review_notes = ?, reviewed_by = ?, reviewed_at = NOW()
           WHERE id = ?`,
          [nextReviewStatus, body.review_notes || null, actor.id, id]
        );
        await conn.execute(
          `UPDATE customer_bank_form_links SET status = ? WHERE id = ?`,
          [nextReviewStatus, Number(existing.form_link_id)]
        );
        return existing;
      });

      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: action === "reject" ? "REJECT_SUBMISSION" : "REVIEW_SUBMISSION",
        entityType: "submission",
        entityId: String(sub.reference_code),
        details: `${nextReviewStatus}: ${body.review_notes || ""}`,
        ipAddress: ip,
      });

      return NextResponse.json({ success: true });
    }

    if (action === "approve") {
      const approved = await withTransaction(async (conn) => {
        const [rows] = await conn.execute(
          `SELECT * FROM customer_bank_submissions WHERE id = ? FOR UPDATE`,
          [id]
        );
        const sub = (rows as Array<Record<string, unknown>>)[0];
        if (!sub) throw new Error("NOT_FOUND:Submission not found");
        if (sub.review_status === "Approved" || sub.approved_customer_id || sub.approved_sales_person_id) {
          throw new Error("CONFLICT:This submission has already been approved and saved.");
        }
        if (sub.review_status === "Rejected") {
          throw new Error("CONFLICT:Rejected submissions cannot be approved directly.");
        }

        const targetType = String(sub.target_type || "deal_client");
        const name = String(body.customer_name || sub.customer_name).trim();
        const father = (body.father_husband_name ?? sub.father_husband_name)
          ? String(body.father_husband_name ?? sub.father_husband_name).trim()
          : null;
        const phone = String(body.phone_number || sub.phone_number).trim();
        const email = (body.email_id ?? sub.email_id)
          ? String(body.email_id ?? sub.email_id).trim()
          : null;
        const gender = (body.gender ?? sub.gender) ? String(body.gender ?? sub.gender).trim() : null;
        const dob = (body.date_of_birth ?? sub.date_of_birth)
          ? String(body.date_of_birth ?? sub.date_of_birth).slice(0, 10)
          : null;
        const photoUrl = (body.photo_url ?? sub.photo_url) ? String(body.photo_url ?? sub.photo_url).trim() : null;
        const addrObj = {
          address_line1: (sub.address_line1 as string | null) || null,
          address_line2: (sub.address_line2 as string | null) || null,
          address_line3: (sub.address_line3 as string | null) || null,
          city: (sub.city as string | null) || null,
          district: (sub.district as string | null) || null,
          state: (sub.state as string | null) || null,
          pincode: (sub.pincode as string | null) || null,
          complete_address: String(body.complete_address || sub.complete_address || "").trim(),
        };
        const address = formatCompleteAddress(addrObj) || addrObj.complete_address;
        const customerType = body.customer_type === "Seller" || body.customer_type === "Buyer"
          ? body.customer_type
          : String(sub.customer_type || "Buyer");

        const packed = packSensitiveIds({
          pan: body.pan_number !== undefined ? body.pan_number : undefined,
          aadhaar: body.aadhaar_number !== undefined ? body.aadhaar_number : undefined,
          existing: {
            pan_masked: sub.pan_masked as string | null,
            pan_encrypted: sub.pan_encrypted as string | null,
            pan_hash: sub.pan_hash as string | null,
            aadhaar_last4: sub.aadhaar_last4 as string | null,
            aadhaar_masked: sub.aadhaar_masked as string | null,
            aadhaar_encrypted: sub.aadhaar_encrypted as string | null,
            aadhaar_hash: sub.aadhaar_hash as string | null,
          },
        });

        let customerId: number | null = null;
        let customerCode = "";
        let salesPersonId: number | null = null;
        let salesPersonCode = "";

        if (targetType === "sales_person") {
          if (sub.sales_person_id) {
            salesPersonId = Number(sub.sales_person_id);
            const [spRows] = await conn.execute(
              `SELECT sales_person_code FROM customer_bank_sales_persons WHERE id = ? LIMIT 1`,
              [salesPersonId]
            );
            salesPersonCode = String((spRows as Array<{ sales_person_code: string }>)[0]?.sales_person_code || "");
            await conn.execute(
              `UPDATE customer_bank_sales_persons
               SET name = ?, father_husband_name = ?, gender = COALESCE(?, gender),
                   date_of_birth = COALESCE(?, date_of_birth),
                   photo_url = COALESCE(?, photo_url),
                   pan_masked = ?, pan_encrypted = ?, pan_hash = ?,
                   aadhaar_last4 = ?, aadhaar_masked = ?, aadhaar_encrypted = ?, aadhaar_hash = ?,
                   address_line1 = COALESCE(?, address_line1), address_line2 = COALESCE(?, address_line2),
                   address_line3 = COALESCE(?, address_line3), city = COALESCE(?, city),
                   district = COALESCE(?, district), state = COALESCE(?, state), pincode = COALESCE(?, pincode),
                   complete_address = ?, phone_number = ?, email_id = ?, updated_by = ?
               WHERE id = ?`,
              [
                name, father, gender, dob, photoUrl,
                packed.pan_masked, packed.pan_encrypted, packed.pan_hash,
                packed.aadhaar_last4, packed.aadhaar_masked, packed.aadhaar_encrypted, packed.aadhaar_hash,
                addrObj.address_line1, addrObj.address_line2, addrObj.address_line3,
                addrObj.city, addrObj.district, addrObj.state, addrObj.pincode,
                address, phone, email, actor.id, salesPersonId,
              ]
            );
          } else {
            salesPersonCode = await allocateSequenceCode(conn, "SALES_PERSON");
            const [insSp] = await conn.execute(
              `INSERT INTO customer_bank_sales_persons
               (sales_person_code, name, father_husband_name, gender, date_of_birth, photo_url,
                pan_masked, pan_encrypted, pan_hash,
                aadhaar_last4, aadhaar_masked, aadhaar_encrypted, aadhaar_hash,
                address_line1, address_line2, address_line3, city, district, state, pincode,
                complete_address, phone_number, email_id, is_active, created_by, updated_by)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
              [
                salesPersonCode, name, father, gender, dob, photoUrl,
                packed.pan_masked, packed.pan_encrypted, packed.pan_hash,
                packed.aadhaar_last4, packed.aadhaar_masked, packed.aadhaar_encrypted, packed.aadhaar_hash,
                addrObj.address_line1, addrObj.address_line2, addrObj.address_line3,
                addrObj.city, addrObj.district, addrObj.state, addrObj.pincode,
                address, phone, email, actor.id, actor.id,
              ]
            );
            salesPersonId = (insSp as { insertId: number }).insertId;
          }
        } else {
          if (sub.customer_id) {
            customerId = Number(sub.customer_id);
            const [cRows] = await conn.execute(
              `SELECT customer_code FROM customer_bank_customers WHERE id = ? LIMIT 1`,
              [customerId]
            );
            customerCode = String((cRows as Array<{ customer_code: string }>)[0]?.customer_code || "");
            await conn.execute(
              `UPDATE customer_bank_customers
               SET customer_name = ?, father_husband_name = ?, gender = COALESCE(?, gender),
                   date_of_birth = COALESCE(?, date_of_birth),
                   photo_url = COALESCE(?, photo_url),
                   pan_masked = ?, pan_encrypted = ?, pan_hash = ?,
                   aadhaar_last4 = ?, aadhaar_masked = ?, aadhaar_encrypted = ?, aadhaar_hash = ?,
                   address_line1 = COALESCE(?, address_line1), address_line2 = COALESCE(?, address_line2),
                   address_line3 = COALESCE(?, address_line3), city = COALESCE(?, city),
                   district = COALESCE(?, district), state = COALESCE(?, state), pincode = COALESCE(?, pincode),
                   complete_address = ?, phone_number = ?, email_id = ?, updated_by = ?
               WHERE id = ?`,
              [
                name, father, gender, dob, photoUrl,
                packed.pan_masked, packed.pan_encrypted, packed.pan_hash,
                packed.aadhaar_last4, packed.aadhaar_masked, packed.aadhaar_encrypted, packed.aadhaar_hash,
                addrObj.address_line1, addrObj.address_line2, addrObj.address_line3,
                addrObj.city, addrObj.district, addrObj.state, addrObj.pincode,
                address, phone, email, actor.id, customerId,
              ]
            );
          } else {
            customerCode = await allocateSequenceCode(conn, "CUSTOMER");
            const [insCust] = await conn.execute(
              `INSERT INTO customer_bank_customers
               (customer_code, customer_name, father_husband_name, gender, date_of_birth, photo_url,
                pan_masked, pan_encrypted, pan_hash,
                aadhaar_last4, aadhaar_masked, aadhaar_encrypted, aadhaar_hash,
                address_line1, address_line2, address_line3, city, district, state, pincode,
                complete_address, phone_number, email_id, is_active, created_by, updated_by)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
              [
                customerCode, name, father, gender, dob, photoUrl,
                packed.pan_masked, packed.pan_encrypted, packed.pan_hash,
                packed.aadhaar_last4, packed.aadhaar_masked, packed.aadhaar_encrypted, packed.aadhaar_hash,
                addrObj.address_line1, addrObj.address_line2, addrObj.address_line3,
                addrObj.city, addrObj.district, addrObj.state, addrObj.pincode,
                address, phone, email, actor.id, actor.id,
              ]
            );
            customerId = (insCust as { insertId: number }).insertId;
          }

          if (sub.deal_id) {
            await conn.execute(
              `INSERT IGNORE INTO customer_bank_deal_customers
               (deal_id, customer_id, customer_type, sort_order, is_archived, created_by)
               VALUES (?, ?, ?, 99, 0, ?)`,
              [sub.deal_id, customerId, customerType, actor.id]
            );
          }
        }

        await conn.execute(
          `UPDATE customer_bank_submissions
           SET review_status = 'Approved', review_notes = ?, reviewed_by = ?, reviewed_at = NOW(),
               approved_customer_id = ?, approved_sales_person_id = ?
           WHERE id = ?`,
          [body.review_notes || null, actor.id, customerId, salesPersonId, id]
        );

        await conn.execute(
          `UPDATE customer_bank_form_links SET status = 'Approved' WHERE id = ?`,
          [Number(sub.form_link_id)]
        );

        return {
          reference_code: String(sub.reference_code),
          customerId,
          customerCode: customerCode || salesPersonCode,
          salesPersonId,
          salesPersonCode,
          dealId: sub.deal_id ? Number(sub.deal_id) : null,
        };
      });

      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "APPROVE_SUBMISSION",
        entityType: "submission",
        entityId: approved.reference_code,
        details: `Approved ${approved.reference_code} -> Created ${approved.customerCode} on Deal #${approved.dealId}`,
        ipAddress: ip,
      });

      return NextResponse.json({ success: true, ...approved });
    }

    return NextResponse.json({ error: "Invalid review action" }, { status: 400 });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message.startsWith("NOT_FOUND:")) {
        return NextResponse.json({ error: err.message.slice(10) }, { status: 404 });
      }
      if (err.message.startsWith("CONFLICT:")) {
        return NextResponse.json({ error: err.message.slice(9) }, { status: 409 });
      }
    }
    return apiError(err, "Failed to process client submission");
  }
}
