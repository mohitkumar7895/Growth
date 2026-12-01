import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import {
  clearAdminAuthCache,
  createSessionToken,
  CUSTOMER_BANK_SESSION_COOKIE_NAME,
  logActivity,
  logLoginEvent,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { loginSchema } from "@/lib/validations";
import { apiError, checkRateLimit, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const ua = req.headers.get("user-agent") || "";
    const limit = checkRateLimit(`cb-login:${ip}`, 15, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    await ensureCustomerBankSchema();

    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please enter username/email and password" },
        { status: 400 }
      );
    }

    const identifier = (parsed.data.identifier || parsed.data.email || "").trim().toLowerCase();

    const admin = await queryOne<{
      id: number;
      name: string;
      username: string | null;
      email: string;
      password_hash: string;
      role_id: number;
      role_slug: string;
      role_name: string;
      is_active: number;
      must_change_password: number;
      session_version: number;
    }>(
      `SELECT a.id, a.name, a.username, a.email, a.password_hash, a.role_id, a.is_active,
              COALESCE(a.must_change_password, 0) AS must_change_password,
              COALESCE(a.session_version, 1) AS session_version,
              r.slug AS role_slug, r.name AS role_name
       FROM admins a
       JOIN roles r ON r.id = a.role_id
       WHERE LOWER(a.email) = ? OR LOWER(COALESCE(a.username, '')) = ?
       LIMIT 1`,
      [identifier, identifier]
    );

    if (!admin || !admin.is_active) {
      await logLoginEvent({
        adminId: admin?.id ?? null,
        identifier,
        status: "FAILED",
        ipAddress: ip,
        userAgent: ua,
        portal: "customer_data_bank",
      });
      return NextResponse.json(
        { error: "Invalid username/email or password" },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, admin.password_hash);
    if (!valid) {
      await logLoginEvent({
        adminId: admin.id,
        identifier,
        status: "FAILED",
        ipAddress: ip,
        userAgent: ua,
        portal: "customer_data_bank",
      });
      return NextResponse.json(
        { error: "Invalid username/email or password" },
        { status: 401 }
      );
    }

    const token = await createSessionToken({
      id: admin.id,
      email: admin.email,
      username: admin.username,
      roleSlug: admin.role_slug,
      sessionVersion: Number(admin.session_version || 1),
    });
    await setSessionCookie(token, CUSTOMER_BANK_SESSION_COOKIE_NAME);
    clearAdminAuthCache(admin.id);

    await execute("UPDATE admins SET last_login_at = NOW() WHERE id = ?", [admin.id]);

    await logLoginEvent({
      adminId: admin.id,
      identifier,
      status: "SUCCESS",
      ipAddress: ip,
      userAgent: ua,
      portal: "customer_data_bank",
    });

    await logActivity({
      adminId: admin.id,
      adminName: admin.name,
      action: "LOGIN_CUSTOMER_DATA_BANK",
      module: "customer_bank_auth",
      details: `Signed into Customer Data Bank from ${ip}`,
      ipAddress: ip,
    });

    await logCustomerBankAudit({
      actorId: admin.id,
      actorName: admin.name,
      actorRole: admin.role_slug,
      action: "LOGIN",
      entityType: "auth",
      entityId: admin.id,
      details: `Signed in as '${admin.username || admin.email}'`,
      ipAddress: ip,
      userAgent: ua,
    });

    return NextResponse.json({
      success: true,
      user: {
        id: admin.id,
        name: admin.name,
        username: admin.username,
        email: admin.email,
        roleSlug: admin.role_slug,
        roleName: admin.role_name,
        mustChangePassword: Boolean(admin.must_change_password),
      },
    });
  } catch (err) {
    return apiError(err, "Authentication failed");
  }
}
