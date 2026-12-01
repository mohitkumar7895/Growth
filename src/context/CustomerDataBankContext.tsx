"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { AdminSessionUser } from "@/lib/auth";
import type { CustomerBankDropdownOption, CustomerBankProject } from "@/types/customerBank";

interface ToastMessage {
  id: number;
  text: string;
  type: "success" | "error" | "info";
}

interface CustomerDataBankContextValue {
  user: AdminSessionUser;
  can: (permission: string) => boolean;
  dropdowns: Record<string, CustomerBankDropdownOption[]>;
  projects: CustomerBankProject[];
  refreshReferenceData: () => Promise<void>;
  notify: (text: string, type?: "success" | "error" | "info") => void;
  toasts: ToastMessage[];
  dismissToast: (id: number) => void;
}

const CustomerDataBankContext = createContext<CustomerDataBankContextValue | null>(null);

export function CustomerDataBankProvider({
  user,
  children,
}: {
  user: AdminSessionUser;
  children: React.ReactNode;
}) {
  const [dropdowns, setDropdowns] = useState<Record<string, CustomerBankDropdownOption[]>>({
    customer_type: [],
    deal_type: [],
    property_type: [],
    deal_status: [],
    size_unit: [],
  });
  const [projects, setProjects] = useState<CustomerBankProject[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const can = useCallback(
    (permission: string) => {
      if (user.roleSlug === "super_admin") return true;
      return user.permissions.includes(permission);
    },
    [user]
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, type: "success" | "error" | "info" = "success") => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const refreshReferenceData = useCallback(async () => {
    if (user.mustChangePassword) return;
    try {
      const [ddRes, projRes] = await Promise.all([
        fetch("/api/customer/data/bank/dropdowns"),
        fetch("/api/customer/data/bank/projects?activeOnly=1"),
      ]);
      if (ddRes.ok) {
        const ddData = await ddRes.json();
        setDropdowns(ddData.grouped || {});
      }
      if (projRes.ok) {
        const projData = await projRes.json();
        setProjects(projData.projects || []);
      }
    } catch {
      // Non-fatal reference warm-up
    }
  }, [user.mustChangePassword]);

  useEffect(() => {
    void refreshReferenceData();
  }, [refreshReferenceData]);

  return (
    <CustomerDataBankContext.Provider
      value={{
        user,
        can,
        dropdowns,
        projects,
        refreshReferenceData,
        notify,
        toasts,
        dismissToast,
      }}
    >
      {children}
    </CustomerDataBankContext.Provider>
  );
}

export function useCustomerDataBank() {
  const ctx = useContext(CustomerDataBankContext);
  if (!ctx) {
    throw new Error("useCustomerDataBank must be used inside CustomerDataBankProvider");
  }
  return ctx;
}
