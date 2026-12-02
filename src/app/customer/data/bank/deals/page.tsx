"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Edit3,
  Share2,
  Copy,
  MessageCircle,
  Mail,
  RefreshCw,
  Ban,
  Eye,
  X,
  Search,
  Check,
  Link2,
  Camera,
  Trash2,
  Loader2,
  Image as ImageIcon,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import type {
  CustomerBankDeal,
  CustomerBankFormLinkRow,
} from "@/types/customerBank";

function parseDealPhotos(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x) => String(x || "").trim()).filter(Boolean);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((x) => String(x || "").trim()).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

function DealsRegistryContent() {
  const searchParams = useSearchParams();
  const { can, dropdowns, projects, notify } = useCustomerDataBank();

  const [deals, setDeals] = useState<CustomerBankDeal[]>([]);
  const [links, setLinks] = useState<CustomerBankFormLinkRow[]>([]);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "All");
  const [typeFilter, setTypeFilter] = useState(searchParams.get("dealType") || "All");

  // Edit Shared Deal Modal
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
  });
  const [uploadingDealPhoto, setUploadingDealPhoto] = useState(false);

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
    }>;
  } | null>(null);

  // Shareable Client Link Modal
  const [linkDeal, setLinkDeal] = useState<CustomerBankDeal | null>(null);
  const [linkForm, setLinkForm] = useState({
    customer_type: "Buyer" as "Buyer" | "Seller",
    expiry_hours: 72,
    require_otp: false,
    collect_pan: true,
    collect_aadhaar: false,
    notes: "",
  });
  const [generatedShare, setGeneratedShare] = useState<{
    formUrl: string;
    whatsappMessage: string;
    whatsappUrl: string;
    dealCode: string;
    customerType: string;
  } | null>(null);
  const [copiedFlag, setCopiedFlag] = useState<string | null>(null);

  const loadDealsAndLinks = async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (statusFilter !== "All") params.set("status", statusFilter);
    if (typeFilter !== "All") params.set("dealType", typeFilter);

    const [dRes, lRes] = await Promise.all([
      fetch(`/api/customer/data/bank/deals?${params.toString()}`),
      fetch("/api/customer/data/bank/links"),
    ]);
    if (dRes.ok) {
      const dd = await dRes.json();
      setDeals(dd.deals || []);
    }
    if (lRes.ok) {
      const ld = await lRes.json();
      setLinks(ld.links || []);
    }
  };

  useEffect(() => {
    void loadDealsAndLinks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, typeFilter]);

  const openEditSharedDeal = (d: CustomerBankDeal) => {
    setEditingDeal(d);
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

  const handleViewDeal = async (dealId: number) => {
    const res = await fetch(`/api/customer/data/bank/deals?id=${dealId}`);
    if (res.ok) {
      setViewingDeal(await res.json());
    }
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
    if (res.ok && viewingDeal) {
      notify("Customer removed from deal");
      await handleViewDeal(viewingDeal.deal.id);
      await loadDealsAndLinks();
    }
  };

  const handleGenerateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkDeal) return;
    const res = await fetch("/api/customer/data/bank/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deal_id: linkDeal.id, ...linkForm }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Unable to generate link", "error");
      return;
    }
    setGeneratedShare({
      formUrl: d.formUrl,
      whatsappMessage: d.whatsappMessage,
      whatsappUrl: d.whatsappUrl,
      dealCode: d.dealCode,
      customerType: d.customerType,
    });
    notify("Cryptographically secure client form link created!");
    await loadDealsAndLinks();
  };

  const handleLinkAction = async (id: number, action: "revoke" | "regenerate") => {
    const res = await fetch("/api/customer/data/bank/links", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Action failed", "error");
      return;
    }
    if (action === "regenerate") {
      setGeneratedShare({
        formUrl: d.formUrl,
        whatsappMessage: d.whatsappMessage,
        whatsappUrl: d.whatsappUrl,
        dealCode: "Regenerated Link",
        customerType: "",
      });
      notify("Fresh secure link generated (old token revoked)!");
    } else {
      notify("Client form link revoked immediately.");
    }
    await loadDealsAndLinks();
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(key);
      setTimeout(() => setCopiedFlag(null), 2000);
      notify("Copied to clipboard!");
    } catch {
      notify("Clipboard copy blocked by browser", "error");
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
                <th className="px-4 py-3">Deal ID</th>
                <th className="px-4 py-3">Project &amp; Unit</th>
                <th className="px-4 py-3">Type / Size</th>
                <th className="px-4 py-3">Deal Type &amp; ATS Date</th>
                <th className="px-4 py-3">Buyers &amp; Sellers</th>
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
                    <td className="px-4 py-3 font-mono font-bold text-[#0C3323]">
                      {d.deal_code}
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
                          title="View Complete Deal Details, Photos & Participants"
                          className="rounded-lg bg-[#F6F7F2] p-1.5 text-[#164B34] hover:bg-[#164B34] hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {can("customer_bank.edit") && (
                          <button
                            type="button"
                            onClick={() => openEditSharedDeal(d)}
                            title="Edit Shared Deal Information"
                            className="rounded-lg bg-[#F6F7F2] p-1.5 text-[#0C3323] hover:bg-[#C6A66C]/30"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {can("customer_bank.links.manage") && (
                          <button
                            type="button"
                            onClick={() => {
                              setLinkDeal(d);
                              setGeneratedShare(null);
                            }}
                            title="Generate Client Form Link"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#164B34] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0C3323]"
                          >
                            <Share2 className="h-3 w-3 text-[#E0C796]" /> Client Link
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

      {/* Shareable Client Form Links Tracking Table */}
      {can("customer_bank.links.manage") && (
        <div className="overflow-hidden rounded-xl border border-[#164B34]/12 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b px-6 py-4">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[#C6A66C]" />
              <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
                Generated Client Form Links ({links.length})
              </h3>
            </div>
            <span className="text-[11px] text-gray-500">
              Only SHA-256 token hashes are stored in MySQL
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-4 py-2.5">Token Ref</th>
                  <th className="px-4 py-2.5">Deal &amp; Unit</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Expires</th>
                  <th className="px-4 py-2.5 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {links.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-gray-400">
                      No client form links generated yet.
                    </td>
                  </tr>
                ) : (
                  links.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-3 font-mono text-[11px] font-bold text-[#0C3323]">
                        {l.token_prefix}…
                        {l.reference_code && (
                          <span className="block text-[10px] text-emerald-700">
                            Ref: {l.reference_code}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[#164B34]">
                          {l.deal_code} · {l.project_name}
                        </span>
                        <span className="block text-[11px] text-gray-500">
                          Unit {l.unit_number}
                        </span>
                      </td>
                      <td className="px-4 py-3">{l.customer_type}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            l.status === "Approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : l.status === "Submitted" || l.status === "Under Review"
                              ? "bg-blue-100 text-blue-800"
                              : l.status === "Revoked" || l.status === "Expired" || l.status === "Rejected"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {l.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-gray-500">
                        {new Date(l.expires_at).toLocaleString("en-IN")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {["Link Generated", "Opened", "Expired"].includes(l.status) && (
                            <button
                              type="button"
                              onClick={() => handleLinkAction(l.id, "regenerate")}
                              className="inline-flex items-center gap-1 rounded bg-[#F6F7F2] px-2.5 py-1 text-[11px] font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white"
                            >
                              <RefreshCw className="h-3 w-3" /> Regenerate
                            </button>
                          )}
                          {["Link Generated", "Opened"].includes(l.status) && (
                            <button
                              type="button"
                              onClick={() => handleLinkAction(l.id, "revoke")}
                              className="inline-flex items-center gap-1 rounded bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              <Ban className="h-3 w-3" /> Revoke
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
      )}

      {/* Edit Shared Deal Modal */}
      {editingDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveSharedDeal}
            className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#C6A66C]">
                  {editingDeal.deal_code} · Updates Reflect Across All Linked Customers
                </p>
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  Edit Shared Deal &amp; Property Details
                </h3>
              </div>
              <button type="button" onClick={() => setEditingDeal(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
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
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">Deal Status</label>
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
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Deal Date (ATS Date)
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

      {/* View Deal Details, Photos & Participants Modal */}
      {viewingDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#C6A66C]">
                  {viewingDeal.deal.deal_code} · {viewingDeal.deal.project_name_snapshot}
                </p>
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  Deal Details &amp; Photos (Unit {viewingDeal.deal.unit_number_snapshot})
                </h3>
              </div>
              <button type="button" onClick={() => setViewingDeal(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border bg-[#F6F7F2] p-4 text-xs sm:grid-cols-4">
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
              <div className="col-span-2 sm:col-span-4 border-t border-[#164B34]/10 pt-2">
                <span className="block text-[10px] text-gray-500">Complete Property Details</span>
                <p className="font-medium text-[#0C3323]">
                  {viewingDeal.deal.complete_property_details}
                </p>
              </div>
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
                          {p.phone_number} {p.email_id ? `· ${p.email_id}` : ""}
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

      {/* Generate & Share Client Form Link Modal (WhatsApp + Email + Copy) */}
      {(linkDeal || generatedShare) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#C6A66C]">
                  Secure Tokenized Client Form
                </p>
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  {generatedShare ? "Ready to Share With Client" : `Share Form for ${linkDeal?.deal_code}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLinkDeal(null);
                  setGeneratedShare(null);
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!generatedShare && linkDeal ? (
              <form onSubmit={handleGenerateLink} className="mt-4 space-y-4 text-xs">
                <div className="rounded-lg border bg-[#F6F7F2] p-3">
                  <p className="font-semibold text-[#0C3323]">
                    {linkDeal.project_name_snapshot} · Unit {linkDeal.unit_number_snapshot}
                  </p>
                  <p className="mt-0.5 text-gray-600">{linkDeal.complete_property_details}</p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-semibold text-[#164B34]">
                      Customer Role *
                    </label>
                    <select
                      value={linkForm.customer_type}
                      onChange={(e) =>
                        setLinkForm({
                          ...linkForm,
                          customer_type: e.target.value as "Buyer" | "Seller",
                        })
                      }
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    >
                      <option value="Buyer">Buyer</option>
                      <option value="Seller">Seller</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-[#164B34]">
                      Link Expiry (Hours)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      value={linkForm.expiry_hours}
                      onChange={(e) =>
                        setLinkForm({ ...linkForm, expiry_hours: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-lg border border-gray-200 p-3">
                  <label className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={linkForm.require_otp}
                      onChange={(e) =>
                        setLinkForm({ ...linkForm, require_otp: e.target.checked })
                      }
                      className="accent-[#164B34]"
                    />
                    Require Client OTP Verification before submit
                  </label>
                  <label className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={linkForm.collect_pan}
                      onChange={(e) =>
                        setLinkForm({ ...linkForm, collect_pan: e.target.checked })
                      }
                      className="accent-[#164B34]"
                    />
                    Include optional PAN field
                  </label>
                  <label className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={linkForm.collect_aadhaar}
                      onChange={(e) =>
                        setLinkForm({ ...linkForm, collect_aadhaar: e.target.checked })
                      }
                      className="accent-[#164B34]"
                    />
                    Include optional Aadhaar field (where lawful &amp; necessary)
                  </label>
                </div>

                <button
                  type="submit"
                  className="w-full rounded-xl bg-[#164B34] py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#0C3323]"
                >
                  Generate Encrypted Client Form Link
                </button>
              </form>
            ) : generatedShare ? (
              <div className="mt-4 space-y-4 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-[#164B34]">
                    Unique Client Form URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={generatedShare.formUrl}
                      className="flex-1 rounded-lg border bg-[#F6F7F2] px-3 py-2 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(generatedShare.formUrl, "url")}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0C3323] px-3 py-2 font-semibold text-[#E0C796]"
                    >
                      {copiedFlag === "url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy Link
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#164B34]">
                    Pre-filled WhatsApp / Email Message (Zero PII Included)
                  </label>
                  <textarea
                    readOnly
                    rows={8}
                    value={generatedShare.whatsappMessage}
                    className="w-full rounded-lg border bg-[#F6F7F2] p-3 text-[11px]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => copyText(generatedShare.whatsappMessage, "msg")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#164B34]/20 bg-[#F6F7F2] px-3 py-2.5 font-semibold text-[#0C3323]"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Message
                  </button>
                  <a
                    href={generatedShare.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2.5 font-bold text-white"
                  >
                    <MessageCircle className="h-4 w-4" /> Share WhatsApp
                  </a>
                  <a
                    href={`mailto:?subject=${encodeURIComponent(
                      "Growth Realtech — Complete Your Customer Registration Form"
                    )}&body=${encodeURIComponent(generatedShare.whatsappMessage)}`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#164B34] px-3 py-2.5 font-semibold text-white"
                  >
                    <Mail className="h-3.5 w-3.5" /> Share Email
                  </a>
                </div>
              </div>
            ) : null}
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
