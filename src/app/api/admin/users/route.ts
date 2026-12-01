import { NextRequest, NextResponse } from "next/server";
import { query, execute } from "@/lib/db";
import {
  requireAdmin,
  hashPassword,
  logActivity,
  logLoginEvent,
  clearAdminAuthCache,
} from "@/lib/auth";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { apiError, getClientIp } from "@/lib/security";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin("users.manage");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const historyUserId = searchParams.get("historyUserId");

    if (historyUserId) {
      const uid = Number(historyUserId);
      const [loginHistory, activityHistory, cbAuditHistory] = await Promise.all([
        query(
          `SELECT id, identifier, status, ip_address, user_agent, portal, created_at
           FROM admin_login_history
           WHERE admin_id = ?
           ORDER BY created_at DESC LIMIT 50`,
          [uid]
        ),
        query(
          `SELECT id, action, module, entity_id, details, ip_address, created_at
           FROM activity_logs
           WHERE admin_id = ?
           ORDER BY created_at DESC LIMIT 50`,
          [uid]
        ),
        query(
          `SELECT id, action, entity_type, entity_id, details, ip_address, created_at
           FROM customer_bank_audit_logs
           WHERE actor_id = ?
           ORDER BY created_at DESC LIMIT 50`,
          [uid]
        ),
      ]);
      return NextResponse.json({ loginHistory, activityHistory, cbAuditHistory });
    }

    const [users, roles, permissions, rolePerms, userPerms, loginHistory] = await Promise.all([
      query(
        `SELECT a.id, a.name, a.username, a.email, a.role_id, a.phone, a.is_active,
                COALESCE(a.must_change_password, 0) AS must_change_password,
                COALESCE(a.session_version, 1) AS session_version,
                a.last_login_at, a.created_at,
                r.name AS role_name, r.slug AS role_slug
         FROM admins a
         JOIN roles r ON r.id = a.role_id
         ORDER BY a.id ASC`
      ),
      query("SELECT * FROM roles ORDER BY id ASC"),
      query("SELECT * FROM permissions ORDER BY module ASC, id ASC"),
      query("SELECT role_id, permission_id FROM role_permissions"),
      query("SELECT admin_id, permission_id, effect FROM admin_user_permissions"),
      query(
        `SELECT h.id, h.admin_id, h.identifier, h.status, h.ip_address, h.portal, h.created_at,
                a.name AS admin_name
         FROM admin_login_history h
         LEFT JOIN admins a ON a.id = h.admin_id
         ORDER BY h.created_at DESC LIMIT 40`
      ),
    ]);
    return NextResponse.json({
      users,
      roles,
      permissions,
      rolePerms,
      userPerms,
      loginHistory,
    });
  } catch (err) {
    return apiError(err, "Failed to load users and roles");
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin("users.manage");
    await ensureCustomerBankSchema();
    const b = await req.json();

    if (!b.name || !b.email || !b.password || String(b.password).length < 8) {
      return NextResponse.json(
        { error: "Full Name, valid Email, and Password (min 8 chars) are required" },
        { status: 400 }
      );
    }

    const usernameClean = b.username ? String(b.username).trim().toLowerCase() : null;
    if (usernameClean && !/^[a-z0-9._-]{3,40}$/.test(usernameClean)) {
      return NextResponse.json(
        { error: "Username must be 3-40 lowercase letters, numbers, dots, underscores, or hyphens" },
        { status: 400 }
      );
    }

    const hash = await hashPassword(String(b.password));
    const res = await execute(
      `INSERT INTO admins (name, username, email, password_hash, role_id, phone, is_active, must_change_password)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(b.name).trim(),
        usernameClean,
        String(b.email).trim().toLowerCase(),
        hash,
        Number(b.role_id || 3),
        b.phone ? String(b.phone).trim() : null,
        b.is_active === false ? 0 : 1,
        b.must_change_password ? 1 : 0,
      ]
    );

    if (Array.isArray(b.user_permission_overrides)) {
      for (const ov of b.user_permission_overrides as Array<{
        permission_id: number;
        effect: "allow" | "deny";
      }>) {
        if (ov.effect === "allow" || ov.effect === "deny") {
          await execute(
            `INSERT INTO admin_user_permissions (admin_id, permission_id, effect)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE effect = VALUES(effect)`,
            [res.insertId, Number(ov.permission_id), ov.effect]
          );
        }
      }
    }

    const ip = getClientIp(req);
    await logActivity({
      adminId: admin.id,
      adminName: admin.name,
      action: "CREATE_ADMIN_USER",
      module: "users",
      entityId: res.insertId,
      details: `Created user '${b.email}' (username: ${usernameClean || "none"})`,
      ipAddress: ip,
    });
    await logCustomerBankAudit({
      actorId: admin.id,
      actorName: admin.name,
      actorRole: admin.roleSlug,
      action: "CREATE_USER",
      entityType: "user",
      entityId: res.insertId,
      details: `Created user account ${b.email} (${usernameClean || "-"})`,
      ipAddress: ip,
    });

    return NextResponse.json({ success: true, id: res.insertId }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create admin user");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const admin = await requireAdmin("users.manage");
    await ensureCustomerBankSchema();
    const b = await req.json();
    const ip = getClientIp(req);

    // 1. Update Role Permissions Matrix
    if (b.updateRolePermissions && b.role_id && Array.isArray(b.permission_ids)) {
      const roleId = Number(b.role_id);
      if (roleId === 1) {
        return NextResponse.json(
          { error: "Super Admin permissions cannot be restricted" },
          { status: 400 }
        );
      }
      await execute("DELETE FROM role_permissions WHERE role_id = ?", [roleId]);
      for (const pid of b.permission_ids) {
        await execute(
          "INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)",
          [roleId, Number(pid)]
        );
      }
      clearAdminAuthCache();
      await logActivity({
        adminId: admin.id,
        adminName: admin.name,
        action: "UPDATE_ROLE_PERMISSIONS",
        module: "users",
        entityId: roleId,
        details: `Updated permissions for role #${roleId}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true });
    }

    // 2. Revoke active sessions for a specific user
    if (b.revokeSessions && b.id) {
      const id = Number(b.id);
      await execute(
        `UPDATE admins SET session_version = session_version + 1 WHERE id = ?`,
        [id]
      );
      clearAdminAuthCache(id);
      await logLoginEvent({
        adminId: id,
        identifier: `user#${id}`,
        status: "SESSION_REVOKED",
        ipAddress: ip,
        portal: "admin",
      });
      await logCustomerBankAudit({
        actorId: admin.id,
        actorName: admin.name,
        actorRole: admin.roleSlug,
        action: "REVOKE_SESSIONS",
        entityType: "user",
        entityId: id,
        details: `Revoked all active sessions for user #${id}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true, message: "All active sessions revoked" });
    }

    // 3. Toggle active status quickly
    if (b.toggleActive && b.id) {
      const id = Number(b.id);
      if (id === admin.id && !b.is_active) {
        return NextResponse.json(
          { error: "You cannot deactivate your own active account" },
          { status: 400 }
        );
      }
      const nextActive = b.is_active ? 1 : 0;
      await execute(
        `UPDATE admins SET is_active = ?, session_version = CASE WHEN ? = 0 THEN session_version + 1 ELSE session_version END WHERE id = ?`,
        [nextActive, nextActive, id]
      );
      clearAdminAuthCache(id);
      await logCustomerBankAudit({
        actorId: admin.id,
        actorName: admin.name,
        actorRole: admin.roleSlug,
        action: nextActive ? "ACTIVATE_USER" : "DEACTIVATE_USER",
        entityType: "user",
        entityId: id,
        details: `${nextActive ? "Activated" : "Deactivated"} user #${id}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true });
    }

    // 4. Update user-specific permission overrides
    if (b.updateUserPermissions && b.id && Array.isArray(b.overrides)) {
      const id = Number(b.id);
      await execute("DELETE FROM admin_user_permissions WHERE admin_id = ?", [id]);
      for (const ov of b.overrides as Array<{
        permission_id: number;
        effect: "allow" | "deny";
      }>) {
        if (ov.effect === "allow" || ov.effect === "deny") {
          await execute(
            `INSERT INTO admin_user_permissions (admin_id, permission_id, effect) VALUES (?, ?, ?)`,
            [id, Number(ov.permission_id), ov.effect]
          );
        }
      }
      clearAdminAuthCache(id);
      await logCustomerBankAudit({
        actorId: admin.id,
        actorName: admin.name,
        actorRole: admin.roleSlug,
        action: "UPDATE_USER_PERMISSIONS",
        entityType: "user",
        entityId: id,
        details: `Updated user-level permission overrides for user #${id}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true });
    }

    // 5. Full user update / password reset
    const id = Number(b.id);
    if (!id) return NextResponse.json({ error: "User ID required" }, { status: 400 });

    const usernameClean = b.username ? String(b.username).trim().toLowerCase() : null;
    if (usernameClean && !/^[a-z0-9._-]{3,40}$/.test(usernameClean)) {
      return NextResponse.json(
        { error: "Username must be 3-40 lowercase letters, numbers, dots, underscores, or hyphens" },
        { status: 400 }
      );
    }

    if (b.password && String(b.password).length >= 8) {
      const hash = await hashPassword(String(b.password));
      await execute(
        `UPDATE admins
         SET name = ?, username = ?, email = ?, password_hash = ?, role_id = ?, phone = ?, is_active = ?,
             must_change_password = ?, session_version = session_version + 1
         WHERE id = ?`,
        [
          String(b.name).trim(),
          usernameClean,
          String(b.email).trim().toLowerCase(),
          hash,
          Number(b.role_id),
          b.phone ? String(b.phone).trim() : null,
          b.is_active ? 1 : 0,
          b.must_change_password ? 1 : 0,
          id,
        ]
      );
      await logLoginEvent({
        adminId: id,
        identifier: String(b.email),
        status: "PASSWORD_CHANGED",
        ipAddress: ip,
        portal: "admin",
      });
    } else {
      await execute(
        `UPDATE admins
         SET name = ?, username = ?, email = ?, role_id = ?, phone = ?, is_active = ?, must_change_password = ?
         WHERE id = ?`,
        [
          String(b.name).trim(),
          usernameClean,
          String(b.email).trim().toLowerCase(),
          Number(b.role_id),
          b.phone ? String(b.phone).trim() : null,
          b.is_active ? 1 : 0,
          b.must_change_password ? 1 : 0,
          id,
        ]
      );
    }

    clearAdminAuthCache(id);
    await logActivity({
      adminId: admin.id,
      adminName: admin.name,
      action: "UPDATE_ADMIN_USER",
      module: "users",
      entityId: id,
      details: `Updated user '${b.email}'`,
      ipAddress: ip,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update user");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const admin = await requireAdmin("users.manage");
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (!id) return NextResponse.json({ error: "User ID required" }, { status: 400 });
    if (id === admin.id) {
      return NextResponse.json({ error: "You cannot delete your own active account" }, { status: 400 });
    }
    await execute("DELETE FROM admins WHERE id = ?", [id]);
    clearAdminAuthCache(id);
    await logActivity({
      adminId: admin.id,
      adminName: admin.name,
      action: "DELETE_ADMIN_USER",
      module: "users",
      entityId: id,
      details: `Deleted admin user #${id}`,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to delete user");
  }
}
