import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import {
  clearAdminAuthCache,
  createSessionToken,
  CUSTOMER_BANK_SESSION_COOKIE_NAME,
  getCurrentCustomerBankUser,
  hashPassword,
  logLoginEvent,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { logCustomerBankAudit } from "@/lib/customerBankDb";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const admin = await getCurrentCustomerBankUser();
    if (!admin) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await req.json();
    const currentPassword = String(body?.currentPassword || "");
    const newPassword = String(body?.newPassword || "");

    if (!currentPassword || newPassword.length < 8) {
      return NextResponse.json(
        { error: "Current password and a strong new password (min 8 characters) are required." },
        { status: 400 }
      );
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { error: "New password must be different from your current password." },
        { status: 400 }
      );
    }

    const row = await queryOne<{
      id: number;
      password_hash: string;
      session_version: number;
    }>(`SELECT id, password_hash, COALESCE(session_version, 1) AS session_version FROM admins WHERE id = ? LIMIT 1`, [
      admin.id,
    ]);

    if (!row) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const ok = await verifyPassword(currentPassword, row.password_hash);
    if (!ok) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 });
    }

    const newHash = await hashPassword(newPassword);
    const nextSv = Number(row.session_version || 1) + 1;
    await execute(
      `UPDATE admins
       SET password_hash = ?, must_change_password = 0, session_version = ?
       WHERE id = ?`,
      [newHash, nextSv, admin.id]
    );

    const newToken = await createSessionToken({
      id: admin.id,
      email: admin.email,
      username: admin.username,
      roleSlug: admin.roleSlug,
      sessionVersion: nextSv,
    });
    await setSessionCookie(newToken, CUSTOMER_BANK_SESSION_COOKIE_NAME);
    clearAdminAuthCache(admin.id);

    const ip = getClientIp(req);
    await logLoginEvent({
      adminId: admin.id,
      identifier: admin.username || admin.email,
      status: "PASSWORD_CHANGED",
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || "",
      portal: "customer_data_bank",
    });
    await logCustomerBankAudit({
      actorId: admin.id,
      actorName: admin.name,
      actorRole: admin.roleSlug,
      action: "CHANGE_PASSWORD",
      entityType: "user",
      entityId: admin.id,
      details: "Updated account password and rotated session token",
      ipAddress: ip,
    });

    return NextResponse.json({
      success: true,
      message: "Password updated successfully.",
    });
  } catch (err) {
    return apiError(err, "Failed to update password");
  }
}
