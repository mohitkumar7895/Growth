"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Save, Loader2, Camera, Trash2, User } from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import {
  COUNTRY_CODES,
  INDIA_CITIES_SUGGESTIONS,
  INDIA_STATES_LIST,
  INDIA_STATE_DISTRICTS,
  joinPhoneParts,
  lookupIndianPincode,
  splitPhoneParts,
} from "@/lib/indiaLocations";

export default function CustomerDataBankEditPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { can, notify } = useCustomerDataBank();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [customerCode, setCustomerCode] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [localPhone, setLocalPhone] = useState("");
  const [form, setForm] = useState({
    customer_name: "",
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
    complete_address: "",
    photo_url: "",
  });
  const [dealLinks, setDealLinks] = useState<
    Array<{
      deal_customer_id: number;
      deal_code: string;
      project_name: string;
      unit_number: string;
      customer_type: "Buyer" | "Seller";
    }>
  >([]);

  useEffect(() => {
    if (!params?.id) return;
    fetch(`/api/customer/data/bank/customers/${params.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.customer) return;
        const c = d.customer;
        setCustomerCode(c.customer_code);
        const ph = splitPhoneParts(c.phone_number);
        setCountryCode(ph.countryCode);
        setLocalPhone(ph.localPhone);
        setForm({
          customer_name: (c.customer_name || "").toUpperCase(),
          father_husband_name: (c.father_husband_name || "").toUpperCase(),
          phone_number: c.phone_number || "",
          email_id: c.email_id || "",
          gender: c.gender || "Male",
          date_of_birth: c.date_of_birth ? String(c.date_of_birth).slice(0, 10) : "",
          pan_number: (c.pan_masked || "").toUpperCase(),
          aadhaar_number: c.aadhaar_masked || "",
          address_line1: (c.address_line1 || "").toUpperCase(),
          address_line2: (c.address_line2 || "").toUpperCase(),
          address_line3: (c.address_line3 || "").toUpperCase(),
          city: (c.city || "").toUpperCase(),
          district: (c.district || "").toUpperCase(),
          state: (c.state || "").toUpperCase(),
          pincode: (c.pincode || "").toUpperCase(),
          complete_address: (c.complete_address || "").toUpperCase(),
          photo_url: c.photo_url || "",
        });
        setDealLinks(
          (d.deals || []).map((dl: Record<string, unknown>) => ({
            deal_customer_id: Number(dl.deal_customer_id),
            deal_code: String(dl.deal_code),
            project_name: String(dl.project_name),
            unit_number: String(dl.unit_number),
            customer_type: dl.customer_type === "Seller" ? "Seller" : "Buyer",
          }))
        );
      })
      .finally(() => setLoading(false));
  }, [params?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (localPhone.length !== 10) {
      notify("Please enter a valid 10-digit mobile number", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/customer/data/bank/customers/${params.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          phone_number: joinPhoneParts(countryCode, localPhone),
          deal_customer_updates: dealLinks.map((dl) => ({
            deal_customer_id: dl.deal_customer_id,
            customer_type: dl.customer_type,
          })),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || "Failed to save customer updates", "error");
        return;
      }
      notify(`Updated ${customerCode}!`);
      router.push(`/customer/data/bank/view/${params.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = async (file: File) => {
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("scope", "customer");
      const res = await fetch("/api/customer/data/bank/upload", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || "Photo upload failed", "error");
        return;
      }
      setForm((prev) => ({ ...prev, photo_url: d.fileUrl }));
      notify("Customer photo uploaded! Click Save Customer Changes to apply.");
    } catch {
      notify("Network error uploading photo", "error");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const districtOptions = INDIA_STATE_DISTRICTS[form.state] || [];

  if (loading) {
    return <div className="h-48 animate-pulse rounded-xl bg-white" />;
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/customer/data/bank/view/${params?.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#164B34] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Customer View
        </Link>
      </div>

      <div className="rounded-2xl border border-[#164B34]/15 bg-white p-6 shadow-sm">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#C6A66C]">
          {customerCode}
        </p>
        <h2 className="mt-1 font-editorial text-3xl font-semibold text-[#0C3323]">
          Edit Customer Profile
        </h2>
        <p className="mt-1 text-xs text-gray-500">
          All text inputs are recorded in CAPITAL LETTERS automatically (except Email ID).
        </p>

        {/* Customer Photo Uploader */}
        <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-[#164B34]/15 bg-[#F6F7F2] p-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#C6A66C]/50 bg-white shadow-sm">
            {form.photo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={form.photo_url}
                alt={form.customer_name || "Customer Photo"}
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="h-8 w-8 text-[#164B34]/40" />
            )}
          </div>
          <div className="flex-1 space-y-2">
            <p className="text-xs font-bold text-[#0C3323]">Customer Profile / KYC Photo</p>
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
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove Photo
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              Customer Name *
            </label>
            <input
              required
              value={form.customer_name}
              onChange={(e) => setForm({ ...form, customer_name: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              Father / Husband Name *
            </label>
            <input
              required
              value={form.father_husband_name}
              onChange={(e) => setForm({ ...form, father_husband_name: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              Phone Number (Country Code + 10 Digits) *
            </label>
            <div className="flex gap-2">
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-28 rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs font-semibold"
              >
                {COUNTRY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                required
                inputMode="numeric"
                maxLength={10}
                value={localPhone}
                onChange={(e) => setLocalPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="10-digit mobile"
                className="flex-1 rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">Email ID</label>
            <input
              type="email"
              value={form.email_id}
              onChange={(e) => setForm({ ...form, email_id: e.target.value.toLowerCase() })}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm lowercase"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">Gender</label>
            <select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm"
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">Date of Birth</label>
            <input
              type="date"
              value={form.date_of_birth}
              onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">PAN Number *</label>
            <input
              required
              maxLength={10}
              value={form.pan_number}
              onChange={(e) => setForm({ ...form, pan_number: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              Aadhaar Number (12 Digits) *
            </label>
            <input
              required
              inputMode="numeric"
              maxLength={12}
              value={form.aadhaar_number}
              onChange={(e) => setForm({ ...form, aadhaar_number: e.target.value.replace(/\D/g, "").slice(0, 12) })}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#164B34]">
              Structured Complete Address
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                value={form.address_line1}
                onChange={(e) => setForm({ ...form, address_line1: e.target.value.toUpperCase() })}
                placeholder="Address Line 1"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase sm:col-span-2"
              />
              <input
                value={form.address_line2}
                onChange={(e) => setForm({ ...form, address_line2: e.target.value.toUpperCase() })}
                placeholder="Address Line 2"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase"
              />
              <input
                value={form.address_line3}
                onChange={(e) => setForm({ ...form, address_line3: e.target.value.toUpperCase() })}
                placeholder="Address Line 3"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase"
              />
              <select
                value={INDIA_STATES_LIST.includes(form.state) ? form.state : ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    state: e.target.value.toUpperCase(),
                    district: "",
                  })
                }
                className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm uppercase"
              >
                <option value="">SELECT STATE</option>
                {INDIA_STATES_LIST.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <div>
                {districtOptions.length > 0 ? (
                  <select
                    required
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value.toUpperCase() })}
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm uppercase"
                  >
                    <option value="">SELECT DISTRICT *</option>
                    {Array.from(new Set([...districtOptions, ...(form.district ? [form.district] : [])])).map(
                      (dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      )
                    )}
                  </select>
                ) : (
                  <input
                    required
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value.toUpperCase() })}
                    placeholder="District *"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase"
                  />
                )}
              </div>
              <div>
                <input
                  list="edit-city-options"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value.toUpperCase() })}
                  placeholder="City"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase"
                />
                <datalist id="edit-city-options">
                  {INDIA_CITIES_SUGGESTIONS.map((ct) => (
                    <option key={ct} value={ct} />
                  ))}
                </datalist>
              </div>
              <input
                value={form.pincode}
                maxLength={6}
                onChange={(e) => {
                  const pin = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setForm((prev) => ({ ...prev, pincode: pin }));
                  if (pin.length === 6) {
                    void lookupIndianPincode(pin).then((info) => {
                      if (!info) return;
                      setForm((prev) => ({
                        ...prev,
                        state: prev.state || info.state,
                        district: prev.district || info.district,
                        city: prev.city || info.city,
                      }));
                    });
                  }
                }}
                placeholder="Pincode (6 digits)"
                className="rounded-lg border border-gray-200 px-3 py-2 font-mono text-sm uppercase"
              />
            </div>
            <textarea
              rows={2}
              value={form.complete_address}
              onChange={(e) => setForm({ ...form, complete_address: e.target.value.toUpperCase() })}
              placeholder="Or full address string (auto-updated when structured lines are filled)"
              className="mt-2 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm uppercase"
            />
          </div>
        </div>

        {dealLinks.length > 0 && (
          <div className="mt-6 border-t pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#164B34]">
              Deal Participation Roles
            </h3>
            <div className="mt-2 space-y-2">
              {dealLinks.map((dl, idx) => (
                <div
                  key={dl.deal_customer_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-[#F6F7F2] px-3 py-2 text-xs"
                >
                  <span>
                    <strong className="font-mono text-[#0C3323]">{dl.deal_code}</strong> ·{" "}
                    {dl.project_name} (Unit {dl.unit_number})
                  </span>
                  <select
                    value={dl.customer_type}
                    onChange={(e) => {
                      const next = [...dealLinks];
                      next[idx] = {
                        ...dl,
                        customer_type: e.target.value as "Buyer" | "Seller",
                      };
                      setDealLinks(next);
                    }}
                    className="rounded border bg-white px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="Buyer">Buyer</option>
                    <option value="Seller">Seller</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-end border-t pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#164B34] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#0C3323] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 text-[#E0C796]" />}
            Save Customer Changes
          </button>
        </div>
      </div>
    </form>
  );
}
