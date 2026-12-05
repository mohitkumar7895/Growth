"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Edit3,
  Eye,
  X,
  Search,
  Camera,
  Trash2,
  Loader2,
  Image as ImageIcon,
  FileText,
  Download,
  UserCheck,
  Clock,
  Plus,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";
import type {
  CustomerBankDeal,
  CustomerBankSalesPerson,
  DealDocumentItem,
} from "@/types/customerBank";

function parseJsonList<T>(raw: unknown): T[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseDealPhotos(raw: unknown): string[] {
  return parseJsonList<string>(raw)
    .map((x) => String(x || "").trim())
    .filter(Boolean);
}

function DealsRegistryContent() {
  const searchParams = useSearchParams();
  const { can, dropdowns, notify } = useCustomerDataBank();

  const [deals, setDeals] = useState<CustomerBankDeal[]>(
    () =>
      readAdminCacheJson<{ deals?: CustomerBankDeal[] }>("/api/customer/data/bank/deals?")
        ?.deals || []
  );
  const [salesPersonsMaster, setSalesPersonsMaster] = useState<CustomerBankSalesPerson[]>([]);
  const [clientLookupList, setClientLookupList] = useState<
    Array<{ id: number; customer_code: string; customer_name: string; phone_number: string }>
  >([]);
  const [q, setQ] = useState(searchParams.get("dealCode") || "");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "All");
  const [typeFilter, setTypeFilter] = useState(searchParams.get("dealType") || "All");

  // Edit Shared Deal Modal (Deal Status, ATS Date, Buyer & Seller Details, Sales Persons, Remarks, Photos, Documents)
  const [editingDeal, setEditingDeal] = useState<CustomerBankDeal | null>(null);
  const [editDealForm, setEditDealForm] = useState({
    complete_property_details: "",
    property_type: "",
    property_size: "",
    property_size_unit: "Sq. Ft.",
    deal_type: "Fresh",
    deal_date: "",
    deal_status: "In Progress",
    remarks: "",
    photo_urls: [] as string[],
    document_urls: [] as DealDocumentItem[],
    sales_person_ids: [] as number[],
  });
  const [editParticipants, setEditParticipants] = useState<
    Array<{
      deal_customer_id: number;
      customer_id: number;
      customer_code: string;
      customer_name: string;
      customer_type: "Buyer" | "Seller";
      phone_number: string;
    }>
  >([]);
  const [addExistingClientId, setAddExistingClientId] = useState("");
  const [addExistingRole, setAddExistingRole] = useState<"Buyer" | "Seller">("Buyer");
  const [addEditSalesPersonId, setAddEditSalesPersonId] = useState("");
  const [uploadingDealPhoto, setUploadingDealPhoto] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // View Deal & Participants Drawer/Modal
  const [viewingDeal, setViewingDeal] = useState<{
    deal: CustomerBankDeal;
    participants: Array<{
      deal_customer_id: number;
      customer_id: number;
      customer_code: string;
      customer_name: string;
      customer_type: string;
      phone_number: string;
      email_id: string | null;
      photo_url?: string | null;
      pan_masked?: string | null;
      aadhaar_masked?: string | null;
    }>;
    salesPersons?: Array<{
      id: number;
      sales_person_code: string;
      name: string;
      phone_number: string;
    }>;
  } | null>(null);
  const [viewAddSpId, setViewAddSpId] = useState("");

  const ensureSecondaryListsLoaded = async () => {
    const promises: Promise<void>[] = [];
    if (salesPersonsMaster.length === 0) {
      promises.push(
        fetch("/api/customer/data/bank/profiles/sales-persons?activeOnly=1")
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.salesPersons) setSalesPersonsMaster(d.salesPersons);
          })
          .catch(() => {})
      );
    }
    if (clientLookupList.length === 0) {
      promises.push(
        fetch("/api/customer/data/bank/customers?mode=lookup")
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.customers) setClientLookupList(d.customers);
          })
          .catch(() => {})
      );
    }
    if (promises.length > 0) await Promise.all(promises);
  };

  const loadDealsAndLinks = async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (statusFilter !== "All") params.set("status", statusFilter);
    if (typeFilter !== "All") params.set("dealType", typeFilter);

    const dRes = await fetch(`/api/customer/data/bank/deals?${params.toString()}`);
    if (dRes.ok) {
      const dd = await dRes.json();
      setDeals(dd.deals || []);
    }
  };

  useEffect(() => {
    void loadDealsAndLinks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    const vId = Number(searchParams.get("viewDealId"));
    if (vId > 0) void handleViewDeal(vId);
    const eId = Number(searchParams.get("editDealId"));
    if (eId > 0) {
      fetch(`/api/customer/data/bank/deals?id=${eId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.deal) void openEditSharedDeal(d.deal);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const openEditSharedDeal = async (d: CustomerBankDeal) => {
    setEditingDeal(d);
    let loadedSpIds: number[] = [];
    let loadedParts: typeof editParticipants = [];
    const [detailRes] = await Promise.all([
      fetch(`/api/customer/data/bank/deals?id=${d.id}`),
      ensureSecondaryListsLoaded(),
    ]);
    if (detailRes.ok) {
      const det = await detailRes.json();
      loadedSpIds = (det.salesPersons || []).map((sp: { id: number }) => Number(sp.id));
      loadedParts = (det.participants || []).map((p: Record<string, unknown>) => ({
        deal_customer_id: Number(p.deal_customer_id),
        customer_id: Number(p.customer_id),
        customer_code: String(p.customer_code),
        customer_name: String(p.customer_name),
        customer_type: p.customer_type === "Seller" ? "Seller" : "Buyer",
        phone_number: String(p.phone_number || ""),
      }));
    }
    setEditParticipants(loadedParts);
    setEditDealForm({
      complete_property_details: d.complete_property_details,
      property_type: d.property_type,
      property_size: d.property_size_display || "",
      property_size_unit: d.property_size_unit || "Sq. Ft.",
      deal_type: d.deal_type,
      deal_date: d.deal_date ? String(d.deal_date).slice(0, 10) : "",
      deal_status: d.deal_status,
      remarks: d.remarks || "",
      photo_urls: parseDealPhotos(d.photo_urls),
      document_urls: parseJsonList<DealDocumentItem>(d.document_urls),
      sales_person_ids: loadedSpIds,
    });
  };

  const uploadDealPhotoFiles = async (files: FileList | null): Promise<string[]> => {
    if (!files || files.length === 0) return [];
    setUploadingDealPhoto(true);
    const urls: string[] = [];
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("scope", "deal");
        const res = await fetch("/api/customer/data/bank/upload", { method: "POST", body: fd });
        const d = await res.json();
        if (res.ok && d.fileUrl) {
          urls.push(d.fileUrl);
        } else {
          notify(d.error || `Failed to upload ${file.name}`, "error");
        }
      }
      return urls;
    } finally {
      setUploadingDealPhoto(false);
    }
  };

  const handleSavePhotosInsideView = async (dealId: number, nextPhotos: string[]) => {
    const res = await fetch("/api/customer/data/bank/deals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updateDealPhotos: true, id: dealId, photo_urls: nextPhotos }),
    });
    if (!res.ok) {
      const d = await res.json();
      notify(d.error || "Failed to update deal photos", "error");
      return;
    }
    setViewingDeal((prev) =>
      prev ? { ...prev, deal: { ...prev.deal, photo_urls: nextPhotos } } : null
    );
    notify("Deal photos updated!");
    await loadDealsAndLinks();
  };

  const handleSaveSharedDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDeal) return;
    const res = await fetch("/api/customer/data/bank/deals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editingDeal.id, ...editDealForm }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to update deal", "error");
      return;
    }
    notify(`Updated shared deal ${editingDeal.deal_code} across all linked customers!`);
    setEditingDeal(null);
    await loadDealsAndLinks();
  };

  const handleUploadDealDocs = async (files: FileList | null): Promise<DealDocumentItem[]> => {
    if (!files || files.length === 0) return [];
    setUploadingDoc(true);
    const added: DealDocumentItem[] = [];
    try {
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("scope", "document");
        const res = await fetch("/api/customer/data/bank/upload", { method: "POST", body: fd });
        const d = await res.json();
        if (res.ok && d.fileUrl) {
          added.push({
            name: d.originalName || f.name,
            url: d.fileUrl,
            fileType: d.fileType || "document",
            uploadedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
          });
        } else {
          notify(d.error || `Failed to upload ${f.name}`, "error");
        }
      }
      return added;
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleAttachExistingParticipantInEdit = async () => {
    if (!editingDeal || !addExistingClientId) return;
    const client = clientLookupList.find((c) => String(c.id) === addExistingClientId);
    if (!client) return;
    const res = await fetch("/api/customer/data/bank/deals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        existing_deal_id: editingDeal.id,
        customers: [
          {
            existing_customer_id: client.id,
            customer_code: client.customer_code,
            customer_name: client.customer_name,
            phone_number: client.phone_number,
            customer_type: addExistingRole,
          },
        ],
      }),
    });
    if (!res.ok) {
      notify((await res.json()).error || "Failed to add participant", "error");
      return;
    }
    setAddExistingClientId("");
    notify(`Added ${client.customer_code} (${addExistingRole})`);
    await openEditSharedDeal(editingDeal);
    await loadDealsAndLinks();
  };

  const handleViewDeal = async (dealId: number) => {
    const [res] = await Promise.all([
      fetch(`/api/customer/data/bank/deals?id=${dealId}`),
      ensureSecondaryListsLoaded(),
    ]);
    if (res.ok) {
      setViewingDeal(await res.json());
    }
  };

  const handleAddSalesPersonInView = async () => {
    if (!viewingDeal || !viewAddSpId) return;
    const existingIds = (viewingDeal.salesPersons || []).map((s) => s.id);
    const nextIds = Array.from(new Set([...existingIds, Number(viewAddSpId)]));
    const res = await fetch("/api/customer/data/bank/deals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updateSalesPersons: true, id: viewingDeal.deal.id, sales_person_ids: nextIds }),
    });
    if (!res.ok) {
      notify("Failed to assign Sales Person", "error");
      return;
    }
    setViewAddSpId("");
    notify("Sales Person assigned to deal!");
    await handleViewDeal(viewingDeal.deal.id);
    await loadDealsAndLinks();
  };

  const handleRemoveParticipant = async (dcId: number) => {
    if (!confirm("Remove this customer from the deal? Their independent profile remains intact.")) {
      return;
    }
    const res = await fetch("/api/customer/data/bank/deals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ removeDealCustomerId: dcId }),
    });
    if (res.ok) {
      notify("Customer removed from deal");
      if (viewingDeal) await handleViewDeal(viewingDeal.deal.id);
      if (editingDeal) await openEditSharedDeal(editingDeal);
      await loadDealsAndLinks();
    }
  };

  const dealStatuses =
    dropdowns.deal_status?.length > 0
      ? dropdowns.deal_status.map((o) => o.option_value)
      : ["In Progress", "Under Transfer", "Completed"];

  return (
    <div className="space-y-6">
      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#164B34]/12 bg-white p-4 shadow-sm">
        <div className="flex flex-1 items-center gap-2 rounded-lg border bg-[#F6F7F2] px-3 py-2 sm:max-w-sm">
          <Search className="h-4 w-4 text-gray-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void loadDealsAndLinks()}
            placeholder="Search Deal ID, Project, Unit, Customer..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border px-3 py-2 text-xs font-medium"
        >
          <option value="All">All Deal Types</option>
          <option value="Fresh">Fresh</option>
          <option value="Resale">Resale</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border px-3 py-2 text-xs font-medium"
        >
          <option value="All">All Statuses</option>
          {dealStatuses.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void loadDealsAndLinks()}
          className="rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white"
        >
          Search
        </button>
      </div>

      {/* Deals Registry Table */}
      <div className="overflow-hidden rounded-xl border border-[#164B34]/12 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
              Deals Master Registry ({deals.length})
            </h2>
            <p className="text-xs text-gray-500">
              Shared property details are stored once per deal and update across all buyers &amp; sellers automatically.
            </p>
          </div>
          <Link
            href="/customer/data/bank/add"
            className="rounded-lg bg-[#0C3323] px-4 py-2 text-xs font-semibold text-[#E0C796]"
          >
            + Add Deal
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
              <tr>
                <th className="px-4 py-3">Deal ID &amp; Created</th>
                <th className="px-4 py-3">Project &amp; Unit</th>
                <th className="px-4 py-3">Type / Size</th>
                <th className="px-4 py-3">Deal Type &amp; ATS Date</th>
                <th className="px-4 py-3">Buyers, Sellers &amp; Sales Person</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {deals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-gray-400">
                    No deals match your filters yet.
                  </td>
                </tr>
              ) : (
                deals.map((d) => (
                  <tr key={d.id} className="hover:bg-[#F6F7F2]/50">
                    <td className="px-4 py-3">
                      <span className="font-mono font-bold text-[#0C3323]">{d.deal_code}</span>
                      <span className="block text-[10px] text-gray-500">
                        {d.created_at ? String(d.created_at).slice(0, 16).replace("T", " ") : ""}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#164B34]">{d.project_name_snapshot}</p>
                      <div className="flex items-center gap-2 text-[11px] text-gray-600">
                        <span>Unit {d.unit_number_snapshot}</span>
                        {parseDealPhotos(d.photo_urls).length > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[#F6F7F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#164B34]">
                            <ImageIcon className="h-2.5 w-2.5 text-[#C6A66C]" />
                            {parseDealPhotos(d.photo_urls).length}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {d.property_type}
                      <span className="block text-[11px] text-gray-500">
                        {d.property_size_display
                          ? `${d.property_size_display} ${d.property_size_unit}`
                          : "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[#0C3323]">{d.deal_type}</span>
                      <span className="block text-[11px] text-gray-500">
                        {d.deal_date ? String(d.deal_date).slice(0, 10) : "ATS Date pending"}
                      </span>
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <span className="font-bold text-[#164B34]">
                        {d.buyers_count || 0} Buyer(s) · {d.sellers_count || 0} Seller(s)
                      </span>
                      <p className="truncate text-[11px] text-gray-500">
                        {d.customer_names || "No customers linked yet"}
                      </p>
                      {d.sales_person_names && (
                        <p className="truncate text-[10px] font-semibold text-[#C6A66C]">
                          SP: {d.sales_person_names}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-[#F6F7F2] px-2.5 py-1 text-[10px] font-bold text-[#164B34]">
                        {d.deal_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleViewDeal(d.id)}
                          title="View Complete Deal Details, Sales Persons, Remarks & PDF"
                          className="rounded-lg bg-[#F6F7F2] p-1.5 text-[#164B34] hover:bg-[#164B34] hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <a
                          href={`/api/customer/data/bank/deals/${d.id}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          title="Download Deal Summary PDF"
                          className="rounded-lg bg-[#F6F7F2] p-1.5 text-[#164B34] hover:bg-[#164B34] hover:text-white"
                        >
                          <FileText className="h-3.5 w-3.5" />
                        </a>
                        {can("customer_bank.edit") && (
                          <button
                            type="button"
                            onClick={() => void openEditSharedDeal(d)}
                            title="Edit Shared Deal Information"
                            className="rounded-lg bg-[#F6F7F2] p-1.5 text-[#0C3323] hover:bg-[#C6A66C]/30"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Shared Deal Modal (Deal Status, ATS Date, Buyer & Seller Details, Sales Persons, Remarks, Photos, Documents) */}
      {editingDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveSharedDeal}
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#C6A66C]">
                  {editingDeal.deal_code} · Updates Reflect Across All Linked Customers
                </p>
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  Edit Deal Register Entry
                </h3>
              </div>
              <button type="button" onClick={() => setEditingDeal(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">Deal Status *</label>
                <select
                  value={editDealForm.deal_status}
                  onChange={(e) =>
                    setEditDealForm({ ...editDealForm, deal_status: e.target.value })
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                >
                  {dealStatuses.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  ATS Date (Deal Date)
                </label>
                <input
                  type="date"
                  value={editDealForm.deal_date}
                  onChange={(e) =>
                    setEditDealForm({ ...editDealForm, deal_date: e.target.value })
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">Deal Type</label>
                <select
                  value={editDealForm.deal_type}
                  onChange={(e) =>
                    setEditDealForm({ ...editDealForm, deal_type: e.target.value })
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                >
                  <option value="Fresh">Fresh</option>
                  <option value="Resale">Resale</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Property Type
                </label>
                <input
                  value={editDealForm.property_type}
                  onChange={(e) =>
                    setEditDealForm({ ...editDealForm, property_type: e.target.value })
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Complete Property Details *
                </label>
                <textarea
                  required
                  rows={2}
                  value={editDealForm.complete_property_details}
                  onChange={(e) =>
                    setEditDealForm({
                      ...editDealForm,
                      complete_property_details: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>

              {/* 3. Buyer & Seller Details Editor */}
              <div className="rounded-xl border border-[#164B34]/15 bg-[#F6F7F2]/60 p-3.5 sm:col-span-2">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#164B34]">
                  Buyer &amp; Seller Details ({editParticipants.length})
                </p>
                <div className="space-y-2">
                  {editParticipants.map((p) => (
                    <div
                      key={p.deal_customer_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#0C3323]">{p.customer_code}</span>{" "}
                        · <strong>{p.customer_name}</strong> ({p.phone_number})
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={p.customer_type}
                          onChange={async (e) => {
                            const nextType = e.target.value === "Seller" ? "Seller" : "Buyer";
                            await fetch("/api/customer/data/bank/deals", {
                              method: "PUT",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                updateParticipantRole: true,
                                dealCustomerId: p.deal_customer_id,
                                customer_type: nextType,
                              }),
                            });
                            setEditParticipants((prev) =>
                              prev.map((x) =>
                                x.deal_customer_id === p.deal_customer_id
                                  ? { ...x, customer_type: nextType }
                                  : x
                              )
                            );
                            notify(`Updated role to ${nextType}`);
                          }}
                          className="rounded border px-2 py-1 text-[11px] font-semibold"
                        >
                          <option value="Buyer">Buyer</option>
                          <option value="Seller">Seller</option>
                        </select>
                        <Link
                          href={`/customer/data/bank/edit/${p.customer_id}`}
                          className="rounded border px-2 py-1 text-[11px] font-semibold text-[#164B34]"
                        >
                          Edit Profile
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleRemoveParticipant(p.deal_customer_id)}
                          className="rounded bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-600"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <select
                    value={addExistingClientId}
                    onChange={(e) => setAddExistingClientId(e.target.value)}
                    className="flex-1 rounded-lg border bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Attach existing Client Code...</option>
                    {clientLookupList.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.customer_code} · {c.customer_name} ({c.phone_number})
                      </option>
                    ))}
                  </select>
                  <select
                    value={addExistingRole}
                    onChange={(e) => setAddExistingRole(e.target.value as "Buyer" | "Seller")}
                    className="rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="Buyer">Buyer</option>
                    <option value="Seller">Seller</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleAttachExistingParticipantInEdit()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#164B34] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>
              </div>

              {/* Sales Persons Selector */}
              <div className="rounded-xl border border-[#164B34]/15 bg-[#F6F7F2]/60 p-3.5 sm:col-span-2">
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-[#164B34]">
                  Sales Person(s) ({editDealForm.sales_person_ids.length})
                </label>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={addEditSalesPersonId}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      if (id > 0 && !editDealForm.sales_person_ids.includes(id)) {
                        setEditDealForm((prev) => ({
                          ...prev,
                          sales_person_ids: [...prev.sales_person_ids, id],
                        }));
                      }
                      setAddEditSalesPersonId("");
                    }}
                    className="flex-1 rounded-lg border bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="">+ Select Sales Person Code...</option>
                    {salesPersonsMaster.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.sales_person_code} · {sp.name} ({sp.phone_number})
                      </option>
                    ))}
                  </select>
                </div>
                {editDealForm.sales_person_ids.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {editDealForm.sales_person_ids.map((spId) => {
                      const sp = salesPersonsMaster.find((s) => s.id === spId);
                      return (
                        <span
                          key={spId}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#0C3323] px-3 py-1 text-[11px] font-semibold text-[#E0C796]"
                        >
                          {sp ? `${sp.sales_person_code} · ${sp.name}` : `SP #${spId}`}
                          <button
                            type="button"
                            onClick={() =>
                              setEditDealForm((prev) => ({
                                ...prev,
                                sales_person_ids: prev.sales_person_ids.filter((id) => id !== spId),
                              }))
                            }
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Any Remarks */}
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">Remarks</label>
                <textarea
                  rows={2}
                  value={editDealForm.remarks}
                  onChange={(e) => setEditDealForm({ ...editDealForm, remarks: e.target.value })}
                  placeholder="Enter any remarks..."
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>

              {/* Deal Photos + Documents */}
              <div className="sm:col-span-2">
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#164B34]">
                    Deal / Property Photos ({editDealForm.photo_urls.length})
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#F6F7F2] px-3 py-1.5 text-xs font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white">
                    {uploadingDealPhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    Add Photo(s)
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={async (e) => {
                        const added = await uploadDealPhotoFiles(e.target.files);
                        if (added.length > 0) {
                          setEditDealForm((prev) => ({
                            ...prev,
                            photo_urls: [...prev.photo_urls, ...added],
                          }));
                        }
                      }}
                    />
                  </label>
                </div>
                {editDealForm.photo_urls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {editDealForm.photo_urls.map((url, idx) => (
                      <div key={idx} className="relative h-16 w-16 overflow-hidden rounded-lg border">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={`Deal photo ${idx + 1}`} className="h-full w-full object-cover" />
                        <button
                          type="button"
                          onClick={() =>
                            setEditDealForm((prev) => ({
                              ...prev,
                              photo_urls: prev.photo_urls.filter((_, i) => i !== idx),
                            }))
                          }
                          className="absolute right-0.5 top-0.5 rounded-full bg-red-600 p-0.5 text-white shadow"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#164B34]">
                    Deal Documents ({editDealForm.document_urls.length})
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#F6F7F2] px-3 py-1.5 text-xs font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white">
                    {uploadingDoc ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    Attach Document(s)
                    <input
                      type="file"
                      multiple
                      accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                      className="hidden"
                      onChange={async (e) => {
                        const added = await handleUploadDealDocs(e.target.files);
                        if (added.length > 0) {
                          setEditDealForm((prev) => ({
                            ...prev,
                            document_urls: [...prev.document_urls, ...added],
                          }));
                        }
                      }}
                    />
                  </label>
                </div>
                {editDealForm.document_urls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {editDealForm.document_urls.map((doc, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 rounded-lg border bg-[#F6F7F2] px-2.5 py-1 text-xs"
                      >
                        <a href={doc.url} target="_blank" rel="noreferrer" className="font-semibold text-[#164B34] hover:underline">
                          {doc.name}
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setEditDealForm((prev) => ({
                              ...prev,
                              document_urls: prev.document_urls.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-red-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t pt-4">
              <button
                type="button"
                onClick={() => setEditingDeal(null)}
                className="rounded-lg border px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#164B34] px-5 py-2 text-xs font-semibold text-white"
              >
                Save Shared Deal Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Deal Details (Sales Persons, Deal Data, Creation Date & Time, Remarks, Photos, Documents & PDF Download) */}
      {viewingDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#C6A66C]">
                  {viewingDeal.deal.deal_code} · {viewingDeal.deal.project_name_snapshot}
                </p>
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  Deal Details &amp; Summary (Unit {viewingDeal.deal.unit_number_snapshot})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/customer/data/bank/deals/${viewingDeal.deal.id}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C3323] px-3.5 py-2 text-xs font-semibold text-[#E0C796] hover:bg-[#164B34]"
                >
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </a>
                <button type="button" onClick={() => setViewingDeal(null)}>
                  <X className="h-5 w-5 text-gray-500" />
                </button>
              </div>
            </div>

            {/* 2 & 3. Full Deal Data + Deal Creation Date & Time */}
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border bg-[#F6F7F2] p-4 text-xs sm:grid-cols-5">
              <div>
                <span className="block text-[10px] text-gray-500">Property Type</span>
                <strong>{viewingDeal.deal.property_type}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-gray-500">Size</span>
                <strong>
                  {viewingDeal.deal.property_size_display
                    ? `${viewingDeal.deal.property_size_display} ${viewingDeal.deal.property_size_unit}`
                    : "—"}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-gray-500">Deal Type &amp; Status</span>
                <strong>
                  {viewingDeal.deal.deal_type} · {viewingDeal.deal.deal_status}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-gray-500">ATS Date</span>
                <strong>
                  {viewingDeal.deal.deal_date
                    ? String(viewingDeal.deal.deal_date).slice(0, 10)
                    : "—"}
                </strong>
              </div>
              <div>
                <span className="flex items-center gap-1 text-[10px] text-gray-500">
                  <Clock className="h-3 w-3 text-[#C6A66C]" /> Creation Date &amp; Time
                </span>
                <strong className="font-mono">
                  {viewingDeal.deal.created_at
                    ? String(viewingDeal.deal.created_at).slice(0, 19).replace("T", " ")
                    : "—"}
                </strong>
              </div>
              <div className="col-span-2 sm:col-span-5 border-t border-[#164B34]/10 pt-2">
                <span className="block text-[10px] text-gray-500">Complete Property Details</span>
                <p className="font-medium text-[#0C3323]">
                  {viewingDeal.deal.complete_property_details}
                </p>
              </div>
            </div>

            {/* 1. Sales Person Details (View & Quick Add) */}
            <div className="mt-4 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#164B34]">
                  <UserCheck className="h-3.5 w-3.5 text-[#C6A66C]" />
                  Sales Person Details ({viewingDeal.salesPersons?.length || 0})
                </h4>
                {can("customer_bank.edit") && (
                  <div className="flex items-center gap-2">
                    <select
                      value={viewAddSpId}
                      onChange={(e) => setViewAddSpId(e.target.value)}
                      className="rounded-lg border px-2.5 py-1 text-xs"
                    >
                      <option value="">Select Sales Person...</option>
                      {salesPersonsMaster.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.sales_person_code} · {sp.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleAddSalesPersonInView()}
                      className="rounded-lg bg-[#164B34] px-3 py-1 text-xs font-semibold text-white"
                    >
                      + Assign
                    </button>
                  </div>
                )}
              </div>
              {(!viewingDeal.salesPersons || viewingDeal.salesPersons.length === 0) ? (
                <p className="mt-2 text-xs text-gray-400">No Sales Person assigned yet.</p>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {viewingDeal.salesPersons.map((sp) => (
                    <span
                      key={sp.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#C6A66C]/40 bg-[#F6F7F2] px-3 py-1 text-xs font-semibold text-[#0C3323]"
                    >
                      {sp.sales_person_code} · {sp.name} ({sp.phone_number})
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* 4. Any Remarks */}
            <div className="mt-4 rounded-xl border p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#164B34]">
                Any Remarks
              </h4>
              <p className="mt-1.5 text-xs text-gray-700">
                {viewingDeal.deal.remarks || "No remarks entered for this deal."}
              </p>
            </div>

            {/* Deal Photos Section Inside Deals Registry */}
            <div className="mt-4 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#164B34]">
                  <ImageIcon className="h-3.5 w-3.5 text-[#C6A66C]" />
                  Property / Deal Photos ({parseDealPhotos(viewingDeal.deal.photo_urls).length})
                </h4>
                {(can("customer_bank.create") || can("customer_bank.edit")) && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#164B34] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0C3323]">
                    {uploadingDealPhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-[#E0C796]" />
                    )}
                    Add Photo(s)
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={async (e) => {
                        const existing = parseDealPhotos(viewingDeal.deal.photo_urls);
                        const added = await uploadDealPhotoFiles(e.target.files);
                        if (added.length > 0) {
                          await handleSavePhotosInsideView(viewingDeal.deal.id, [
                            ...existing,
                            ...added,
                          ]);
                        }
                      }}
                    />
                  </label>
                )}
              </div>

              {parseDealPhotos(viewingDeal.deal.photo_urls).length === 0 ? (
                <p className="mt-3 text-center text-xs text-gray-400">
                  No photos uploaded for this deal yet.
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {parseDealPhotos(viewingDeal.deal.photo_urls).map((url, idx) => (
                    <div key={idx} className="group relative aspect-square overflow-hidden rounded-xl border bg-gray-50">
                      <a href={url} target="_blank" rel="noreferrer" className="block h-full w-full">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={`Deal photo ${idx + 1}`} className="h-full w-full object-cover" />
                      </a>
                      {can("customer_bank.edit") && (
                        <button
                          type="button"
                          onClick={() => {
                            const existing = parseDealPhotos(viewingDeal.deal.photo_urls);
                            void handleSavePhotosInsideView(
                              viewingDeal.deal.id,
                              existing.filter((_, i) => i !== idx)
                            );
                          }}
                          title="Delete Photo"
                          className="absolute right-1 top-1 rounded-full bg-red-600/90 p-1 text-white opacity-90 hover:bg-red-700"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Documents Tab inside View Deal */}
            {parseJsonList<DealDocumentItem>(viewingDeal.deal.document_urls).length > 0 && (
              <div className="mt-4 rounded-xl border p-4">
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#164B34]">
                  <FileText className="h-3.5 w-3.5 text-[#C6A66C]" />
                  Deal Documents
                </h4>
                <div className="flex flex-wrap gap-2">
                  {parseJsonList<DealDocumentItem>(viewingDeal.deal.document_urls).map((doc, idx) => (
                    <a
                      key={idx}
                      href={doc.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border bg-[#F6F7F2] px-3 py-1.5 text-xs font-semibold text-[#164B34] hover:border-[#164B34]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#C6A66C]" />
                      {doc.name}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Buyers & Sellers List */}
            <div className="mt-4 divide-y rounded-xl border">
              {viewingDeal.participants.length === 0 ? (
                <p className="p-6 text-center text-xs text-gray-400">
                  No customers currently linked to this deal.
                </p>
              ) : (
                viewingDeal.participants.map((p) => (
                  <div
                    key={p.deal_customer_id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      {p.photo_url && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={p.photo_url}
                          alt={p.customer_name}
                          className="h-9 w-9 rounded-full border border-[#C6A66C]/50 object-cover"
                        />
                      )}
                      <div>
                        <span
                          className={`mr-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            p.customer_type === "Buyer"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {p.customer_type}
                        </span>
                        <strong className="text-[#0C3323]">
                          {p.customer_code} · {p.customer_name}
                        </strong>
                        <p className="mt-0.5 text-[11px] text-gray-500">
                          {p.phone_number}
                          {p.email_id ? ` · ${p.email_id}` : ""}
                          {p.pan_masked ? ` · PAN: ${p.pan_masked}` : ""}
                          {p.aadhaar_masked ? ` · Aadhaar: ${p.aadhaar_masked}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/customer/data/bank/view/${p.customer_id}`}
                        className="inline-flex items-center gap-1 rounded bg-[#F6F7F2] px-2.5 py-1 font-semibold text-[#164B34]"
                      >
                        <Eye className="h-3 w-3" /> View
                      </Link>
                      {can("customer_bank.edit") && (
                        <button
                          type="button"
                          onClick={() => handleRemoveParticipant(p.deal_customer_id)}
                          className="rounded bg-red-50 px-2.5 py-1 font-semibold text-red-600"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CustomerDataBankDealsPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-white" />}>
      <DealsRegistryContent />
    </Suspense>
  );
}
