import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { apiError, checkRateLimit, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // Explicit authorization check: only users with customer_bank.sensitive.view can decrypt PAN/Aadhaar
    const actor = await requireCustomerBankUser("customer_bank.sensitive.view");
    await ensureCustomerBankSchema();

    const ip = getClientIp(req);
    const limit = checkRateLimit(`cb-sensitive:${actor.id}`, 30, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Sensitive access rate limit exceeded. Please wait briefly." },
        { status: 429 }
      );
    }

    const { id } = await context.params;
    const customerId = Number(id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return NextResponse.json({ error: "Invalid customer ID" }, { status: 400 });
    }

    const row = await queryOne<{
      id: number;
      customer_code: string;
      customer_name: string;
      pan_encrypted: string | null;
      pan_masked: string | null;
      aadhaar_encrypted: string | null;
      aadhaar_masked: string | null;
      aadhaar_last4: string | null;
    }>(
      `SELECT id, customer_code, customer_name, pan_encrypted, pan_masked, aadhaar_encrypted, aadhaar_masked, aadhaar_last4
       FROM customer_bank_customers
       WHERE id = ?
       LIMIT 1`,
      [customerId]
    );

    if (!row) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const pan = decryptSensitiveText(row.pan_encrypted) || row.pan_masked || null;
    const decryptedAadhaar = decryptSensitiveText(row.aadhaar_encrypted);
    const aadhaar =
      decryptedAadhaar ||
      row.aadhaar_masked ||
      (row.aadhaar_last4 ? `XXXX XXXX ${row.aadhaar_last4}` : null);

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "VIEW_SENSITIVE_FIELDS",
      entityType: "customer",
      entityId: row.customer_code,
      details: `Explicitly viewed unmasked PAN/Aadhaar for ${row.customer_code} (${row.customer_name})`,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || "",
    });

    return NextResponse.json(
      {
        customer_code: row.customer_code,
        pan,
        aadhaar,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err) {
    return apiError(err, "Failed to access sensitive details");
  }
}
