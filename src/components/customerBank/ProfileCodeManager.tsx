"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Edit3,
  Eye,
  Loader2,
  Plus,
  Search,
  Trash2,
  User,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";
import {
  COUNTRY_CODES,
  INDIA_CITIES_SUGGESTIONS,
  INDIA_STATES_LIST,
  INDIA_STATE_DISTRICTS,
  joinPhoneParts,
  lookupIndianPincode,
  splitPhoneParts,
} from "@/lib/indiaLocations";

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
  country_code: "+91",
  phone_local: "",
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

  const loadRecords = async (): Promise<ProfileRecord[]> => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}?q=${encodeURIComponent(searchQ)}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        const list: ProfileRecord[] = (isClient ? d.clients : d.salesPersons) || [];
        setRecords(list);
        return list;
      }
      return [];
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const editIdParam =
      typeof window !== "undefined"
        ? Number(new URLSearchParams(window.location.search).get("editId") || 0)
        : 0;
    void loadRecords().then((list) => {
      if (editIdParam > 0) {
        const matched = list.find((r) => r.id === editIdParam);
        if (matched) startEdit(matched);
      }
    });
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const combinedPhone = joinPhoneParts(form.country_code, form.phone_local);
    if (form.phone_local.replace(/\D/g, "").length !== 10) {
      notify("Phone number must be exactly 10 digits.", "error");
      return;
    }
    if (!form.father_husband_name.trim()) {
      notify("Father / Husband Name is required.", "error");
      return;
    }
    if (!form.district.trim()) {
      notify("District is required.", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(apiBase, {
        method: form.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: form.id || undefined,
          name: form.name.trim().toUpperCase(),
          father_husband_name: form.father_husband_name.trim().toUpperCase(),
          phone_number: combinedPhone,
          email_id: form.email_id.trim().toLowerCase(),
          gender: form.gender,
          date_of_birth: form.date_of_birth,
          pan_number: form.pan_number.trim().toUpperCase(),
          aadhaar_number: form.aadhaar_number.replace(/\D/g, ""),
          address_line1: form.address_line1.trim().toUpperCase(),
          address_line2: form.address_line2 ? form.address_line2.trim().toUpperCase() : null,
          address_line3: form.address_line3 ? form.address_line3.trim().toUpperCase() : null,
          city: form.city.trim().toUpperCase(),
          district: form.district.trim().toUpperCase(),
          state: form.state.trim().toUpperCase(),
          pincode: form.pincode.replace(/\D/g, ""),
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
    const phoneParts = splitPhoneParts(r.phone_number);
    setForm({
      id: r.id,
      name: ((isClient ? r.customer_name : r.name) || "").toUpperCase(),
      father_husband_name: (r.father_husband_name || "").toUpperCase(),
      country_code: phoneParts.countryCode,
      phone_local: phoneParts.localPhone,
      email_id: (r.email_id || "").toLowerCase(),
      gender: r.gender || "Male",
      date_of_birth: r.date_of_birth ? String(r.date_of_birth).slice(0, 10) : "",
      pan_number: (r.pan_masked || "").toUpperCase(),
      aadhaar_number: (r.aadhaar_masked || "").replace(/\D/g, ""),
      address_line1: (r.address_line1 || r.complete_address || "").toUpperCase(),
      address_line2: (r.address_line2 || "").toUpperCase(),
      address_line3: (r.address_line3 || "").toUpperCase(),
      city: (r.city || "").toUpperCase(),
      district: (r.district || "").toUpperCase(),
      state: (r.state || "").toUpperCase(),
      pincode: (r.pincode || "").replace(/\D/g, ""),
      photo_url: r.photo_url || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const districtOptions = Array.from(
    new Set([
      ...(form.state && INDIA_STATE_DISTRICTS[form.state] ? INDIA_STATE_DISTRICTS[form.state] : []),
      ...(form.district ? [form.district] : []),
    ])
  );

  const stateOptions = Array.from(
    new Set([...INDIA_STATES_LIST, ...(form.state ? [form.state] : [])])
  );

  const handlePincodeChange = (raw: string) => {
    const pin = raw.replace(/\D/g, "").slice(0, 6);
    setForm((prev) => ({ ...prev, pincode: pin }));
    if (pin.length === 6) {
      void lookupIndianPincode(pin).then((geo) => {
        if (!geo) return;
        setForm((prev) => ({
          ...prev,
          state: geo.state || prev.state,
          district: geo.district || prev.district,
          city: prev.city || geo.city,
        }));
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#164B34]/15 bg-white p-5 shadow-sm">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#C6A66C]">
            Profile Creation · {codePrefix} Auto Sequence
          </span>
          <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
            {singularTitle} Master Creation
          </h2>
          <p className="text-xs text-gray-500">
            All data captured in CAPITAL LETTERS (except Email ID). Full KYC visible to authorized staff.
          </p>
        </div>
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
                onChange={(e) => setForm({ ...form, name: e.target.value.toUpperCase() })}
                placeholder="FULL NAME IN CAPITALS"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Father / Husband Name *
              </label>
              <input
                required
                value={form.father_husband_name}
                onChange={(e) =>
                  setForm({ ...form, father_husband_name: e.target.value.toUpperCase() })
                }
                placeholder="FATHER / HUSBAND NAME"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Phone Number * (Country + 10 Digits)
              </label>
              <div className="flex gap-1.5">
                <select
                  value={form.country_code}
                  onChange={(e) => setForm({ ...form, country_code: e.target.value })}
                  className="w-24 shrink-0 rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs font-semibold"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={form.phone_local}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      phone_local: e.target.value.replace(/\D/g, "").slice(0, 10),
                    })
                  }
                  placeholder="98XXXXXXXX"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">Email ID *</label>
              <input
                type="email"
                required
                value={form.email_id}
                onChange={(e) => setForm({ ...form, email_id: e.target.value.toLowerCase() })}
                placeholder="name@example.com"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs lowercase"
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
                PAN Number *
              </label>
              <input
                required
                maxLength={10}
                value={form.pan_number}
                onChange={(e) => setForm({ ...form, pan_number: e.target.value.toUpperCase() })}
                placeholder="ABCDE1234F"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-xs uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Aadhaar No. * (12 Digits)
              </label>
              <input
                required
                inputMode="numeric"
                maxLength={12}
                value={form.aadhaar_number}
                onChange={(e) =>
                  setForm({
                    ...form,
                    aadhaar_number: e.target.value.replace(/\D/g, "").slice(0, 12),
                  })
                }
                placeholder="12-digit Aadhaar Number"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          {/* Structured Complete Address */}
          <div className="mt-5 rounded-xl border border-[#164B34]/12 bg-[#F6F7F2]/60 p-4">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[#164B34]">
              Complete Address * (Uppercase)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="lg:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  Address Line 1 *
                </label>
                <input
                  required
                  value={form.address_line1}
                  onChange={(e) =>
                    setForm({ ...form, address_line1: e.target.value.toUpperCase() })
                  }
                  placeholder="HOUSE / FLAT / PLOT NO., STREET"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  Address Line 2
                </label>
                <input
                  value={form.address_line2}
                  onChange={(e) =>
                    setForm({ ...form, address_line2: e.target.value.toUpperCase() })
                  }
                  placeholder="SECTOR / LOCALITY"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  Address Line 3
                </label>
                <input
                  value={form.address_line3}
                  onChange={(e) =>
                    setForm({ ...form, address_line3: e.target.value.toUpperCase() })
                  }
                  placeholder="LANDMARK"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  State *
                </label>
                <select
                  required
                  value={form.state}
                  onChange={(e) => {
                    const nextState = e.target.value.toUpperCase();
                    const nextDistricts = INDIA_STATE_DISTRICTS[nextState] || [];
                    setForm({
                      ...form,
                      state: nextState,
                      district: nextDistricts.includes(form.district) ? form.district : "",
                    });
                  }}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs uppercase"
                >
                  <option value="">SELECT STATE *</option>
                  {stateOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  District *
                </label>
                {districtOptions.length > 0 ? (
                  <select
                    required
                    value={form.district}
                    onChange={(e) =>
                      setForm({ ...form, district: e.target.value.toUpperCase() })
                    }
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs uppercase"
                  >
                    <option value="">SELECT DISTRICT *</option>
                    {districtOptions.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    value={form.district}
                    onChange={(e) =>
                      setForm({ ...form, district: e.target.value.toUpperCase() })
                    }
                    placeholder="ENTER DISTRICT *"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs uppercase"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">City *</label>
                <input
                  required
                  list="cb-profile-city-suggestions"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value.toUpperCase() })}
                  placeholder="SELECT OR TYPE CITY *"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs uppercase"
                />
                <datalist id="cb-profile-city-suggestions">
                  {Array.from(
                    new Set([...(form.district ? [form.district] : []), ...INDIA_CITIES_SUGGESTIONS])
                  ).map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-700">
                  Pincode *
                </label>
                <input
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={form.pincode}
                  onChange={(e) => handlePincodeChange(e.target.value)}
                  placeholder="201301"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-mono text-xs"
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
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
                            }`}
                        >
                          {r.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Link
                            href={
                              isClient
                                ? `/customer/data/bank/view/${r.id}`
                                : `/customer/data/bank/profiles/sales-persons/${r.id}`
                            }
                            title={isClient ? "Customer 360 View" : "Sales Person 360 View"}
                            className="rounded-lg bg-[#F6F7F2] p-1.5 text-[#164B34] hover:bg-[#164B34] hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Link>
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
    </div>
  );
}
