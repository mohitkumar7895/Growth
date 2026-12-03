import { NextRequest, NextResponse } from "next/server";
import { query, queryOne, execute } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { generateSecureToken, sha256Token } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { cbFormLinkCreateSchema } from "@/lib/customerBankValidations";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildSharePayload(req: NextRequest, rawToken: string) {
  const configuredBase = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const requestOrigin = req.nextUrl?.origin || "http://localhost:3000";
  const baseUrl =
    configuredBase && !configuredBase.includes("localhost")
      ? configuredBase.replace(/\/$/, "")
      : requestOrigin.replace(/\/$/, "");

  const formUrl = `${baseUrl}/customer/data/bank/form/${rawToken}`;
  const whatsappMessage = [
    "Dear Customer,",
    "",
    "Greetings from Growth Realtech.",
    "",
    "Please complete your customer information using the secure form link below:",
    "",
    formUrl,
    "",
    "Kindly submit the required details.",
    "",
    "Thank you,",
    "Growth Realtech",
  ].join("\n");

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;
  return { formUrl, whatsappMessage, whatsappUrl };
}

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const dealId = searchParams.get("dealId");

    // Mark expired open links automatically
    await execute(
      `UPDATE customer_bank_form_links
       SET status = 'Expired'
       WHERE status IN ('Link Generated', 'Opened') AND expires_at < NOW()`
    );

    const conds: string[] = [];
    const params: unknown[] = [];
    if (dealId) {
      conds.push("l.deal_id = ?");
      params.push(Number(dealId));
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

    const links = await query(
      `SELECT l.id, l.token_prefix, COALESCE(l.target_type, 'deal_client') AS target_type,
              l.deal_id, l.customer_id, l.sales_person_id,
              l.customer_type, l.require_otp,
              l.collect_pan, l.collect_aadhaar, l.status, l.expires_at, l.opened_at,
              l.submitted_at, l.revoked_at, l.notes, l.created_at,
              d.deal_code, d.project_name_snapshot AS project_name,
              d.unit_number_snapshot AS unit_number, d.complete_property_details,
              c.customer_code, c.customer_name,
              sp.sales_person_code, sp.name AS sales_person_name,
              a.name AS created_by_name,
              s.id AS submission_id, s.reference_code
       FROM customer_bank_form_links l
       LEFT JOIN customer_bank_deals d ON d.id = l.deal_id
       LEFT JOIN customer_bank_customers c ON c.id = l.customer_id
       LEFT JOIN customer_bank_sales_persons sp ON sp.id = l.sales_person_id
       LEFT JOIN admins a ON a.id = l.created_by
       LEFT JOIN customer_bank_submissions s ON s.form_link_id = l.id
       ${where}
       ORDER BY l.created_at DESC
       LIMIT 150`,
      params
    );

    return NextResponse.json({ links }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err, "Failed to fetch client form links");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.links.manage");
    await ensureCustomerBankSchema();

    const body = await req.json();
    const parsed = cbFormLinkCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid link configuration" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    let dealCode: string | null = null;
    let profileCode: string | null = null;

    if (d.target_type === "deal_client" || d.deal_id) {
      if (!d.deal_id) {
        return NextResponse.json({ error: "Deal selection is required" }, { status: 400 });
      }
      const deal = await queryOne<{ id: number; deal_code: string; is_archived: number }>(
        `SELECT id, deal_code, is_archived FROM customer_bank_deals WHERE id = ? LIMIT 1`,
        [d.deal_id]
      );
      if (!deal || deal.is_archived) {
        return NextResponse.json({ error: "Active deal not found" }, { status: 404 });
      }
      dealCode = deal.deal_code;
    }

    if (d.customer_id) {
      const cust = await queryOne<{ id: number; customer_code: string }>(
        `SELECT id, customer_code FROM customer_bank_customers WHERE id = ? LIMIT 1`,
        [d.customer_id]
      );
      if (!cust) return NextResponse.json({ error: "Client Code not found" }, { status: 404 });
      profileCode = cust.customer_code;
    }

    if (d.sales_person_id) {
      const sp = await queryOne<{ id: number; sales_person_code: string }>(
        `SELECT id, sales_person_code FROM customer_bank_sales_persons WHERE id = ? LIMIT 1`,
        [d.sales_person_id]
      );
      if (!sp) return NextResponse.json({ error: "Sales Person Code not found" }, { status: 404 });
      profileCode = sp.sales_person_code;
    }

    const rawToken = generateSecureToken(32);
    const tokenHash = sha256Token(rawToken);
    const tokenPrefix = rawToken.slice(0, 10);

    const res = await execute(
      `INSERT INTO customer_bank_form_links
       (token_hash, token_prefix, target_type, deal_id, customer_id, sales_person_id,
        customer_type, require_otp, collect_pan, collect_aadhaar, status, expires_at, created_by, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Link Generated', DATE_ADD(NOW(), INTERVAL ? HOUR), ?, ?)`,
      [
        tokenHash,
        tokenPrefix,
        d.target_type,
        d.deal_id ?? null,
        d.customer_id ?? null,
        d.sales_person_id ?? null,
        d.customer_type,
        d.require_otp ? 1 : 0,
        d.collect_pan ? 1 : 0,
        d.collect_aadhaar ? 1 : 0,
        d.expiry_hours,
        actor.id,
        d.notes || null,
      ]
    );

    const share = buildSharePayload(req, rawToken);

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "GENERATE_CLIENT_LINK",
      entityType: "form_link",
      entityId: res.insertId,
      details: `Generated ${d.target_type} form link (${tokenPrefix}...) ${profileCode || dealCode || "New Profile"}, expires in ${d.expiry_hours}h`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(
      {
        success: true,
        id: res.insertId,
        tokenPrefix,
        targetType: d.target_type,
        dealCode,
        profileCode,
        customerType: d.customer_type,
        ...share,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return apiError(err, "Failed to generate secure client link");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.links.manage");
    await ensureCustomerBankSchema();

    const body = await req.json();
    const id = Number(body?.id);
    const action = String(body?.action || "");
    const ip = getClientIp(req);

    if (!id) {
      return NextResponse.json({ error: "Link ID is required" }, { status: 400 });
    }

    const existing = await queryOne<{
      id: number;
      target_type: string | null;
      deal_id: number | null;
      customer_id: number | null;
      sales_person_id: number | null;
      customer_type: "Buyer" | "Seller";
      require_otp: number;
      collect_pan: number;
      collect_aadhaar: number;
      notes: string | null;
      status: string;
    }>(`SELECT * FROM customer_bank_form_links WHERE id = ? LIMIT 1`, [id]);

    if (!existing) {
      return NextResponse.json({ error: "Form link not found" }, { status: 404 });
    }

    if (action === "revoke") {
      await execute(
        `UPDATE customer_bank_form_links SET status = 'Revoked', revoked_at = NOW() WHERE id = ?`,
        [id]
      );
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "REVOKE_CLIENT_LINK",
        entityType: "form_link",
        entityId: id,
        details: `Revoked client form link #${id}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true });
    }

    if (action === "regenerate") {
      // Revoke old hash and issue a clean new token hash for the same deal & customer role
      await execute(
        `UPDATE customer_bank_form_links
         SET status = CASE WHEN status IN ('Link Generated', 'Opened', 'Expired') THEN 'Revoked' ELSE status END,
             revoked_at = CASE WHEN status IN ('Link Generated', 'Opened', 'Expired') THEN NOW() ELSE revoked_at END
         WHERE id = ?`,
        [id]
      );

      const expiryHours = Math.min(720, Math.max(1, Number(body?.expiry_hours || 72)));
      const rawToken = generateSecureToken(32);
      const tokenHash = sha256Token(rawToken);
      const tokenPrefix = rawToken.slice(0, 10);

      const ins = await execute(
        `INSERT INTO customer_bank_form_links
         (token_hash, token_prefix, target_type, deal_id, customer_id, sales_person_id,
          customer_type, require_otp, collect_pan, collect_aadhaar, status, expires_at, created_by, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Link Generated', DATE_ADD(NOW(), INTERVAL ? HOUR), ?, ?)`,
        [
          tokenHash,
          tokenPrefix,
          existing.target_type || "deal_client",
          existing.deal_id ?? null,
          existing.customer_id ?? null,
          existing.sales_person_id ?? null,
          existing.customer_type,
          existing.require_otp,
          existing.collect_pan,
          existing.collect_aadhaar,
          expiryHours,
          actor.id,
          existing.notes,
        ]
      );

      const share = buildSharePayload(req, rawToken);
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "REGENERATE_CLIENT_LINK",
        entityType: "form_link",
        entityId: ins.insertId,
        details: `Regenerated link #${ins.insertId} replacing #${id}`,
        ipAddress: ip,
      });

      return NextResponse.json(
        {
          success: true,
          id: ins.insertId,
          tokenPrefix,
          ...share,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json({ error: "Unsupported link action" }, { status: 400 });
  } catch (err) {
    return apiError(err, "Failed to update client form link");
  }
}
