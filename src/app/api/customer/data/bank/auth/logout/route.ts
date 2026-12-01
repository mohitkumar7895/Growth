import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  CUSTOMER_BANK_SESSION_COOKIE_NAME,
  getCurrentCustomerBankUser,
  logActivity,
} from "@/lib/auth";
import { logCustomerBankAudit } from "@/lib/customerBankDb";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const user = await getCurrentCustomerBankUser();
  const ip = getClientIp(req);
  if (user) {
    await logActivity({
      adminId: user.id,
      adminName: user.name,
      action: "LOGOUT_CUSTOMER_DATA_BANK",
      module: "customer_bank_auth",
      details: "Signed out of Customer Data Bank dashboard",
      ipAddress: ip,
    });
    await logCustomerBankAudit({
      actorId: user.id,
      actorName: user.name,
      actorRole: user.roleSlug,
      action: "LOGOUT",
      entityType: "auth",
      entityId: user.id,
      details: `Signed out from Customer Data Bank`,
      ipAddress: ip,
    });
  }
  await clearSessionCookie(CUSTOMER_BANK_SESSION_COOKIE_NAME);
  return NextResponse.json({ success: true });
}
