"use client";

import React, { useEffect, useState } from "react";
import {
  Plus,
  Save,
  Trash2,
  Shield,
  CheckCircle2,
  KeyRound,
  History,
  UserX,
  UserCheck,
  ShieldAlert,
  X,
} from "lucide-react";

interface AdminUserRow {
  id: number;
  name: string;
  username: string | null;
  email: string;
  role_id: number;
  role_name: string;
  role_slug: string;
  phone: string | null;
  is_active: number;
  must_change_password: number;
  session_version: number;
  last_login_at: string | null;
}

interface RoleRow {
  id: number;
  name: string;
  slug: string;
  description: string;
}

interface PermRow {
  id: number;
  name: string;
  slug: string;
  module: string;
}

interface UserPermOverride {
  admin_id: number;
  permission_id: number;
  effect: "allow" | "deny";
}

interface LoginHistoryRow {
  id: number;
  admin_id: number | null;
  admin_name?: string | null;
  identifier: string;
  status: string;
  ip_address: string | null;
  user_agent?: string | null;
  portal: string;
  created_at: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [permissions, setPermissions] = useState<PermRow[]>([]);
  const [rolePermMap, setRolePermMap] = useState<Record<number, number[]>>({});
  const [userOverrides, setUserOverrides] = useState<UserPermOverride[]>([]);
  const [recentLogins, setRecentLogins] = useState<LoginHistoryRow[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number>(5);

  const [form, setForm] = useState({
    id: 0,
    name: "",
    username: "",
    email: "",
    phone: "",
    password: "",
    role_id: 5,
    is_active: true,
    must_change_password: true,
  });

  const [historyModal, setHistoryModal] = useState<{
    user: AdminUserRow;
    loginHistory: LoginHistoryRow[];
    activityHistory: Array<{
      id: number;
      action: string;
      module: string;
      details: string | null;
      ip_address: string | null;
      created_at: string;
    }>;
    cbAuditHistory: Array<{
      id: number;
      action: string;
      entity_type: string;
      details: string | null;
      ip_address: string | null;
      created_at: string;
    }>;
  } | null>(null);

  const [permModalUser, setPermModalUser] = useState<AdminUserRow | null>(null);
  const [permModalMap, setPermModalMap] = useState<Record<number, "default" | "allow" | "deny">>({});

  const [toast, setToast] = useState<string | null>(null);

  const load = async () => {
    const res = await fetch("/api/admin/users");
    if (!res.ok) return;
    const data = await res.json();
    setUsers(data.users || []);
    setRoles(data.roles || []);
    setPermissions(data.permissions || []);
    setUserOverrides(data.userPerms || []);
    setRecentLogins(data.loginHistory || []);

    const map: Record<number, number[]> = {};
    for (const rp of data.rolePerms || []) {
      map[rp.role_id] = [...(map[rp.role_id] || []), rp.permission_id];
    }
    setRolePermMap(map);

    const cbRole = (data.roles || []).find(
      (r: RoleRow) => r.slug === "customer_data_bank_user"
    );
    if (cbRole && !form.id) {
      setSelectedRoleId(cbRole.id);
      setForm((prev) => ({ ...prev, role_id: prev.role_id === 5 ? cbRole.id : prev.role_id }));
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const resetForm = () => {
    const cbRole = roles.find((r) => r.slug === "customer_data_bank_user");
    setForm({
      id: 0,
      name: "",
      username: "",
      email: "",
      phone: "",
      password: "",
      role_id: cbRole?.id || 5,
      is_active: true,
      must_change_password: true,
    });
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/users", {
      method: form.id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const d = await res.json();
    if (res.ok) {
      flash(form.id ? "User account updated!" : "New user account created!");
      resetForm();
      load();
    } else {
      flash(d.error || "Failed to save user");
    }
  };

  const handleToggleActive = async (u: AdminUserRow) => {
    const res = await fetch("/api/admin/users", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        toggleActive: true,
        id: u.id,
        is_active: !u.is_active,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      flash(`${u.name} ${u.is_active ? "deactivated" : "activated"}`);
      load();
    } else {
      flash(d.error || "Failed to update status");
    }
  };

  const handleRevokeSessions = async (u: AdminUserRow) => {
    if (!confirm(`Revoke all active sessions for ${u.name}? They will be signed out immediately.`)) {
      return;
    }
    const res = await fetch("/api/admin/users", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revokeSessions: true, id: u.id }),
    });
    if (res.ok) {
      flash(`All active sessions revoked for ${u.name}`);
      load();
    }
  };

  const handleOpenHistory = async (u: AdminUserRow) => {
    const res = await fetch(`/api/admin/users?historyUserId=${u.id}`);
    if (!res.ok) return;
    const d = await res.json();
    setHistoryModal({
      user: u,
      loginHistory: d.loginHistory || [],
      activityHistory: d.activityHistory || [],
      cbAuditHistory: d.cbAuditHistory || [],
    });
  };

  const openUserPermissions = (u: AdminUserRow) => {
    const map: Record<number, "default" | "allow" | "deny"> = {};
    for (const ov of userOverrides.filter((o) => o.admin_id === u.id)) {
      map[ov.permission_id] = ov.effect;
    }
    setPermModalMap(map);
    setPermModalUser(u);
  };

  const saveUserPermissions = async () => {
    if (!permModalUser) return;
    const overrides = Object.entries(permModalMap)
      .filter(([, effect]) => effect === "allow" || effect === "deny")
      .map(([pid, effect]) => ({
        permission_id: Number(pid),
        effect,
      }));
    const res = await fetch("/api/admin/users", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        updateUserPermissions: true,
        id: permModalUser.id,
        overrides,
      }),
    });
    if (res.ok) {
      flash(`Saved custom permissions for ${permModalUser.name}`);
      setPermModalUser(null);
      load();
    }
  };

  const handleDeleteUser = async (id: number) => {
    if (!confirm("Delete this user account permanently?")) return;
    const res = await fetch(`/api/admin/users?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      flash("User account deleted");
      load();
    }
  };

  const togglePerm = (pid: number) => {
    if (selectedRoleId === 1) return;
    const curr = rolePermMap[selectedRoleId] || [];
    const next = curr.includes(pid) ? curr.filter((x) => x !== pid) : [...curr, pid];
    setRolePermMap((prev) => ({ ...prev, [selectedRoleId]: next }));
  };

  const saveRolePerms = async () => {
    const res = await fetch("/api/admin/users", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        updateRolePermissions: true,
        role_id: selectedRoleId,
        permission_ids: rolePermMap[selectedRoleId] || [],
      }),
    });
    if (res.ok) flash("Role permissions updated!");
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {toast}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Create / Edit User Account */}
        <form
          onSubmit={handleSaveUser}
          className="space-y-3 rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
              {form.id ? "Edit User / Reset Password" : "Create User Account"}
            </h3>
            {form.id > 0 && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[#164B34] underline"
              >
                + New User
              </button>
            )}
          </div>
          <p className="text-[11px] text-gray-500">
            Create dedicated <code className="rounded bg-gray-100 px-1">CUSTOMER_DATA_BANK_USER</code> accounts or administrative team members.
          </p>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">Full Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Ankita Gupta / Operations Lead"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">Username</label>
              <input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                placeholder="customerbank"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">Mobile Number</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98XXXXXXXX"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">Email *</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="user@growthrealtech.in"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              Password {form.id ? "(leave blank to keep current, or enter new to reset)" : "* (min 8 chars)"}
            </label>
            <input
              type="password"
              required={!form.id}
              minLength={form.id && !form.password ? 0 : 8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">Role *</label>
            <select
              value={form.role_id}
              onChange={(e) => setForm({ ...form, role_id: Number(e.target.value) })}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="accent-[#164B34]"
              />
              Account Active
            </label>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={form.must_change_password}
                onChange={(e) => setForm({ ...form, must_change_password: e.target.checked })}
                className="accent-[#164B34]"
              />
              Require password change on next login
            </label>
          </div>

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#164B34] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0C3323]"
          >
            {form.id ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {form.id ? "Save User & Apply Changes" : "Create User Account"}
          </button>
        </form>

        {/* Users Table */}
        <div className="overflow-hidden rounded-xl border border-[#164B34]/12 bg-white shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between border-b px-6 py-4">
            <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
              Authorized Accounts &amp; Session Controls
            </h3>
            <span className="text-[11px] font-medium text-gray-500">
              {users.length} users
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[11px] uppercase text-gray-600">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F6F7F2]/50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0C3323]">{u.name}</p>
                      <p className="text-[11px] text-gray-500">
                        {u.username ? `@${u.username} · ` : ""}
                        {u.email}
                      </p>
                      {u.phone && <p className="text-[10px] text-gray-400">{u.phone}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block rounded bg-[#0C3323]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0C3323]">
                        {u.role_name}
                      </span>
                      {u.must_change_password === 1 && (
                        <span className="mt-1 block text-[10px] font-medium text-amber-700">
                          Must reset password
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          u.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {u.is_active ? "Active" : "Deactivated"}
                      </span>
                      {u.last_login_at && (
                        <span className="mt-1 block text-[10px] text-gray-400">
                          Last: {new Date(u.last_login_at).toLocaleDateString("en-IN")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              id: u.id,
                              name: u.name,
                              username: u.username || "",
                              email: u.email,
                              phone: u.phone || "",
                              password: "",
                              role_id: u.role_id,
                              is_active: Boolean(u.is_active),
                              must_change_password: Boolean(u.must_change_password),
                            })
                          }
                          className="rounded bg-[#F6F7F2] px-2 py-1 text-[11px] font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white"
                        >
                          Edit
                        </button>
                        {u.role_slug !== "super_admin" && (
                          <button
                            type="button"
                            onClick={() => openUserPermissions(u)}
                            title="Assign / Restrict User Permissions"
                            className="rounded bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            Perms
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenHistory(u)}
                          title="View Login History & Activity Logs"
                          className="rounded bg-slate-100 p-1 text-slate-700 hover:bg-slate-200"
                        >
                          <History className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevokeSessions(u)}
                          title="Revoke Active Sessions"
                          className="rounded bg-orange-50 p-1 text-orange-700 hover:bg-orange-100"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          title={u.is_active ? "Deactivate User" : "Activate User"}
                          className="rounded bg-gray-100 p-1 text-gray-700 hover:bg-gray-200"
                        >
                          {u.is_active ? (
                            <UserX className="h-3.5 w-3.5 text-red-600" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                          )}
                        </button>
                        {u.role_slug !== "super_admin" && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id)}
                            className="rounded p-1 text-red-500 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Role-Based Permissions Matrix */}
      <div className="rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-[#C6A66C]" />
            <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
              Role-Based Permissions Matrix
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoleId(r.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
                  selectedRoleId === r.id
                    ? "bg-[#0C3323] text-[#E0C796]"
                    : "bg-[#F6F7F2] text-gray-700"
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {permissions.map((perm) => {
            const checked =
              selectedRoleId === 1 || (rolePermMap[selectedRoleId] || []).includes(perm.id);
            return (
              <label
                key={perm.id}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-gray-100 bg-[#F6F7F2] p-3 text-xs"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={selectedRoleId === 1}
                  onChange={() => togglePerm(perm.id)}
                  className="h-4 w-4 accent-[#164B34]"
                />
                <span>
                  <strong className="text-[#0C3323]">{perm.name}</strong>
                  <span className="block text-[10px] text-gray-500">{perm.slug}</span>
                </span>
              </label>
            );
          })}
        </div>

        {selectedRoleId !== 1 && (
          <button
            type="button"
            onClick={saveRolePerms}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#164B34] px-5 py-2.5 text-xs font-semibold text-white"
          >
            <Save className="h-4 w-4 text-[#E0C796]" /> Save Role Permissions
          </button>
        )}
      </div>

      {/* Global Recent Login History */}
      <div className="rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm">
        <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
          Recent Authentication &amp; Session Events
        </h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
              <tr>
                <th className="px-3 py-2">User / Identifier</th>
                <th className="px-3 py-2">Portal</th>
                <th className="px-3 py-2">Event</th>
                <th className="px-3 py-2">IP</th>
                <th className="px-3 py-2">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {recentLogins.map((h) => (
                <tr key={h.id}>
                  <td className="px-3 py-2 font-medium text-[#0C3323]">
                    {h.admin_name || h.identifier}
                  </td>
                  <td className="px-3 py-2">{h.portal}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        h.status === "SUCCESS"
                          ? "bg-emerald-100 text-emerald-800"
                          : h.status === "FAILED"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {h.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-gray-500">{h.ip_address || "-"}</td>
                  <td className="px-3 py-2 text-gray-500">
                    {new Date(h.created_at).toLocaleString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-User Custom Permission Overrides Modal */}
      {permModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h4 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  User-Level Feature Access: {permModalUser.name}
                </h4>
                <p className="text-xs text-gray-500">
                  Override role defaults: <strong>Allow</strong> explicitly grants, <strong>Restrict (Deny)</strong> blocks even if enabled on role.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPermModalUser(null)}
                className="rounded-lg p-1.5 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {permissions.map((perm) => {
                const mode = permModalMap[perm.id] || "default";
                const roleHas = (rolePermMap[permModalUser.role_id] || []).includes(perm.id);
                return (
                  <div
                    key={perm.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-[#F6F7F2] p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#0C3323]">{perm.name}</p>
                      <p className="text-[10px] text-gray-500">
                        Role default: {roleHas ? "Allowed" : "Not Granted"}
                      </p>
                    </div>
                    <select
                      value={mode}
                      onChange={(e) =>
                        setPermModalMap((prev) => ({
                          ...prev,
                          [perm.id]: e.target.value as "default" | "allow" | "deny",
                        }))
                      }
                      className="rounded border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold"
                    >
                      <option value="default">Role Default</option>
                      <option value="allow">Allow</option>
                      <option value="deny">Restrict</option>
                    </select>
                  </div>
                );
              })}
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t pt-4">
              <button
                type="button"
                onClick={() => setPermModalUser(null)}
                className="rounded-lg border px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveUserPermissions}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-5 py-2 text-xs font-semibold text-white"
              >
                <KeyRound className="h-3.5 w-3.5" /> Save User Permissions
              </button>
            </div>
          </div>
        </div>
      )}

      {/* User Login History & Activity Logs Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[88vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h4 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Login &amp; Activity Audit: {historyModal.user.name}
              </h4>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="rounded-lg p-1.5 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-6">
              <div>
                <h5 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#164B34]">
                  Login History
                </h5>
                <div className="max-h-48 overflow-y-auto rounded-lg border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F6F7F2] text-[10px] uppercase">
                      <tr>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Portal</th>
                        <th className="px-3 py-2">IP</th>
                        <th className="px-3 py-2">Date/Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {historyModal.loginHistory.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-4 text-center text-gray-400">
                            No login events recorded yet.
                          </td>
                        </tr>
                      ) : (
                        historyModal.loginHistory.map((l) => (
                          <tr key={l.id}>
                            <td className="px-3 py-2 font-semibold">{l.status}</td>
                            <td className="px-3 py-2">{l.portal}</td>
                            <td className="px-3 py-2">{l.ip_address || "-"}</td>
                            <td className="px-3 py-2">
                              {new Date(l.created_at).toLocaleString("en-IN")}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h5 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#164B34]">
                  Customer Data Bank Audit Logs
                </h5>
                <div className="max-h-56 overflow-y-auto rounded-lg border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F6F7F2] text-[10px] uppercase">
                      <tr>
                        <th className="px-3 py-2">Action</th>
                        <th className="px-3 py-2">Entity</th>
                        <th className="px-3 py-2">Details</th>
                        <th className="px-3 py-2">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {historyModal.cbAuditHistory.length === 0 &&
                      historyModal.activityHistory.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-4 text-center text-gray-400">
                            No activity recorded yet.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {historyModal.cbAuditHistory.map((a) => (
                            <tr key={`cb-${a.id}`}>
                              <td className="px-3 py-2 font-semibold text-[#0C3323]">
                                {a.action}
                              </td>
                              <td className="px-3 py-2">{a.entity_type}</td>
                              <td className="px-3 py-2">{a.details}</td>
                              <td className="px-3 py-2">
                                {new Date(a.created_at).toLocaleString("en-IN")}
                              </td>
                            </tr>
                          ))}
                          {historyModal.activityHistory.map((a) => (
                            <tr key={`act-${a.id}`}>
                              <td className="px-3 py-2 font-semibold">{a.action}</td>
                              <td className="px-3 py-2">{a.module}</td>
                              <td className="px-3 py-2">{a.details}</td>
                              <td className="px-3 py-2">
                                {new Date(a.created_at).toLocaleString("en-IN")}
                              </td>
                            </tr>
                          ))}
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
