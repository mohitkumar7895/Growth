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

const DEFAULT_DROPDOWNS: Record<string, CustomerBankDropdownOption[]> = {
  customer_type: [
    { id: 1, category: "customer_type", option_label: "Buyer", option_value: "Buyer", sort_order: 1, is_active: 1, is_system: 1 },
    { id: 2, category: "customer_type", option_label: "Seller", option_value: "Seller", sort_order: 2, is_active: 1, is_system: 1 },
  ],
  deal_type: [
    { id: 3, category: "deal_type", option_label: "Fresh", option_value: "Fresh", sort_order: 1, is_active: 1, is_system: 1 },
    { id: 4, category: "deal_type", option_label: "Resale", option_value: "Resale", sort_order: 2, is_active: 1, is_system: 1 },
  ],
  property_type: [
    { id: 5, category: "property_type", option_label: "Flat", option_value: "Flat", sort_order: 1, is_active: 1, is_system: 1 },
    { id: 6, category: "property_type", option_label: "Shop", option_value: "Shop", sort_order: 2, is_active: 1, is_system: 1 },
    { id: 7, category: "property_type", option_label: "Studio", option_value: "Studio", sort_order: 3, is_active: 1, is_system: 1 },
    { id: 8, category: "property_type", option_label: "Office", option_value: "Office", sort_order: 4, is_active: 1, is_system: 1 },
    { id: 9, category: "property_type", option_label: "Office Suit", option_value: "Office Suit", sort_order: 5, is_active: 1, is_system: 1 },
    { id: 10, category: "property_type", option_label: "Land", option_value: "Land", sort_order: 6, is_active: 1, is_system: 1 },
    { id: 11, category: "property_type", option_label: "Plot", option_value: "Plot", sort_order: 7, is_active: 1, is_system: 1 },
  ],
  deal_status: [
    { id: 12, category: "deal_status", option_label: "In Progress", option_value: "In Progress", sort_order: 1, is_active: 1, is_system: 1 },
    { id: 13, category: "deal_status", option_label: "Under Transfer", option_value: "Under Transfer", sort_order: 2, is_active: 1, is_system: 1 },
    { id: 14, category: "deal_status", option_label: "Completed", option_value: "Completed", sort_order: 3, is_active: 1, is_system: 1 },
  ],
  size_unit: [
    { id: 15, category: "size_unit", option_label: "Sq. Ft.", option_value: "Sq. Ft.", sort_order: 1, is_active: 1, is_system: 1 },
    { id: 16, category: "size_unit", option_label: "Sq. Meter", option_value: "Sq. Meter", sort_order: 2, is_active: 1, is_system: 1 },
    { id: 17, category: "size_unit", option_label: "Sq. Yard", option_value: "Sq. Yard", sort_order: 3, is_active: 1, is_system: 1 },
  ],
};

export function CustomerDataBankProvider({
  user,
  initialDropdowns,
  initialProjects,
  children,
}: {
  user: AdminSessionUser;
  initialDropdowns?: Record<string, CustomerBankDropdownOption[]>;
  initialProjects?: CustomerBankProject[];
  children: React.ReactNode;
}) {
  const [dropdowns, setDropdowns] = useState<Record<string, CustomerBankDropdownOption[]>>(
    initialDropdowns && Object.keys(initialDropdowns).length > 0
      ? initialDropdowns
      : DEFAULT_DROPDOWNS
  );
  const [projects, setProjects] = useState<CustomerBankProject[]>(initialProjects || []);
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
    if (initialDropdowns && initialProjects) return;
    void refreshReferenceData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
