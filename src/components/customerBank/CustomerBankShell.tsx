"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FilePlus2,
  BriefcaseBusiness,
  Users,
  Building2,
  SlidersHorizontal,
  LogOut,
  ExternalLink,
  Menu,
  X,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Loader2,
  UserPlus,
  UserCheck,
  ClipboardList,
  Trash2,
  Link2,
  TrendingUp,
} from "lucide-react";
import type { AdminSessionUser } from "@/lib/auth";
import type { CustomerBankDropdownOption, CustomerBankProject } from "@/types/customerBank";
import {
  CustomerDataBankProvider,
  useCustomerDataBank,
} from "@/context/CustomerDataBankContext";
import {
  installAdminFetchCache,
  invalidateAdminApiCache,
  prefetchAdminApi,
} from "@/lib/adminCache";
import TopProgressBar from "@/components/common/TopProgressBar";

interface NavLink {
  label: string;
  href: string;
  apiUrls: string[];
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
  section?: string;
  newWindow?: boolean;
}

const NAV_LINKS: NavLink[] = [
  { label: "Dashboard", href: "/customer/data/bank", apiUrls: ["/api/customer/data/bank/dashboard", "/api/customer/data/bank/submissions"], icon: LayoutDashboard, permission: "customer_bank.view", section: "Core" },
  { label: "Property & Unit", href: "/customer/data/bank/projects", apiUrls: ["/api/customer/data/bank/projects"], icon: Building2, permission: "customer_bank.view", section: "Profile Creation" },
  { label: "Client Code", href: "/customer/data/bank/profiles/clients", apiUrls: ["/api/customer/data/bank/profiles/clients"], icon: UserPlus, permission: "customer_bank.view", section: "Profile Creation" },
  { label: "Sales Person Code", href: "/customer/data/bank/profiles/sales-persons", apiUrls: ["/api/customer/data/bank/profiles/sales-persons"], icon: UserCheck, permission: "customer_bank.view", section: "Profile Creation" },
  { label: "Create Deal", href: "/customer/data/bank/add", apiUrls: ["/api/customer/data/bank/dropdowns", "/api/customer/data/bank/projects?activeOnly=1", "/api/customer/data/bank/profiles/sales-persons?activeOnly=1"], icon: FilePlus2, permission: "customer_bank.create", section: "Deals" },
  { label: "Deal Register", href: "/customer/data/bank/deals", apiUrls: ["/api/customer/data/bank/deals"], icon: BriefcaseBusiness, permission: "customer_bank.view", section: "Display & Modify" },
  { label: "Client Register", href: "/customer/data/bank/client-register", apiUrls: ["/api/customer/data/bank/profiles/clients"], icon: ClipboardList, permission: "customer_bank.view", section: "Display & Modify" },
  { label: "Sales Person Register", href: "/customer/data/bank/sales-person-register", apiUrls: ["/api/customer/data/bank/profiles/sales-persons?q="], icon: UserCheck, permission: "customer_bank.view", section: "Display & Modify" },
  { label: "Property & Unit Register", href: "/customer/data/bank/projects?view=register", apiUrls: ["/api/customer/data/bank/projects"], icon: Building2, permission: "customer_bank.view", section: "Display & Modify" },
  { label: "Client Data Bank", href: "/customer/data/bank/customers", apiUrls: ["/api/customer/data/bank/customers?page=1&pageSize=25&sortBy=deal_code&sortDir=desc"], icon: Users, permission: "customer_bank.view", section: "Display & Modify" },
  { label: "Sales Register", href: "/customer/data/bank/sales-register", apiUrls: ["/api/customer/data/bank/sales-register?view=monthly"], icon: TrendingUp, permission: "customer_bank.view", section: "Display & Modify" },
  { label: "Delete / Mark Inactive", href: "/customer/data/bank/manage", apiUrls: ["/api/customer/data/bank/projects", "/api/customer/data/bank/profiles/clients", "/api/customer/data/bank/deals", "/api/customer/data/bank/profiles/sales-persons"], icon: Trash2, permission: "customer_bank.archive", section: "Governance" },
  { label: "Generated Client Form Links", href: "/customer/data/bank/links", apiUrls: ["/api/customer/data/bank/links", "/api/customer/data/bank/submissions"], icon: Link2, permission: "customer_bank.links.manage", section: "Governance", newWindow: true },
  { label: "Dropdowns & Settings", href: "/customer/data/bank/settings", apiUrls: ["/api/customer/data/bank/dropdowns"], icon: SlidersHorizontal, permission: "customer_bank.dropdowns.manage", section: "Governance" },
];

function ForcePasswordChangeScreen({ user }: { user: AdminSessionUser }) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/customer/data/bank/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Unable to update password");
      } else {
        router.refresh();
      }
    } catch {
      setError("Network error while changing password");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/customer/data/bank/auth/logout", { method: "POST" });
    router.push("/customer/data/bank/login");
    router.refresh();
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0C3323] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#C6A66C]/35 bg-white p-8 shadow-2xl">
        <div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700">
          <KeyRound className="h-4 w-4 text-[#C6A66C]" />
          <span>First-Login Security Requirement</span>
        </div>
        <h1 className="font-editorial text-3xl font-semibold text-[#0C3323]">
          Change Your Temporary Password
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-gray-600">
          Signed in as <strong>{user.username || user.email}</strong>. To protect sensitive customer records, you must set a private password before accessing the Customer Data Bank.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              Current / Temporary Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              New Password (min 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#164B34] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#0C3323] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save New Password &amp; Enter Data Bank
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full rounded-lg border border-gray-200 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"
          >
            Sign Out
          </button>
        </form>
      </div>
    </div>
  );
}

function InnerShell({
  logoUrl,
  brandName,
  children,
}: {
  logoUrl: string;
  brandName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, can, notify, toasts, dismissToast } = useCustomerDataBank();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [changePassOpen, setChangePassOpen] = useState(false);
  const [passForm, setPassForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [savingPass, setSavingPass] = useState(false);
  const [passErr, setPassErr] = useState<string | null>(null);

  // Install global SWR cache synchronously before child effects run so every tab & click is ~0ms
  if (typeof window !== "undefined") {
    installAdminFetchCache();
  }

  const visibleLinks = NAV_LINKS.filter((l) => !l.permission || can(l.permission));

  useEffect(() => {
    if (user.mustChangePassword) return;
    installAdminFetchCache();

    // Warm sidebar routes + core APIs immediately after initial render so clicks open in ~0ms
    const apiTimer = setTimeout(() => {
      for (const link of visibleLinks) {
        router.prefetch(link.href);
        for (const apiUrl of link.apiUrls) {
          prefetchAdminApi(apiUrl);
        }
      }
      prefetchAdminApi("/api/customer/data/bank/deals?");
      prefetchAdminApi("/api/customer/data/bank/profiles/clients?q=");
      prefetchAdminApi("/api/customer/data/bank/profiles/sales-persons?activeOnly=1");
      prefetchAdminApi("/api/customer/data/bank/projects?q=");
      prefetchAdminApi("/api/customer/data/bank/properties?projectId=All&q=");
    }, 150);

    return () => {
      clearTimeout(apiTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.mustChangePassword]);

  if (user.mustChangePassword) {
    return <ForcePasswordChangeScreen user={user} />;
  }

  const handlePrefetch = (item: NavLink) => {
    router.prefetch(item.href);
    for (const url of item.apiUrls) {
      prefetchAdminApi(url);
    }
  };

  const handleLogout = async () => {
    invalidateAdminApiCache();
    await fetch("/api/customer/data/bank/auth/logout", { method: "POST" });
    router.push("/customer/data/bank/login");
    router.refresh();
  };

  const handleOpenChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassErr(null);
    if (passForm.newPassword.length < 8) {
      setPassErr("New password must be at least 8 characters long.");
      return;
    }
    if (passForm.newPassword !== passForm.confirmPassword) {
      setPassErr("New password and confirmation do not match.");
      return;
    }
    setSavingPass(true);
    try {
      const res = await fetch("/api/customer/data/bank/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: passForm.currentPassword,
          newPassword: passForm.newPassword,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setPassErr(d.error || "Failed to update password");
        return;
      }
      setChangePassOpen(false);
      setPassForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      notify("Password updated successfully!");
    } catch {
      setPassErr("Network error while changing password");
    } finally {
      setSavingPass(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0C3323] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <Link href="/customer/data/bank" prefetch={true} className="flex items-center gap-2.5">
          <div className="rounded-lg bg-white/95 px-2.5 py-1 shadow-sm ring-1 ring-[#C6A66C]/45">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl} alt={brandName} className="h-8 w-auto object-contain" />
          </div>
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-[0.2em] text-[#E0C796]">
              Data Bank
            </span>
            <span className="block text-[9px] text-white/65">Encrypted Vault</span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleLinks.map((item, idx) => {
          const Icon = item.icon;
          const prevSection = idx > 0 ? visibleLinks[idx - 1].section : undefined;
          const showHeading = item.section && item.section !== prevSection && item.section !== "Core";
          const baseHref = item.href.split("?")[0];
          const active =
            item.href === "/customer/data/bank"
              ? pathname === "/customer/data/bank"
              : item.href.includes("?view=register")
              ? false
              : pathname === baseHref || (pathname.startsWith(baseHref + "/") && !pathname.startsWith("/customer/data/bank/profiles/sales-persons/"));
          return (
            <div key={`${item.section}-${item.href}`}>
              {showHeading && (
                <p className="mb-1 mt-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C6A66C]/85">
                  {item.section}
                </p>
              )}
              <div className="flex items-center gap-1">
                <Link
                  href={item.href}
                  prefetch={true}
                  onMouseEnter={() => handlePrefetch(item)}
                  onFocus={() => handlePrefetch(item)}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors duration-100 ${
                    active
                      ? "bg-[#164B34] text-[#E0C796] shadow-sm ring-1 ring-[#C6A66C]/40"
                      : "text-white/80 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
                {item.newWindow && (
                  <Link
                    href={item.href}
                    target="_blank"
                    title="Open in New Window"
                    className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-[#E0C796]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="mb-3 rounded-lg bg-white/5 px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#C6A66C]" />
            <p className="truncate text-xs font-semibold text-white">{user.name}</p>
          </div>
          <p className="mt-0.5 truncate text-[10px] text-[#E0C796]">{user.roleName}</p>
        </div>
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setPassErr(null);
              setChangePassOpen(true);
              setSidebarOpen(false);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#C6A66C]/35 bg-white/5 px-3 py-2 text-xs font-medium text-[#E0C796] transition hover:bg-white/10"
          >
            <KeyRound className="h-3.5 w-3.5" /> Change Password
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-white/85 transition hover:border-red-400/50 hover:bg-red-500/15 hover:text-red-200"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  const pageTitle =
    (pathname.startsWith("/customer/data/bank/profiles/sales-persons/") &&
      pathname !== "/customer/data/bank/profiles/sales-persons"
      ? "Sales Person 360 View"
      : pathname.includes("/view/")
      ? "Customer 360 View"
      : pathname.includes("/edit/")
      ? "Edit Customer Details"
      : visibleLinks.find((l) =>
          l.href === "/customer/data/bank"
            ? pathname === "/customer/data/bank"
            : pathname.startsWith(l.href.split("?")[0])
        )?.label) || "Customer Data Bank";

  return (
    <div className="flex min-h-screen bg-[#F3F5F0]">
      <Suspense fallback={null}>
        <TopProgressBar />
      </Suspense>

      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0 shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#164B34]/10 bg-white px-4 py-3 shadow-sm sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-[#164B34]/15 p-2 text-[#164B34] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="font-editorial text-xl font-semibold text-[#0C3323] sm:text-2xl">
                {pageTitle}
              </h1>
              <p className="hidden text-[11px] text-gray-500 sm:block">
                Growth Realtech Encrypted Deal &amp; Customer Master Vault
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {can("customer_bank.create") && (
              <Link
                href="/customer/data/bank/add"
                prefetch={true}
                onMouseEnter={() => {
                  router.prefetch("/customer/data/bank/add");
                  prefetchAdminApi("/api/customer/data/bank/dropdowns");
                  prefetchAdminApi("/api/customer/data/bank/projects?activeOnly=1");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors duration-100 hover:bg-[#0C3323]"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-[#E0C796]" />
                <span className="hidden sm:inline">New Deal</span>
              </Link>
            )}
            <Link
              href="/"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#164B34]/20 bg-[#F6F7F2] px-3 py-2 text-xs font-semibold text-[#164B34] transition hover:border-[#C6A66C] hover:bg-white"
            >
              <span className="hidden sm:inline">Live Site</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        {/* Global Floating Toasts */}
        {toasts.length > 0 && (
          <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl ${
                  t.type === "error"
                    ? "border-red-300 bg-red-50 text-red-800"
                    : t.type === "info"
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-emerald-300 bg-emerald-50 text-emerald-900"
                }`}
              >
                {t.type === "error" ? (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span>{t.text}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  className="ml-2 rounded p-0.5 opacity-60 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      {/* Change Password Modal */}
      {changePassOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleOpenChangePasswordSubmit}
            className="w-full max-w-md rounded-2xl border border-[#C6A66C]/40 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#C6A66C]" />
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  Change Account Password
                </h3>
              </div>
              <button type="button" onClick={() => setChangePassOpen(false)}>
                <X className="h-4 w-4 text-gray-500" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {passErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {passErr}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Current Password *
                </label>
                <input
                  type="password"
                  required
                  value={passForm.currentPassword}
                  onChange={(e) =>
                    setPassForm((f) => ({ ...f, currentPassword: e.target.value }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[#164B34]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  New Password (min 8 characters) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={passForm.newPassword}
                  onChange={(e) =>
                    setPassForm((f) => ({ ...f, newPassword: e.target.value }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[#164B34]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Confirm New Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={passForm.confirmPassword}
                  onChange={(e) =>
                    setPassForm((f) => ({ ...f, confirmPassword: e.target.value }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[#164B34]"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t pt-4">
              <button
                type="button"
                onClick={() => setChangePassOpen(false)}
                className="rounded-lg border px-4 py-2 text-xs font-semibold text-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPass}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0C3323] disabled:opacity-50"
              >
                {savingPass && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Update Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function CustomerBankShell({
  user,
  brandName = "Growth Realtech",
  logoUrl = "/images/growth-realtech-logo.png",
  initialDropdowns,
  initialProjects,
  children,
}: {
  user: AdminSessionUser | null;
  brandName?: string;
  logoUrl?: string;
  initialDropdowns?: Record<string, CustomerBankDropdownOption[]>;
  initialProjects?: CustomerBankProject[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isStandalone =
    pathname === "/customer/data/bank/login" ||
    pathname.startsWith("/customer/data/bank/form/");

  React.useEffect(() => {
    if (!isStandalone && !user) {
      router.replace(
        `/customer/data/bank/login?redirect=${encodeURIComponent(pathname || "/customer/data/bank")}`
      );
    }
  }, [isStandalone, pathname, router, user]);

  // Login and public shareable client form link render standalone without internal shell
  if (isStandalone) {
    return <>{children}</>;
  }

  // Never render protected Data Bank pages without a verified authenticated user
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F5F0] p-6">
        <div className="flex items-center gap-3 rounded-2xl border border-[#164B34]/15 bg-white px-6 py-4 text-sm font-medium text-[#0C3323] shadow-sm">
          <Loader2 className="h-4 w-4 animate-spin text-[#164B34]" />
          Verifying session... Redirecting to login.
        </div>
      </div>
    );
  }

  return (
    <CustomerDataBankProvider
      user={user}
      initialDropdowns={initialDropdowns}
      initialProjects={initialProjects}
    >
      <InnerShell logoUrl={logoUrl} brandName={brandName}>
        {children}
      </InnerShell>
    </CustomerDataBankProvider>
  );
}
