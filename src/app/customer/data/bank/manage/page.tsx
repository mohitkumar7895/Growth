"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  BriefcaseBusiness,
  Edit3,
  Eye,
  Power,
  Search,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";

type ManageTab = "property_unit" | "client_code" | "deal_code" | "sales_person_code";

export default function DeleteMarkInactivePage() {
  const { notify, refreshReferenceData } = useCustomerDataBank();
  const [tab, setTab] = useState<ManageTab>("property_unit");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  const [projects, setProjects] = useState<Array<Record<string, unknown>>>(
    () =>
      readAdminCacheJson<{ projects?: Array<Record<string, unknown>> }>(
        "/api/customer/data/bank/projects?q="
      )?.projects || []
  );
  const [units, setUnits] = useState<Array<Record<string, unknown>>>(
    () =>
      readAdminCacheJson<{ properties?: Array<Record<string, unknown>> }>(
        "/api/customer/data/bank/properties?q="
      )?.properties || []
  );
  const [clients, setClients] = useState<Array<Record<string, unknown>>>(
    () =>
      readAdminCacheJson<{ clients?: Array<Record<string, unknown>> }>(
        "/api/customer/data/bank/profiles/clients?includeArchived=1&q="
      )?.clients || []
  );
  const [deals, setDeals] = useState<Array<Record<string, unknown>>>(
    () =>
      readAdminCacheJson<{ deals?: Array<Record<string, unknown>> }>(
        "/api/customer/data/bank/deals?includeArchived=1&q="
      )?.deals || []
  );
  const [salesPersons, setSalesPersons] = useState<Array<Record<string, unknown>>>(
    () =>
      readAdminCacheJson<{ salesPersons?: Array<Record<string, unknown>> }>(
        "/api/customer/data/bank/profiles/sales-persons?includeArchived=1&q="
      )?.salesPersons || []
  );

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pRes, uRes, cRes, dRes, spRes] = await Promise.all([
        fetch(`/api/customer/data/bank/projects?q=${encodeURIComponent(q)}`, { cache: "no-store" }),
        fetch(`/api/customer/data/bank/properties?q=${encodeURIComponent(q)}`, { cache: "no-store" }),
        fetch(`/api/customer/data/bank/profiles/clients?includeArchived=1&q=${encodeURIComponent(q)}`, { cache: "no-store" }),
        fetch(`/api/customer/data/bank/deals?includeArchived=1&q=${encodeURIComponent(q)}`, { cache: "no-store" }),
        fetch(`/api/customer/data/bank/profiles/sales-persons?includeArchived=1&q=${encodeURIComponent(q)}`, { cache: "no-store" }),
      ]);
      if (pRes.ok) setProjects((await pRes.json()).projects || []);
      if (uRes.ok) setUnits((await uRes.json()).properties || []);
      if (cRes.ok) setClients((await cRes.json()).clients || []);
      if (dRes.ok) setDeals((await dRes.json()).deals || []);
      if (spRes.ok) setSalesPersons((await spRes.json()).salesPersons || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleProjectActive = async (p: Record<string, unknown>) => {
    const res = await fetch("/api/customer/data/bank/projects", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: p.id,
        project_name: p.project_name,
        developer_name: p.developer_name,
        location: p.location,
        sector: p.sector,
        full_address: p.full_address,
        is_active: p.is_active ? 0 : 1,
      }),
    });
    if (!res.ok) {
      notify((await res.json()).error || "Failed", "error");
      return;
    }
    notify(p.is_active ? "Project marked Inactive" : "Project activated");
    await refreshReferenceData();
    await loadAll();
  };

  const toggleUnitActive = async (u: Record<string, unknown>) => {
    const res = await fetch("/api/customer/data/bank/properties", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: u.id,
        project_id: u.project_id,
        unit_number: u.unit_number,
        tower_floor: u.tower_floor,
        property_type: u.property_type,
        size_value: u.size_value,
        size_unit: u.size_unit || "Sq. Ft.",
        complete_property_details: u.complete_property_details,
        is_active: u.is_active ? 0 : 1,
      }),
    });
    if (!res.ok) {
      notify((await res.json()).error || "Failed", "error");
      return;
    }
    notify(u.is_active ? "Unit marked Inactive" : "Unit activated");
    await loadAll();
  };

  const toggleClientActive = async (c: Record<string, unknown>) => {
    const res = await fetch("/api/customer/data/bank/profiles/clients", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggleActive", id: c.id, is_active: c.is_active ? 0 : 1 }),
    });
    if (!res.ok) {
      notify((await res.json()).error || "Failed", "error");
      return;
    }
    notify(c.is_active ? "Client Code marked Inactive" : "Client Code activated");
    await loadAll();
  };

  const toggleDealActive = async (d: Record<string, unknown>) => {
    const nextActive = d.is_active === 0 ? 1 : 0;
    const res = await fetch("/api/customer/data/bank/deals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toggleActive: true, id: d.id, is_active: nextActive }),
    });
    if (!res.ok) {
      notify((await res.json()).error || "Failed", "error");
      return;
    }
    notify(nextActive ? "Deal activated" : "Deal marked Inactive");
    await loadAll();
  };

  const toggleSalesPersonActive = async (sp: Record<string, unknown>) => {
    const res = await fetch("/api/customer/data/bank/profiles/sales-persons", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggleActive", id: sp.id, is_active: sp.is_active ? 0 : 1 }),
    });
    if (!res.ok) {
      notify((await res.json()).error || "Failed", "error");
      return;
    }
    notify(sp.is_active ? "Sales Person marked Inactive" : "Sales Person activated");
    await loadAll();
  };

  const handleDelete = async (endpoint: string, label: string) => {
    if (!confirm(`Permanently delete ${label}? This cannot be undone.`)) return;
    const res = await fetch(endpoint, { method: "DELETE" });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Cannot delete record", "error");
      return;
    }
    notify(`Deleted ${label}`);
    await refreshReferenceData();
    await loadAll();
  };

  const tabs: Array<{ id: ManageTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "property_unit", label: "Property & Unit", count: projects.length + units.length, icon: Building2 },
    { id: "client_code", label: "Client Code", count: clients.length, icon: Users },
    { id: "deal_code", label: "Deal Code", count: deals.length, icon: BriefcaseBusiness },
    { id: "sales_person_code", label: "Sales Person Code", count: salesPersons.length, icon: UserCheck },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#164B34]/15 bg-white p-5 shadow-sm">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#C6A66C]">
            Data Governance · Lifecycle Controls
          </span>
          <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
            Delete / Mark Inactive
          </h2>
          <p className="text-xs text-gray-500">
            View, Edit, Mark Inactive/Active, or permanently Delete Property &amp; Unit, Client Code, Deal Code, and Sales Person Code.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border bg-[#F6F7F2] px-3 py-2">
            <Search className="h-3.5 w-3.5 text-gray-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void loadAll()}
              placeholder="Filter records..."
              className="w-48 bg-transparent text-xs outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white"
          >
            Search
          </button>
        </div>
      </div>

      {/* 4 Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition ${
                active
                  ? "border-[#0C3323] bg-[#0C3323] text-[#E0C796] shadow-sm"
                  : "border-[#164B34]/15 bg-white text-[#164B34] hover:bg-[#F6F7F2]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px]">{t.count}</span>
            </button>
          );
        })}
      </div>

      {/* Sub-tab 1: Property & Unit */}
      {tab === "property_unit" && (
        <div className="space-y-6">
          {/* Projects */}
          <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
            <div className="border-b px-5 py-3">
              <h3 className="font-editorial text-lg font-semibold text-[#0C3323]">
                Projects ({projects.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                  <tr>
                    <th className="px-4 py-2.5">Project Name</th>
                    <th className="px-4 py-2.5">Units / Deals</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions (View · Edit · Mark Inactive · Delete)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {projects.map((p) => (
                    <tr key={String(p.id)}>
                      <td className="px-4 py-3 font-semibold text-[#0C3323]">
                        {String(p.project_name)}
                      </td>
                      <td className="px-4 py-3">
                        {Number(p.units_count || 0)} units · {Number(p.deals_count || 0)} deals
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            p.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
                          }`}
                        >
                          {p.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Link
                            href="/customer/data/bank/projects?view=register"
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#164B34]"
                          >
                            <Eye className="h-3 w-3" /> View
                          </Link>
                          <Link
                            href={`/customer/data/bank/projects?editProjectId=${p.id}`}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#0C3323]"
                          >
                            <Edit3 className="h-3 w-3" /> Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => void toggleProjectActive(p)}
                            className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900"
                          >
                            <Power className="h-3 w-3" /> {p.is_active ? "Mark Inactive" : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDelete(
                                `/api/customer/data/bank/projects?id=${p.id}`,
                                String(p.project_name)
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Units */}
          <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
            <div className="border-b px-5 py-3">
              <h3 className="font-editorial text-lg font-semibold text-[#0C3323]">
                Property Units ({units.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                  <tr>
                    <th className="px-4 py-2.5">Project · Unit</th>
                    <th className="px-4 py-2.5">Type &amp; Size</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions (View · Edit · Mark Inactive · Delete)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {units.map((u) => (
                    <tr key={String(u.id)}>
                      <td className="px-4 py-3 font-semibold text-[#164B34]">
                        {String(u.project_name || "")} · Unit {String(u.unit_number)}
                      </td>
                      <td className="px-4 py-3">
                        {String(u.property_type)} {u.size_value ? `(${u.size_value} ${u.size_unit})` : ""}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            u.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
                          }`}
                        >
                          {u.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Link
                            href="/customer/data/bank/projects?view=register"
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#164B34]"
                          >
                            <Eye className="h-3 w-3" /> View
                          </Link>
                          <Link
                            href={`/customer/data/bank/projects?editUnitId=${u.id}`}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#0C3323]"
                          >
                            <Edit3 className="h-3 w-3" /> Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => void toggleUnitActive(u)}
                            className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900"
                          >
                            <Power className="h-3 w-3" /> {u.is_active ? "Mark Inactive" : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDelete(
                                `/api/customer/data/bank/properties?id=${u.id}`,
                                `Unit ${String(u.unit_number)}`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Client Code */}
      {tab === "client_code" && (
        <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-4 py-3">Client Code</th>
                  <th className="px-4 py-3">Client Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Deals</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {clients.map((c) => (
                  <tr key={String(c.id)}>
                    <td className="px-4 py-3 font-mono font-bold text-[#0C3323]">{String(c.customer_code)}</td>
                    <td className="px-4 py-3 font-semibold">{String(c.customer_name)}</td>
                    <td className="px-4 py-3">{String(c.phone_number)}</td>
                    <td className="px-4 py-3">{Number(c.deals_count || 0)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          c.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
                        }`}
                      >
                        {c.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Link
                          href={`/customer/data/bank/view/${c.id}`}
                          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#164B34]"
                        >
                          <Eye className="h-3 w-3" /> View
                        </Link>
                        <Link
                          href={`/customer/data/bank/edit/${c.id}`}
                          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#0C3323]"
                        >
                          <Edit3 className="h-3 w-3" /> Edit
                        </Link>
                        <button
                          type="button"
                          onClick={() => void toggleClientActive(c)}
                          className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900"
                        >
                          <Power className="h-3 w-3" /> {c.is_active ? "Mark Inactive" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDelete(
                              `/api/customer/data/bank/profiles/clients?id=${c.id}`,
                              String(c.customer_code)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 3: Deal Code */}
      {tab === "deal_code" && (
        <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-4 py-3">Deal Code</th>
                  <th className="px-4 py-3">Project &amp; Unit</th>
                  <th className="px-4 py-3">Deal Status</th>
                  <th className="px-4 py-3">Active Flag</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {deals.map((d) => (
                  <tr key={String(d.id)}>
                    <td className="px-4 py-3 font-mono font-bold text-[#0C3323]">{String(d.deal_code)}</td>
                    <td className="px-4 py-3 font-semibold text-[#164B34]">
                      {String(d.project_name_snapshot)} · Unit {String(d.unit_number_snapshot)}
                    </td>
                    <td className="px-4 py-3">{String(d.deal_status)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          d.is_active !== 0 && !d.is_archived
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {d.is_active !== 0 && !d.is_archived ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Link
                          href={`/customer/data/bank/deals?viewDealId=${d.id}`}
                          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#164B34]"
                        >
                          <Eye className="h-3 w-3" /> View
                        </Link>
                        <Link
                          href={`/customer/data/bank/deals?editDealId=${d.id}`}
                          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#0C3323]"
                        >
                          <Edit3 className="h-3 w-3" /> Edit
                        </Link>
                        <button
                          type="button"
                          onClick={() => void toggleDealActive(d)}
                          className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900"
                        >
                          <Power className="h-3 w-3" /> {d.is_active !== 0 ? "Mark Inactive" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDelete(
                              `/api/customer/data/bank/deals?id=${d.id}`,
                              String(d.deal_code)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 4: Sales Person Code */}
      {tab === "sales_person_code" && (
        <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-4 py-3">Sales Person Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Deals</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {salesPersons.map((sp) => (
                  <tr key={String(sp.id)}>
                    <td className="px-4 py-3 font-mono font-bold text-[#0C3323]">
                      {String(sp.sales_person_code)}
                    </td>
                    <td className="px-4 py-3 font-semibold">{String(sp.name)}</td>
                    <td className="px-4 py-3">{String(sp.phone_number)}</td>
                    <td className="px-4 py-3">{Number(sp.deals_count || 0)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          sp.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
                        }`}
                      >
                        {sp.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Link
                          href={`/customer/data/bank/profiles/sales-persons/${sp.id}`}
                          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#164B34]"
                        >
                          <Eye className="h-3 w-3" /> View
                        </Link>
                        <Link
                          href={`/customer/data/bank/profiles/sales-persons?editId=${sp.id}`}
                          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold text-[#0C3323]"
                        >
                          <Edit3 className="h-3 w-3" /> Edit
                        </Link>
                        <button
                          type="button"
                          onClick={() => void toggleSalesPersonActive(sp)}
                          className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900"
                        >
                          <Power className="h-3 w-3" /> {sp.is_active ? "Mark Inactive" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDelete(
                              `/api/customer/data/bank/profiles/sales-persons?id=${sp.id}`,
                              String(sp.sales_person_code)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {loading && projects.length === 0 && clients.length === 0 && (
        <p className="text-center text-xs text-gray-400">Refreshing governance data...</p>
      )}
    </div>
  );
}
