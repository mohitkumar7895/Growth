"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Plus,
  Save,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  SlidersHorizontal,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import type {
  CustomerBankAuditLogRow,
  CustomerBankDropdownOption,
} from "@/types/customerBank";

const CATEGORIES: Array<{ key: CustomerBankDropdownOption["category"]; label: string }> = [
  { key: "customer_type", label: "Customer Type" },
  { key: "deal_type", label: "Deal Type" },
  { key: "property_type", label: "Property Type" },
  { key: "deal_status", label: "Deal Status" },
  { key: "size_unit", label: "Property Size Unit" },
];

function SettingsContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "logs" ? "logs" : "dropdowns";
  const { can, refreshReferenceData, notify } = useCustomerDataBank();

  const [tab, setTab] = useState<"dropdowns" | "policy" | "logs">(initialTab);
  const [options, setOptions] = useState<CustomerBankDropdownOption[]>([]);
  const [activeCategory, setActiveCategory] =
    useState<CustomerBankDropdownOption["category"]>("property_type");
  const [newOption, setNewOption] = useState({ option_label: "", option_value: "" });
  const [editingOpt, setEditingOpt] = useState<CustomerBankDropdownOption | null>(null);

  const [settings, setSettings] = useState({
    cb_default_size_unit: "Sq. Ft.",
    cb_default_link_expiry_hours: "72",
    cb_default_require_otp: "false",
    cb_aadhaar_collection_mode: "last4_only",
    cb_data_retention_days: "1825",
  });

  const [logs, setLogs] = useState<CustomerBankAuditLogRow[]>([]);
  const [logQ, setLogQ] = useState("");

  const loadDropdownsAndSettings = async () => {
    const res = await fetch("/api/customer/data/bank/dropdowns?includeInactive=1");
    if (!res.ok) return;
    const d = await res.json();
    setOptions(d.options || []);
    if (d.settings) {
      setSettings((prev) => ({ ...prev, ...d.settings }));
    }
  };

  const loadLogs = async () => {
    if (!can("customer_bank.logs.view")) return;
    const res = await fetch(
      `/api/customer/data/bank/logs?q=${encodeURIComponent(logQ)}`
    );
    if (res.ok) {
      const d = await res.json();
      setLogs(d.logs || []);
    }
  };

  useEffect(() => {
    void loadDropdownsAndSettings();
    if (can("customer_bank.logs.view")) {
      void loadLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const catOptions = options
    .filter((o) => o.category === activeCategory)
    .sort((a, b) => a.sort_order - b.sort_order);

  const handleAddOption = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/customer/data/bank/dropdowns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: activeCategory,
        option_label: newOption.option_label,
        option_value: newOption.option_value || newOption.option_label,
        sort_order: catOptions.length + 1,
        is_active: 1,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to add option", "error");
      return;
    }
    notify("Dropdown option added!");
    setNewOption({ option_label: "", option_value: "" });
    await loadDropdownsAndSettings();
    await refreshReferenceData();
  };

  const handleToggleOption = async (opt: CustomerBankDropdownOption) => {
    const res = await fetch("/api/customer/data/bank/dropdowns", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...opt,
        is_active: opt.is_active ? 0 : 1,
      }),
    });
    if (res.ok) {
      notify(opt.is_active ? "Option deactivated" : "Option activated");
      await loadDropdownsAndSettings();
      await refreshReferenceData();
    }
  };

  const handleSaveEditOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOpt) return;
    const res = await fetch("/api/customer/data/bank/dropdowns", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editingOpt),
    });
    if (res.ok) {
      notify("Option updated");
      setEditingOpt(null);
      await loadDropdownsAndSettings();
      await refreshReferenceData();
    }
  };

  const handleMoveOption = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= catOptions.length) return;
    const copy = [...catOptions];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    const reorder = copy.map((o, idx) => ({ id: o.id, sort_order: idx + 1 }));
    await fetch("/api/customer/data/bank/dropdowns", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reorder }),
    });
    await loadDropdownsAndSettings();
    await refreshReferenceData();
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/customer/data/bank/dropdowns", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings }),
    });
    if (res.ok) {
      notify("Module & Privacy settings updated!");
    } else {
      notify("Failed to save settings", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("dropdowns")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === "dropdowns"
              ? "bg-[#0C3323] text-[#E0C796]"
              : "border border-gray-200 bg-white text-gray-700"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" /> Dropdown Manager
        </button>
        <button
          type="button"
          onClick={() => setTab("policy")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === "policy"
              ? "bg-[#0C3323] text-[#E0C796]"
              : "border border-gray-200 bg-white text-gray-700"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" /> Module &amp; Privacy Policies
        </button>
        {can("customer_bank.logs.view") && (
          <button
            type="button"
            onClick={() => {
              setTab("logs");
              void loadLogs();
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === "logs"
                ? "bg-[#0C3323] text-[#E0C796]"
                : "border border-gray-200 bg-white text-gray-700"
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" /> Vault Audit Logs
          </button>
        )}
      </div>

      {tab === "dropdowns" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-2 rounded-xl border border-[#164B34]/12 bg-white p-4 shadow-sm lg:col-span-4">
            <h2 className="px-2 font-editorial text-xl font-semibold text-[#0C3323]">
              Dropdown Categories
            </h2>
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setActiveCategory(c.key)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition ${
                  activeCategory === c.key
                    ? "bg-[#164B34] text-white"
                    : "bg-[#F6F7F2] text-[#0C3323] hover:bg-gray-100"
                }`}
              >
                <span>{c.label}</span>
                <span className="text-[10px] opacity-75">
                  {options.filter((o) => o.category === c.key).length}
                </span>
              </button>
            ))}

            <form onSubmit={handleAddOption} className="mt-5 space-y-2.5 border-t pt-4">
              <p className="text-xs font-bold text-[#164B34]">Add New Option</p>
              <input
                required
                value={newOption.option_label}
                onChange={(e) => setNewOption({ ...newOption, option_label: e.target.value })}
                placeholder="Display Label (e.g. Villa)"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs"
              />
              <input
                value={newOption.option_value}
                onChange={(e) => setNewOption({ ...newOption, option_value: e.target.value })}
                placeholder="Stored Value (optional, defaults to label)"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#164B34] px-3 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add Option
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-[#164B34]/12 bg-white p-5 shadow-sm lg:col-span-8">
            <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
              {CATEGORIES.find((c) => c.key === activeCategory)?.label} Options
            </h3>
            <div className="mt-4 divide-y">
              {catOptions.map((opt, idx) => (
                <div
                  key={opt.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  {editingOpt?.id === opt.id ? (
                    <form onSubmit={handleSaveEditOption} className="flex flex-1 gap-2">
                      <input
                        value={editingOpt.option_label}
                        onChange={(e) =>
                          setEditingOpt({ ...editingOpt, option_label: e.target.value })
                        }
                        className="rounded border px-2.5 py-1 text-xs"
                      />
                      <input
                        value={editingOpt.option_value}
                        onChange={(e) =>
                          setEditingOpt({ ...editingOpt, option_value: e.target.value })
                        }
                        className="rounded border px-2.5 py-1 text-xs"
                      />
                      <button
                        type="submit"
                        className="rounded bg-[#164B34] px-3 py-1 font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingOpt(null)}
                        className="rounded border px-2.5 py-1"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <div>
                      <span className="font-semibold text-[#0C3323]">{opt.option_label}</span>
                      <span className="ml-2 font-mono text-[10px] text-gray-400">
                        ({opt.option_value})
                      </span>
                      {!opt.is_active && (
                        <span className="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-[10px] text-gray-600">
                          Inactive
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMoveOption(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1.5 hover:bg-gray-100 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveOption(idx, 1)}
                      disabled={idx === catOptions.length - 1}
                      className="rounded p-1.5 hover:bg-gray-100 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingOpt(opt)}
                      className="rounded bg-[#F6F7F2] px-2.5 py-1 font-semibold text-[#164B34]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleOption(opt)}
                      className="rounded p-1.5 hover:bg-gray-100"
                      title={opt.is_active ? "Deactivate" : "Activate"}
                    >
                      {opt.is_active ? (
                        <Eye className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5 text-gray-400" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "policy" && (
        <form
          onSubmit={handleSavePolicy}
          className="max-w-2xl space-y-4 rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm"
        >
          <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
            Module Defaults &amp; Data Privacy Controls
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Default Property Size Unit
              </label>
              <select
                value={settings.cb_default_size_unit}
                onChange={(e) =>
                  setSettings({ ...settings, cb_default_size_unit: e.target.value })
                }
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              >
                <option value="Sq. Ft.">Sq. Ft.</option>
                <option value="Sq. Meter">Sq. Meter</option>
                <option value="Sq. Yard">Sq. Yard</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Default Client Form Link Expiry (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={720}
                value={settings.cb_default_link_expiry_hours}
                onChange={(e) =>
                  setSettings({ ...settings, cb_default_link_expiry_hours: e.target.value })
                }
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Aadhaar Collection Mode (Privacy Compliance)
              </label>
              <select
                value={settings.cb_aadhaar_collection_mode}
                onChange={(e) =>
                  setSettings({ ...settings, cb_aadhaar_collection_mode: e.target.value })
                }
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              >
                <option value="last4_only">Last 4 Digits Only (UIDAI Recommended)</option>
                <option value="optional_full">Optional Encrypted Full / Last-4</option>
                <option value="disabled">Disabled on Client Links</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Data Retention Policy (Days)
              </label>
              <input
                type="number"
                min={30}
                max={3650}
                value={settings.cb_data_retention_days}
                onChange={(e) =>
                  setSettings({ ...settings, cb_data_retention_days: e.target.value })
                }
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={settings.cb_default_require_otp === "true"}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  cb_default_require_otp: e.target.checked ? "true" : "false",
                })
              }
              className="accent-[#164B34]"
            />
            Require Client OTP Verification by default when generating links
          </label>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-[#164B34] px-5 py-2.5 text-xs font-semibold text-white"
          >
            <Save className="h-4 w-4 text-[#E0C796]" /> Save Module Policy
          </button>
        </form>
      )}

      {tab === "logs" && can("customer_bank.logs.view") && (
        <div className="rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
              Customer Data Bank Immutable Audit Logs
            </h2>
            <div className="flex gap-2">
              <input
                value={logQ}
                onChange={(e) => setLogQ(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void loadLogs()}
                placeholder="Search actor, action, ID..."
                className="rounded-lg border px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => void loadLogs()}
                className="rounded-lg bg-[#164B34] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Filter
              </button>
            </div>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Entity</th>
                  <th className="px-3 py-2">Details</th>
                  <th className="px-3 py-2">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 text-gray-500">
                      {new Date(l.created_at).toLocaleString("en-IN")}
                    </td>
                    <td className="px-3 py-2 font-semibold text-[#0C3323]">
                      {l.actor_name}
                      <span className="ml-1 text-[10px] text-gray-400">({l.actor_role})</span>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          l.action.includes("SENSITIVE")
                            ? "bg-red-100 text-red-800"
                            : "bg-[#F6F7F2] text-[#164B34]"
                        }`}
                      >
                        {l.action}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {l.entity_type} {l.entity_id || ""}
                    </td>
                    <td className="px-3 py-2 text-gray-700">{l.details}</td>
                    <td className="px-3 py-2 text-gray-400">{l.ip_address || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CustomerDataBankSettingsPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-white" />}>
      <SettingsContent />
    </Suspense>
  );
}
