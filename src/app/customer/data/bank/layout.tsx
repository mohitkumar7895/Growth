import React from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentCustomerBankUser, hasPermission } from "@/lib/auth";
import { getServerCustomerBankBootstrap } from "@/lib/customerBankDb";
import { getWebsiteSettings } from "@/services/siteData";
import CustomerBankShell from "@/components/customerBank/CustomerBankShell";
import type { CustomerBankDropdownOption, CustomerBankProject } from "@/types/customerBank";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Customer Data Bank | Growth Realtech",
  robots: { index: false, follow: false },
};

export default async function CustomerDataBankLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hdrs = await headers();
  const pathname = hdrs.get("x-cb-pathname") || "";
  const isPublicForm = pathname.startsWith("/customer/data/bank/form/");
  const isLogin = pathname === "/customer/data/bank/login";

  const [admin, settings] = await Promise.all([
    getCurrentCustomerBankUser(),
    getWebsiteSettings(),
  ]);

  if (!admin && !isLogin && !isPublicForm && pathname.startsWith("/customer/data/bank")) {
    redirect(`/customer/data/bank/login?redirect=${encodeURIComponent(pathname)}`);
  }

  if (isLogin && admin && !admin.mustChangePassword && hasPermission(admin, "customer_bank.view")) {
    redirect("/customer/data/bank");
  }

  if (admin && !isLogin && !isPublicForm && !hasPermission(admin, "customer_bank.view")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F5F0] p-6">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-lg">
          <h1 className="font-editorial text-2xl font-semibold text-[#0C3323]">
            Access Restricted
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Your account does not currently have permission to view the Customer Data Bank module. Contact your Super Admin to request access.
          </p>
        </div>
      </div>
    );
  }

  let initialDropdowns: Record<string, CustomerBankDropdownOption[]> | undefined;
  let initialProjects: CustomerBankProject[] | undefined;

  if (admin && !isLogin && !isPublicForm && !admin.mustChangePassword) {
    try {
      const boot = await getServerCustomerBankBootstrap();
      initialDropdowns = boot.dropdowns as unknown as Record<string, CustomerBankDropdownOption[]>;
      initialProjects = boot.projects as unknown as CustomerBankProject[];
    } catch {
      // Fallback to client refresh cleanly
    }
  }

  return (
    <CustomerBankShell
      user={admin}
      brandName={settings.site_name || "Growth Realtech"}
      logoUrl={settings.logo_url || "/images/growth-realtech-logo.png"}
      initialDropdowns={initialDropdowns}
      initialProjects={initialProjects}
    >
      {children}
    </CustomerBankShell>
  );
}
