"use client";

import React, { Suspense, useState } from "react";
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
} from "lucide-react";
import type { AdminSessionUser } from "@/lib/auth";
import {
  CustomerDataBankProvider,
  useCustomerDataBank,
} from "@/context/CustomerDataBankContext";
import TopProgressBar from "@/components/common/TopProgressBar";

interface NavLink {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}

const NAV_LINKS: NavLink[] = [
  { label: "Dashboard", href: "/customer/data/bank", icon: LayoutDashboard, permission: "customer_bank.view" },
  { label: "Add Deal & Customer", href: "/customer/data/bank/add", icon: FilePlus2, permission: "customer_bank.create" },
  { label: "Deals Registry", href: "/customer/data/bank/deals", icon: BriefcaseBusiness, permission: "customer_bank.view" },
  { label: "Customers & Filter", href: "/customer/data/bank/customers", icon: Users, permission: "customer_bank.view" },
  { label: "Projects & Units", href: "/customer/data/bank/projects", icon: Building2, permission: "customer_bank.view" },
  { label: "Dropdowns & Settings", href: "/customer/data/bank/settings", icon: SlidersHorizontal, permission: "customer_bank.dropdowns.manage" },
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
  const { user, can, toasts, dismissToast } = useCustomerDataBank();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (user.mustChangePassword) {
    return <ForcePasswordChangeScreen user={user} />;
  }

  const visibleLinks = NAV_LINKS.filter((l) => !l.permission || can(l.permission));

  const handleLogout = async () => {
    await fetch("/api/customer/data/bank/auth/logout", { method: "POST" });
    router.push("/customer/data/bank/login");
    router.refresh();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0C3323] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <Link href="/customer/data/bank" className="flex items-center gap-2.5">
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

      <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#C6A66C]/80">
          Customer Data Bank
        </p>
        {visibleLinks.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/customer/data/bank"
              ? pathname === "/customer/data/bank"
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition ${
                active
                  ? "bg-[#164B34] text-[#E0C796] shadow-sm ring-1 ring-[#C6A66C]/40"
                  : "text-white/80 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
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
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-white/85 transition hover:border-red-400/50 hover:bg-red-500/15 hover:text-red-200"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>
    </div>
  );

  const pageTitle =
    visibleLinks.find((l) =>
      l.href === "/customer/data/bank"
        ? pathname === "/customer/data/bank"
        : pathname.startsWith(l.href)
    )?.label ||
    (pathname.includes("/view/")
      ? "Customer 360 View"
      : pathname.includes("/edit/")
      ? "Edit Customer Details"
      : "Customer Data Bank");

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
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0C3323]"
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
    </div>
  );
}

export default function CustomerBankShell({
  user,
  brandName = "Growth Realtech",
  logoUrl = "/images/growth-realtech-logo.png",
  children,
}: {
  user: AdminSessionUser | null;
  brandName?: string;
  logoUrl?: string;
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
    <CustomerDataBankProvider user={user}>
      <InnerShell logoUrl={logoUrl} brandName={brandName}>
        {children}
      </InnerShell>
    </CustomerDataBankProvider>
  );
}
