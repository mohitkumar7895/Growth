import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { ensureCustomerBankSchema } from "@/lib/customerBankDb";
import { apiError } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.logs.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim() || "";
    const action = searchParams.get("action")?.trim() || "";

    const conds: string[] = [];
    const params: unknown[] = [];

    if (action && action !== "All") {
      conds.push("action = ?");
      params.push(action);
    }
    if (q) {
      conds.push("(actor_name LIKE ? OR entity_type LIKE ? OR entity_id LIKE ? OR details LIKE ?)");
      const t = `%${q}%`;
      params.push(t, t, t, t);
    }

    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    const logs = await query(
      `SELECT * FROM customer_bank_audit_logs ${where} ORDER BY created_at DESC LIMIT 200`,
      params
    );

    return NextResponse.json({ logs }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err, "Failed to load Customer Data Bank audit logs");
  }
}
