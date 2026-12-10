import React from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { DEFAULT_SETTINGS, getWebsiteSettings } from "@/services/siteData";
import AdminShell from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hdrs = await headers();
  const pathname = hdrs.get("x-cb-pathname") || "";
  const isLogin = pathname === "/admin/login";

  const [admin, settings] = await Promise.all([
    getCurrentAdmin().catch(() => null),
    getWebsiteSettings().catch(() => DEFAULT_SETTINGS),
  ]);

  if (!admin) {
    if (!isLogin && pathname.startsWith("/admin")) {
      redirect(`/admin/login?redirect=${encodeURIComponent(pathname)}`);
    }
    return <>{children}</>;
  }

  if (admin.roleSlug === "customer_data_bank_user") {
    redirect("/customer/data/bank");
  }

  return (
    <AdminShell
      admin={admin}
      brandName={settings.site_name || "Growth Realtech"}
      logoUrl={settings.logo_url || "/images/growth-realtech-logo.png"}
    >
      {children}
    </AdminShell>
  );
}
