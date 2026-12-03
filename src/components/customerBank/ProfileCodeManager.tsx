"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  Loader2,
  Plus,
  Search,
  Share2,
  ShieldAlert,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";

export interface ProfileRecord {
  id: number;
  customer_code?: string;
  sales_person_code?: string;
  customer_name?: string;
  name?: string;
  father_husband_name: string | null;
  phone_number: string;
  email_id: string | null;
  gender: string | null;
  date_of_birth: string | null;
  pan_masked: string | null;
  aadhaar_last4: string | null;
  aadhaar_masked: string | null;
  address_line1: string | null;
  address_line2: string | null;
  address_line3: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  complete_address: string | null;
  photo_url?: string | null;
  is_active: number;
  deals_count?: number;
}

const EMPTY_FORM = {
  id: 0,
  name: "",
  father_husband_name: "",
  phone_number: "",
  email_id: "",
  gender: "Male",
  date_of_birth: "",
  pan_number: "",
  aadhaar_number: "",
  address_line1: "",
  address_line2: "",
  address_line3: "",
  city: "",
  district: "",
  state: "",
  pincode: "",
  photo_url: "",
};

export default function ProfileCodeManager({ mode }: { mode: "client" | "sales_person" }) {
  const { can, notify } = useCustomerDataBank();
  const isClient = mode === "client";
  const apiBase = isClient
    ? "/api/customer/data/bank/profiles/clients"
    : "/api/customer/data/bank/profiles/sales-persons";
  const singularTitle = isClient ? "Client Code" : "Sales Person Code";
  const codePrefix = isClient ? "GR-CUSID" : "GR-SPID";

  const [records, setRecords] = useState<ProfileRecord[]>(() => {
    const cached = readAdminCacheJson<{
      clients?: ProfileRecord[];
      salesPersons?: ProfileRecord[];
    }>(`${apiBase}?q=`);
    return (isClient ? cached?.clients : cached?.salesPersons) || [];
  });
  const [searchQ, setSearchQ] = useState("");
  const [loading, setLoading] = useState(records.length === 0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Send Form Link modal
  const [linkModalTarget, setLinkModalTarget] = useState<{
    id: number | null;
    code: string;
    name: string;
  } | null>(null);
  const [linkOpts, setLinkOpts] = useState({
    expiry_hours: 72,
    require_otp: false,
    collect_pan: true,
    collect_aadhaar: true,
    notes: "",
  });
  const [generatedLink, setGeneratedLink] = useState<{
    formUrl: string;
    whatsappUrl: string;
  } | null>(null);
  const [generatingLink, setGeneratingLink] = useState(false);

  const loadRecords = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}?q=${encodeURIComponent(searchQ)}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setRecords(isClient ? d.clients || [] : d.salesPersons || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePhotoUpload = async (file: File) => {
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("scope", isClient ? "customer" : "sales_person");
      const res = await fetch("/api/customer/data/bank/upload", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || "Photo upload failed", "error");
        return;
      }
      setForm((prev) => ({ ...prev, photo_url: d.fileUrl }));
      notify("Photo uploaded!");
    } catch {
      notify("Network error uploading photo", "error");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRevealForEdit = async (id: number) => {
    const res = await fetch(apiBase, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revealSensitive", id }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Permission required to reveal PAN/Aadhaar", "error");
      return;
    }
    setForm((prev) => ({
      ...prev,
      pan_number: d.pan || "",
      aadhaar_number: d.aadhaar || "",
    }));
    notify("Unmasked PAN & Aadhaar loaded (access audited)", "info");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(apiBase, {
        method: form.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: form.id || undefined,
          name: form.name,
          father_husband_name: form.father_husband_name || null,
          phone_number: form.phone_number,
          email_id: form.email_id,
          gender: form.gender,
          date_of_birth: form.date_of_birth,
          pan_number: form.pan_number,
          aadhaar_number: form.aadhaar_number || null,
          address_line1: form.address_line1,
          address_line2: form.address_line2 || null,
          address_line3: form.address_line3 || null,
          city: form.city,
          district: form.district || null,
          state: form.state,
          pincode: form.pincode,
          photo_url: form.photo_url || null,
          is_active: 1,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || `Failed to save ${singularTitle}`, "error");
        return;
      }
      const code = isClient ? d.customer_code : d.sales_person_code;
      notify(form.id ? `${singularTitle} updated!` : `Created ${code}!`);
      setForm(EMPTY_FORM);
      await loadRecords();
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (r: ProfileRecord) => {
    setForm({
      id: r.id,
      name: (isClient ? r.customer_name : r.name) || "",
      father_husband_name: r.father_husband_name || "",
      phone_number: r.phone_number || "",
      email_id: r.email_id || "",
      gender: r.gender || "Male",
      date_of_birth: r.date_of_birth ? String(r.date_of_birth).slice(0, 10) : "",
      pan_number: r.pan_masked || "",
      aadhaar_number: r.aadhaar_last4 || r.aadhaar_masked || "",
      address_line1: r.address_line1 || r.complete_address || "",
      address_line2: r.address_line2 || "",
      address_line3: r.address_line3 || "",
      city: r.city || "",
      district: r.district || "",
      state: r.state || "",
      pincode: r.pincode || "",
      photo_url: r.photo_url || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGenerateLink = async () => {
    if (!linkModalTarget) return;
    setGeneratingLink(true);
    try {
      const res = await fetch("/api/customer/data/bank/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_type: mode,
          customer_id: isClient ? linkModalTarget.id : null,
          sales_person_id: !isClient ? linkModalTarget.id : null,
          expiry_hours: linkOpts.expiry_hours,
          require_otp: linkOpts.require_otp,
          collect_pan: linkOpts.collect_pan,
          collect_aadhaar: linkOpts.collect_aadhaar,
          notes: linkOpts.notes || `${singularTitle} KYC Link`,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || "Failed to generate link", "error");
        return;
      }
      setGeneratedLink({ formUrl: d.formUrl, whatsappUrl: d.whatsappUrl });
      notify("Secure KYC form link generated!");
    } finally {
      setGeneratingLink(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Quick Link to Send */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#164B34]/15 bg-white p-5 shadow-sm">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#C6A66C]">
            Profile Creation · {codePrefix} Auto Sequence
          </span>
          <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
            {singularTitle} Master Creation
          </h2>
          <p className="text-xs text-gray-500">
            PAN numbers are AES-256-GCM encrypted at rest; Aadhaar prefers last 4 digits (optional).
          </p>
        </div>
        {can("customer_bank.links.manage") && (
          <button
            type="button"
            onClick={() => {
              setLinkModalTarget({
                id: null,
                code: `New ${singularTitle}`,
                name: `Blank Registration Form`,
              });
              setGeneratedLink(null);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0C3323] px-4 py-2.5 text-xs font-semibold text-[#E0C796] shadow-sm hover:bg-[#164B34]"
          >
            <Share2 className="h-3.5 w-3.5" /> Link to Send (New {singularTitle})
          </button>
        )}
      </div>

      {/* Create / Edit Profile Form */}
      {(can("customer_bank.create") || can("customer_bank.edit")) && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-[#164B34]/15 bg-white p-6 shadow-sm"
        >
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
              {form.id ? `Edit ${singularTitle}` : `Create New ${singularTitle}`}
            </h3>
            <div className="flex items-center gap-2">
              {form.id > 0 && can("customer_bank.sensitive.view") && (
                <button
                  type="button"
                  onClick={() => void handleRevealForEdit(form.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
                >
                  <ShieldAlert className="h-3.5 w-3.5" /> Reveal PAN / Aadhaar
                </button>
              )}
              {form.id > 0 && (
                <button
                  type="button"
                  onClick={() => setForm(EMPTY_FORM)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-gray-600"
                >
                  Cancel Edit
                </button>
              )}
            </div>
          </div>

          {/* Photo Optional */}
          <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-[#164B34]/15 bg-[#F6F7F2] p-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#C6A66C]/50 bg-white shadow-sm">
              {form.photo_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={form.photo_url} alt="Profile" className="h-full w-full object-cover" />
              ) : (
                <User className="h-8 w-8 text-[#164B34]/35" />
              )}
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-[#0C3323]">Photo (Optional)</p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#164B34] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]">
                  {uploadingPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5 text-[#E0C796]" />
                  )}
                  {form.photo_url ? "Change Photo" : "Upload Photo"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePhotoUpload(f);
                    }}
                  />
                </label>
                {form.photo_url && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, photo_url: "" }))}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Core KYC Fields */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                {isClient ? "Client Name *" : "Sales Person Name *"}
              </label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Father / Husband Name
              </label>
              <input
                value={form.father_husband_name}
                onChange={(e) => setForm({ ...form, father_husband_name: e.target.value })}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Phone Number *
              </label>
              <input
                required
                value={form.phone_number}
                onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
                placeholder="+91 98XXXXXXXX"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">Email ID *</label>
              <input
                type="email"
                required
                value={form.email_id}
                onChange={(e) => setForm({ ...form, email_id: e.target.value })}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">Gender *</label>
              <select
                required
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Date of Birth *
              </label>
              <input
                type="date"
                required
                value={form.date_of_birth}
                onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                PAN Number * (Encrypted at Rest)
              </label>
              <input
                required
                value={form.pan_number}
                onChange={(e) => setForm({ ...form, pan_number: e.target.value.toUpperCase() })}
                placeholder="ABCDE1234F"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-xs uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Aadhaar No. (Last 4 Digits Preferred · Optional)
              </label>
              <input
                value={form.aadhaar_number}
                onChange={(e) => setForm({ ...form, aadhaar_number: e.target.value })}
                placeholder="1234 or 12-digit"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          {/* Structured Complete Address */}
          <div className="mt-5 rounded-xl border border-[#164B34]/12 bg-[#F6F7F2]/60 p-4">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[#164B34]">
              Complete Address *
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="lg:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  Address Line 1 *
                </label>
                <input
                  required
                  value={form.address_line1}
                  onChange={(e) => setForm({ ...form, address_line1: e.target.value })}
                  placeholder="House / Flat / Plot No., Street"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  Address Line 2
                </label>
                <input
                  value={form.address_line2}
                  onChange={(e) => setForm({ ...form, address_line2: e.target.value })}
                  placeholder="Sector / Locality"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  Address Line 3
                </label>
                <input
                  value={form.address_line3}
                  onChange={(e) => setForm({ ...form, address_line3: e.target.value })}
                  placeholder="Landmark"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">City *</label>
                <input
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  District
                </label>
                <input
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">State *</label>
                <input
                  required
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  Pincode *
                </label>
                <input
                  required
                  value={form.pincode}
                  onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#164B34] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#0C3323] disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5 text-[#E0C796]" />}
              {form.id ? `Update ${singularTitle}` : `Create ${singularTitle}`}
            </button>
          </div>
        </form>
      )}

      {/* Profile Directory */}
      <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
            Existing {singularTitle}s ({records.length})
          </h3>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border bg-[#F6F7F2] px-3 py-1.5">
              <Search className="h-3.5 w-3.5 text-gray-400" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void loadRecords()}
                placeholder={`Search ${codePrefix}, Name, Phone...`}
                className="w-48 bg-transparent text-xs outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadRecords()}
              className="rounded-lg bg-[#164B34] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Search
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
              <tr>
                <th className="px-4 py-3">{singularTitle}</th>
                <th className="px-4 py-3">Photo</th>
                <th className="px-4 py-3">Name &amp; Father</th>
                <th className="px-4 py-3">Phone &amp; Email</th>
                <th className="px-4 py-3">Gender &amp; DOB</th>
                <th className="px-4 py-3">PAN / Aadhaar</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && records.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                    Loading...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                    No {singularTitle.toLowerCase()} records created yet.
                  </td>
                </tr>
              ) : (
                records.map((r) => {
                  const code = (isClient ? r.customer_code : r.sales_person_code) || "";
                  const displayName = (isClient ? r.customer_name : r.name) || "";
                  return (
                    <tr key={r.id} className="hover:bg-[#F6F7F2]/50">
                      <td className="px-4 py-3 font-mono font-bold text-[#0C3323]">{code}</td>
                      <td className="px-4 py-3">
                        {r.photo_url ? (
                          <div className="flex items-center gap-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={r.photo_url}
                              alt={displayName}
                              className="h-8 w-8 rounded-full border object-cover"
                            />
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              Y
                            </span>
                          </div>
                        ) : (
                          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">
                            N
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#164B34]">{displayName}</p>
                        <p className="text-[11px] text-gray-500">{r.father_husband_name || "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p>{r.phone_number}</p>
                        <p className="text-[11px] text-gray-500">{r.email_id || "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p>{r.gender || "—"}</p>
                        <p className="text-[11px] text-gray-500">
                          {r.date_of_birth ? String(r.date_of_birth).slice(0, 10) : "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <p>PAN: {r.pan_masked || "—"}</p>
                        <p className="text-gray-500">UID: {r.aadhaar_masked || "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            r.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
                          }`}
                        >
                          {r.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {isClient && (
                            <Link
                              href={`/customer/data/bank/view/${r.id}`}
                              title="Customer 360 View"
                              className="rounded-lg bg-[#F6F7F2] p-1.5 text-[#164B34] hover:bg-[#164B34] hover:text-white"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Link>
                          )}
                          {can("customer_bank.edit") && (
                            <button
                              type="button"
                              onClick={() => startEdit(r)}
                              title="Edit Profile"
                              className="rounded-lg bg-[#F6F7F2] p-1.5 text-[#0C3323] hover:bg-[#C6A66C]/30"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {can("customer_bank.links.manage") && (
                            <button
                              type="button"
                              onClick={() => {
                                setLinkModalTarget({ id: r.id, code, name: displayName });
                                setGeneratedLink(null);
                              }}
                              title="Send KYC Form Link"
                              className="inline-flex items-center gap-1 rounded-lg bg-[#164B34] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0C3323]"
                            >
                              <Share2 className="h-3 w-3 text-[#E0C796]" /> Link to Send
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Send Link Modal */}
      {linkModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#C6A66C]">{linkModalTarget.code}</p>
                <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
                  Send {singularTitle} Form Link
                </h3>
                <p className="text-xs text-gray-500">{linkModalTarget.name}</p>
              </div>
              <button type="button" onClick={() => setLinkModalTarget(null)}>
                <X className="h-5 w-5 text-gray-400" />
              </button>
            </div>

            {!generatedLink ? (
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-[#164B34]">Link Expiry (Hours)</label>
                  <select
                    value={linkOpts.expiry_hours}
                    onChange={(e) => setLinkOpts({ ...linkOpts, expiry_hours: Number(e.target.value) })}
                    className="w-full rounded-lg border px-3 py-2"
                  >
                    <option value={24}>24 Hours</option>
                    <option value={72}>72 Hours (3 Days)</option>
                    <option value={168}>7 Days</option>
                    <option value={720}>30 Days</option>
                  </select>
                </div>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={linkOpts.collect_pan}
                    onChange={(e) => setLinkOpts({ ...linkOpts, collect_pan: e.target.checked })}
                  />
                  <span>Collect PAN Number (Encrypted at Rest)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={linkOpts.collect_aadhaar}
                    onChange={(e) => setLinkOpts({ ...linkOpts, collect_aadhaar: e.target.checked })}
                  />
                  <span>Collect Aadhaar (Last 4 Digits / Optional)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={linkOpts.require_otp}
                    onChange={(e) => setLinkOpts({ ...linkOpts, require_otp: e.target.checked })}
                  />
                  <span>Require Email/Mobile OTP Verification</span>
                </label>
                <div>
                  <label className="mb-1 block font-semibold text-[#164B34]">Notes</label>
                  <input
                    value={linkOpts.notes}
                    onChange={(e) => setLinkOpts({ ...linkOpts, notes: e.target.value })}
                    placeholder="Optional note..."
                    className="w-full rounded-lg border px-3 py-2"
                  />
                </div>
                <button
                  type="button"
                  disabled={generatingLink}
                  onClick={() => void handleGenerateLink()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#164B34] py-2.5 text-xs font-semibold text-white hover:bg-[#0C3323]"
                >
                  {generatingLink ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Generate Secure Link
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-xs">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                  <CheckCircle2 className="mb-1 inline h-4 w-4 text-emerald-600" /> Secure link ready to share!
                </div>
                <div className="break-all rounded-lg border bg-[#F6F7F2] p-3 font-mono text-[11px]">
                  {generatedLink.formUrl}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(generatedLink.formUrl);
                      notify("Copied link!");
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 font-semibold text-[#0C3323]"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Link
                  </button>
                  <a
                    href={generatedLink.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white"
                  >
                    Share WhatsApp
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
