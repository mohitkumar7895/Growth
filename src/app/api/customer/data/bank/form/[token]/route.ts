import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import { sha256Token } from "@/lib/crypto";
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
import { cbClientFormSubmitSchema } from "@/lib/customerBankValidations";
import { apiError, checkRateLimit, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    await ensureCustomerBankSchema();
    const { token } = await context.params;
    if (!token || token.length < 16) {
      return NextResponse.json({ error: "Invalid link", linkStatus: "Invalid" }, { status: 404 });
    }

    const tokenHash = sha256Token(token);
    const link = await queryOne<{
      id: number;
      target_type: string | null;
      deal_id: number | null;
      customer_id: number | null;
      sales_person_id: number | null;
      customer_type: "Buyer" | "Seller";
      require_otp: number;
      collect_pan: number;
      collect_aadhaar: number;
      status: string;
      expires_at: string;
      deal_code: string | null;
      project_name_snapshot: string | null;
      unit_number_snapshot: string | null;
      complete_property_details: string | null;
      property_type: string | null;
      property_size_display: string | null;
      property_size_unit: string | null;
      deal_type: string | null;
      deal_date: string | null;
      deal_status: string | null;
      deal_archived: number | null;
      customer_code: string | null;
      sales_person_code: string | null;
    }>(
      `SELECT l.id, COALESCE(l.target_type, 'deal_client') AS target_type,
              l.deal_id, l.customer_id, l.sales_person_id,
              l.customer_type, l.require_otp, l.collect_pan, l.collect_aadhaar,
              l.status, l.expires_at,
              d.deal_code, d.project_name_snapshot, d.unit_number_snapshot,
              d.complete_property_details, d.property_type, d.property_size_display,
              d.property_size_unit, d.deal_type, DATE_FORMAT(d.deal_date, '%Y-%m-%d') AS deal_date,
              d.deal_status, d.is_archived AS deal_archived,
              c.customer_code,
              sp.sales_person_code
       FROM customer_bank_form_links l
       LEFT JOIN customer_bank_deals d ON d.id = l.deal_id
       LEFT JOIN customer_bank_customers c ON c.id = l.customer_id
       LEFT JOIN customer_bank_sales_persons sp ON sp.id = l.sales_person_id
       WHERE l.token_hash = ?
       LIMIT 1`,
      [tokenHash]
    );

    if (!link || (link.deal_id && link.deal_archived)) {
      return NextResponse.json(
        { error: "This form link is invalid or no longer exists.", linkStatus: "Invalid" },
        { status: 404 }
      );
    }

    if (link.status === "Revoked") {
      return NextResponse.json(
        { error: "This link has been revoked by Growth Realtech.", linkStatus: "Revoked" },
        { status: 410 }
      );
    }

    if (
      ["Submitted", "Under Review", "Approved", "Rejected"].includes(link.status)
    ) {
      const sub = await queryOne<{ reference_code: string }>(
        `SELECT reference_code FROM customer_bank_submissions WHERE form_link_id = ? LIMIT 1`,
        [link.id]
      );
      return NextResponse.json(
        {
          error: "Your information has already been submitted through this link.",
          linkStatus: link.status,
          referenceCode: sub?.reference_code || null,
        },
        { status: 409 }
      );
    }

    if (link.status === "Expired" || new Date(link.expires_at).getTime() < Date.now()) {
      if (link.status !== "Expired") {
        await execute(`UPDATE customer_bank_form_links SET status = 'Expired' WHERE id = ?`, [
          link.id,
        ]);
      }
      return NextResponse.json(
        { error: "This secure form link has expired. Please request a fresh link from Growth Realtech.", linkStatus: "Expired" },
        { status: 410 }
      );
    }

    if (link.status === "Link Generated") {
      await execute(
        `UPDATE customer_bank_form_links SET status = 'Opened', opened_at = COALESCE(opened_at, NOW()) WHERE id = ? AND status = 'Link Generated'`,
        [link.id]
      );
    }

    // NEVER return other buyers/sellers or internal CRM notes!
    return NextResponse.json(
      {
        valid: true,
        targetType: link.target_type || "deal_client",
        profileCode: link.customer_code || link.sales_person_code || null,
        linkStatus: link.status === "Link Generated" ? "Opened" : link.status,
        expiresAt: link.expires_at,
        customerType: link.customer_type,
        requireOtp: Boolean(link.require_otp),
        collectPan: Boolean(link.collect_pan),
        collectAadhaar: Boolean(link.collect_aadhaar),
        deal: link.deal_id
          ? {
              dealCode: link.deal_code,
              projectName: link.project_name_snapshot,
              unitNumber: link.unit_number_snapshot,
              completePropertyDetails: link.complete_property_details,
              propertyType: link.property_type,
              propertySize: link.property_size_display,
              propertySizeUnit: link.property_size_unit,
              dealType: link.deal_type,
              dealDate: link.deal_date,
              dealStatus: link.deal_status,
            }
          : null,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err) {
    return apiError(err, "Unable to validate form link");
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    await ensureCustomerBankSchema();
    const ip = getClientIp(req);
    const limit = checkRateLimit(`cb-client-submit:${ip}`, 10, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many submission attempts. Please wait briefly." },
        { status: 429 }
      );
    }

    const { token } = await context.params;
    if (!token || token.length < 16) {
      return NextResponse.json({ error: "Invalid link" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = cbClientFormSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please complete all required fields." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const tokenHash = sha256Token(token);

    const outcome = await withTransaction(async (conn) => {
      const [linkRows] = await conn.execute(
        `SELECT * FROM customer_bank_form_links WHERE token_hash = ? FOR UPDATE`,
        [tokenHash]
      );
      const link = (linkRows as Array<Record<string, unknown>>)[0];
      if (!link) throw new Error("NOT_FOUND:This form link is invalid.");
      if (link.status === "Revoked") throw new Error("GONE:This form link has been revoked.");
      if (link.status === "Expired" || new Date(String(link.expires_at)).getTime() < Date.now()) {
        await conn.execute(`UPDATE customer_bank_form_links SET status = 'Expired' WHERE id = ?`, [
          Number(link.id),
        ]);
        throw new Error("GONE:This form link has expired.");
      }
      if (
        ["Submitted", "Under Review", "Approved", "Rejected"].includes(String(link.status))
      ) {
        throw new Error("CONFLICT:This form has already been submitted.");
      }

      // Check optional OTP verification requirement
      let otpVerified = 0;
      if (Number(link.require_otp) === 1) {
        if (!d.otp_verification_token) {
          throw new Error("VALIDATION:OTP verification is required before submitting.");
        }
        const [otpRows] = await conn.execute(
          `SELECT id FROM otp_verifications
           WHERE verification_token = ? AND is_verified = 1
             AND created_at >= DATE_SUB(NOW(), INTERVAL 30 MINUTE)
           LIMIT 1`,
          [d.otp_verification_token]
        );
        const otpRec = (otpRows as Array<{ id: number }>)[0];
        if (!otpRec) {
          throw new Error("VALIDATION:OTP verification expired or invalid. Please re-verify.");
        }
        await conn.execute(`UPDATE otp_verifications SET verification_token = NULL WHERE id = ?`, [
          otpRec.id,
        ]);
        otpVerified = 1;
      }

      const packed = packSensitiveIds({
        pan: toUpperTrimmed(d.pan_number),
        aadhaar: d.aadhaar_number?.trim() || null,
      });

      const refCode = await allocateSequenceCode(conn, "SUBMISSION");
      const upperName = toUpperTrimmed(d.customer_name) || "";
      const upperFather = toUpperTrimmed(d.father_husband_name);
      const lowerEmail = normalizeEmailLower(d.email_id) || "";
      const upperAddr1 = toUpperTrimmed(d.address_line1);
      const upperAddr2 = toUpperTrimmed(d.address_line2);
      const upperAddr3 = toUpperTrimmed(d.address_line3);
      const upperCity = toUpperTrimmed(d.city);
      const upperDistrict = toUpperTrimmed(d.district);
      const upperState = toUpperTrimmed(d.state);
      const upperPin = toUpperTrimmed(d.pincode);
      const formattedAddr =
        formatCompleteAddress({
          address_line1: upperAddr1,
          address_line2: upperAddr2,
          address_line3: upperAddr3,
          city: upperCity,
          district: upperDistrict,
          state: upperState,
          pincode: upperPin,
          complete_address: d.complete_address,
        }) || "";
      const cleanDob = toIsoDateString(d.date_of_birth);

      const [ins] = await conn.execute(
        `INSERT INTO customer_bank_submissions
         (reference_code, form_link_id, target_type, deal_id, customer_id, sales_person_id,
          customer_type, customer_name, father_husband_name,
          phone_number, email_id, gender, date_of_birth, photo_url,
          address_line1, address_line2, address_line3, city, district, state, pincode,
          complete_address, pan_masked, pan_encrypted, pan_hash,
          aadhaar_last4, aadhaar_masked, aadhaar_encrypted, aadhaar_hash,
          otp_verified, consent_given, submission_ip, review_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'Submitted')`,
        [
          refCode,
          Number(link.id),
          String(link.target_type || "deal_client"),
          link.deal_id ? Number(link.deal_id) : null,
          link.customer_id ? Number(link.customer_id) : null,
          link.sales_person_id ? Number(link.sales_person_id) : null,
          String(link.customer_type || "Buyer"),
          upperName,
          upperFather,
          d.phone_number.trim(),
          lowerEmail,
          d.gender?.trim() || null,
          cleanDob,
          d.photo_url?.trim() || null,
          upperAddr1,
          upperAddr2,
          upperAddr3,
          upperCity,
          upperDistrict,
          upperState,
          upperPin,
          formattedAddr,
          packed.pan_masked,
          packed.pan_encrypted,
          packed.pan_hash,
          packed.aadhaar_last4,
          packed.aadhaar_masked,
          packed.aadhaar_encrypted,
          packed.aadhaar_hash,
          otpVerified,
          ip,
        ]
      );

      await conn.execute(
        `UPDATE customer_bank_form_links
         SET status = 'Submitted', submitted_at = NOW()
         WHERE id = ?`,
        [Number(link.id)]
      );

      // Notify internal CRM dashboard cleanly (without PII in notification message)
      await conn.execute(
        `INSERT INTO notifications (title, message, type, link_url)
         VALUES (?, ?, 'enquiry', '/customer/data/bank')`,
        [
          "Client Form Submission Pending Review",
          `Reference ${refCode} (${String(link.customer_type)}) has been submitted and awaits approval.`,
        ]
      );

      return { id: (ins as { insertId: number }).insertId, referenceCode: refCode };
    });

    await logCustomerBankAudit({
      actorName: "Client Form Portal",
      actorRole: "client",
      action: "CLIENT_FORM_SUBMITTED",
      entityType: "submission",
      entityId: outcome.referenceCode,
      details: `External client submission ${outcome.referenceCode} entered pending review queue`,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || "",
    });

    return NextResponse.json(
      {
        success: true,
        referenceCode: outcome.referenceCode,
        message: "Thank you. Your details have been submitted securely to Growth Realtech for verification.",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof Error) {
      if (err.message.startsWith("NOT_FOUND:")) {
        return NextResponse.json({ error: err.message.slice(10) }, { status: 404 });
      }
      if (err.message.startsWith("GONE:")) {
        return NextResponse.json({ error: err.message.slice(5) }, { status: 410 });
      }
      if (err.message.startsWith("CONFLICT:")) {
        return NextResponse.json({ error: err.message.slice(9) }, { status: 409 });
      }
      if (err.message.startsWith("VALIDATION:")) {
        return NextResponse.json({ error: err.message.slice(11) }, { status: 400 });
      }
    }
    return apiError(err, "Failed to submit client form");
  }
}
