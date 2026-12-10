import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { query, queryOne, execute } from "./db";
import { ensureCustomerBankSchema } from "./customerBankDb";

export const SESSION_COOKIE_NAME =
  process.env.SESSION_COOKIE_NAME || "gr_admin_session";
export const CUSTOMER_BANK_SESSION_COOKIE_NAME =
  process.env.CUSTOMER_BANK_SESSION_COOKIE_NAME || "gr_customer_bank_session";

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ||
    "growth-realtech-dev-fallback-secret-change-in-production-64chars";
  return new TextEncoder().encode(secret);
}

export interface AdminSessionUser {
  id: number;
  name: string;
  username: string | null;
  email: string;
  roleId: number;
  roleSlug: string;
  roleName: string;
  permissions: string[];
  avatarUrl: string | null;
  mustChangePassword: boolean;
  sessionVersion: number;
}

const ADMIN_AUTH_CACHE_TTL_MS = 120_000;
declare global {
  // eslint-disable-next-line no-var
  var adminAuthCache: Map<number, { user: AdminSessionUser; expiresAt: number }> | undefined;
}
const authCache =
  globalThis.adminAuthCache ??
  new Map<number, { user: AdminSessionUser; expiresAt: number }>();
globalThis.adminAuthCache = authCache;

export function clearAdminAuthCache(adminId?: number) {
  if (typeof adminId === "number") {
    authCache.delete(adminId);
  } else {
    authCache.clear();
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSessionToken(payload: {
  id: number;
  email: string;
  username?: string | null;
  roleSlug: string;
  sessionVersion?: number;
}): Promise<string> {
  return new SignJWT({
    sub: String(payload.id),
    email: payload.email,
    username: payload.username || "",
    role: payload.roleSlug,
    sv: payload.sessionVersion ?? 1,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<{
  id: number;
  email: string;
  roleSlug: string;
  sv: number;
} | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.sub || !payload.email || !payload.role) return null;
    return {
      id: Number(payload.sub),
      email: String(payload.email),
      roleSlug: String(payload.role),
      sv: typeof payload.sv === "number" ? payload.sv : 1,
    };
  } catch {
    return null;
  }
}

function shouldUseSecureCookie(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "";
  return siteUrl.startsWith("https://");
}

export async function setSessionCookie(
  token: string,
  cookieName: string = SESSION_COOKIE_NAME
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(cookieName, token, {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(
  cookieName: string = SESSION_COOKIE_NAME
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(cookieName, "", {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

async function resolveSessionUserByCookie(
  cookieName: string
): Promise<AdminSessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(cookieName)?.value;
  if (!token) return null;

  const decoded = await verifySessionToken(token);
  if (!decoded) return null;

  try {
    await ensureCustomerBankSchema();
  } catch (schemaErr) {
    console.error("[Auth] Schema ensure warning:", schemaErr);
  }

  const now = Date.now();
  const cached = authCache.get(decoded.id);
  if (
    cached &&
    cached.expiresAt > now &&
    cached.user.sessionVersion === decoded.sv
  ) {
    return cached.user;
  }

  let admin: {
    id: number;
    name: string;
    username: string | null;
    email: string;
    role_id: number;
    role_slug: string;
    role_name: string;
    avatar_url: string | null;
    is_active: number;
    must_change_password: number;
    session_version: number;
  } | null = null;

  try {
    admin = await queryOne(
      `SELECT a.id, a.name, a.username, a.email, a.role_id, a.avatar_url, a.is_active,
              COALESCE(a.must_change_password, 0) AS must_change_password,
              COALESCE(a.session_version, 1) AS session_version,
              r.slug AS role_slug, r.name AS role_name
       FROM admins a
       JOIN roles r ON r.id = a.role_id
       WHERE a.id = ? AND a.is_active = 1
       LIMIT 1`,
      [decoded.id]
    );
  } catch (err) {
    console.error("[Auth] Admin lookup error:", err);
    return null;
  }

  if (!admin || Number(admin.session_version) !== Number(decoded.sv)) {
    authCache.delete(decoded.id);
    return null;
  }

  let rolePermRows: Array<{ slug: string }> = [];
  let userOverrideRows: Array<{ slug: string; effect: "allow" | "deny" }> = [];
  try {
    [rolePermRows, userOverrideRows] = await Promise.all([
      query<{ slug: string }>(
        `SELECT p.slug
         FROM permissions p
         JOIN role_permissions rp ON rp.permission_id = p.id
         WHERE rp.role_id = ?`,
        [admin.role_id]
      ),
      query<{ slug: string; effect: "allow" | "deny" }>(
        `SELECT p.slug, aup.effect
         FROM admin_user_permissions aup
         JOIN permissions p ON p.id = aup.permission_id
         WHERE aup.admin_id = ?`,
        [admin.id]
      ).catch(() => []),
    ]);
  } catch (permErr) {
    console.error("[Auth] Permissions lookup warning:", permErr);
  }

  const permSet = new Set(rolePermRows.map((p) => p.slug));
  for (const ov of userOverrideRows) {
    if (ov.effect === "allow") permSet.add(ov.slug);
    if (ov.effect === "deny") permSet.delete(ov.slug);
  }

  const user: AdminSessionUser = {
    id: admin.id,
    name: admin.name,
    username: admin.username || null,
    email: admin.email,
    roleId: admin.role_id,
    roleSlug: admin.role_slug,
    roleName: admin.role_name,
    permissions: Array.from(permSet),
    avatarUrl: admin.avatar_url,
    mustChangePassword: Boolean(admin.must_change_password),
    sessionVersion: Number(admin.session_version || 1),
  };

  authCache.set(decoded.id, { user, expiresAt: now + ADMIN_AUTH_CACHE_TTL_MS });
  return user;
}

export async function getCurrentAdmin(): Promise<AdminSessionUser | null> {
  return resolveSessionUserByCookie(SESSION_COOKIE_NAME);
}

export async function getCurrentCustomerBankUser(): Promise<AdminSessionUser | null> {
  return resolveSessionUserByCookie(CUSTOMER_BANK_SESSION_COOKIE_NAME);
}

export function hasPermission(
  admin: AdminSessionUser | null,
  permission: string
): boolean {
  if (!admin) return false;
  if (admin.roleSlug === "super_admin") return true;
  return admin.permissions.includes(permission);
}

export async function requireAdmin(
  permission?: string
): Promise<AdminSessionUser> {
  const admin = await getCurrentAdmin();
  if (!admin) {
    throw new Error("UNAUTHORIZED");
  }
  // Dedicated CUSTOMER_DATA_BANK_USER must NEVER access unrelated website CMS admin modules
  if (
    admin.roleSlug === "customer_data_bank_user" &&
    (!permission || !permission.startsWith("customer_bank."))
  ) {
    throw new Error("FORBIDDEN");
  }
  if (admin.mustChangePassword) {
    throw new Error("MUST_CHANGE_PASSWORD");
  }
  if (permission && !hasPermission(admin, permission)) {
    throw new Error("FORBIDDEN");
  }
  return admin;
}

export async function requireCustomerBankUser(
  permission = "customer_bank.view"
): Promise<AdminSessionUser> {
  const admin = await getCurrentCustomerBankUser();
  if (!admin) {
    throw new Error("UNAUTHORIZED");
  }
  if (admin.mustChangePassword) {
    throw new Error("MUST_CHANGE_PASSWORD");
  }
  if (!hasPermission(admin, permission)) {
    throw new Error("FORBIDDEN");
  }
  return admin;
}

export async function logLoginEvent(params: {
  adminId?: number | null;
  identifier: string;
  status: "SUCCESS" | "FAILED" | "PASSWORD_CHANGED" | "SESSION_REVOKED";
  ipAddress?: string | null;
  userAgent?: string | null;
  portal?: string;
}): Promise<void> {
  try {
    await execute(
      `INSERT INTO admin_login_history (admin_id, identifier, status, ip_address, user_agent, portal)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        params.adminId ?? null,
        params.identifier.slice(0, 180),
        params.status,
        params.ipAddress ?? null,
        params.userAgent ? params.userAgent.slice(0, 250) : null,
        params.portal || "admin",
      ]
    );
  } catch {
    // Non-blocking
  }
}

export async function logActivity(params: {
  adminId?: number | null;
  adminName?: string | null;
  action: string;
  module: string;
  entityId?: string | number | null;
  details?: string;
  ipAddress?: string | null;
}): Promise<void> {
  void execute(
    `INSERT INTO activity_logs (admin_id, admin_name, action, module, entity_id, details, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      params.adminId ?? null,
      params.adminName ?? "System",
      params.action,
      params.module,
      params.entityId != null ? String(params.entityId) : null,
      params.details ?? null,
      params.ipAddress ?? null,
    ]
  ).catch(() => {
    // Non-blocking audit logging
  });
}
