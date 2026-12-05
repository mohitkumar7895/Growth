"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Building2,
  ArrowUpRight,
  Camera,
  User,
} from "lucide-react";
import {
  COUNTRY_CODES,
  INDIA_CITIES_SUGGESTIONS,
  INDIA_STATES_LIST,
  INDIA_STATE_DISTRICTS,
  joinPhoneParts,
  lookupIndianPincode,
} from "@/lib/indiaLocations";

interface ClientLinkPayload {
  valid: boolean;
  targetType?: "client" | "sales_person" | "deal_client";
  profileCode?: string | null;
  linkStatus: string;
  expiresAt: string;
  customerType: "Buyer" | "Seller";
  requireOtp: boolean;
  collectPan: boolean;
  collectAadhaar: boolean;
  deal: {
    dealCode: string;
    projectName: string;
    unitNumber: string;
    completePropertyDetails: string;
    propertyType: string;
    propertySize: string | null;
    propertySizeUnit: string;
    dealType: string;
    dealDate: string | null;
    dealStatus: string;
  } | null;
}

export default function PublicClientBankFormPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";

  const [loading, setLoading] = useState(true);
  const [linkData, setLinkData] = useState<ClientLinkPayload | null>(null);
  const [invalidState, setInvalidState] = useState<{
    message: string;
    status: string;
    referenceCode?: string | null;
  } | null>(null);

  const [countryCode, setCountryCode] = useState("+91");
  const [phoneLocal, setPhoneLocal] = useState("");
  const [form, setForm] = useState({
    customer_name: "",
    father_husband_name: "",
    phone_number: "",
    email_id: "",
    gender: "Male",
    date_of_birth: "",
    photo_url: "",
    address_line1: "",
    address_line2: "",
    address_line3: "",
    city: "",
    district: "",
    state: "",
    pincode: "",
    complete_address: "",
    pan_number: "",
    aadhaar_number: "",
    consent_given: false,
  });
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const handlePhotoUpload = async (file: File) => {
    setUploadingPhoto(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("scope", "customer");
      fd.append("formToken", token);
      const res = await fetch("/api/customer/data/bank/upload", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Unable to upload photo.");
      } else {
        setForm((prev) => ({ ...prev, photo_url: d.fileUrl }));
      }
    } catch {
      setError("Network error while uploading photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Optional OTP state (shown if requireOtp is enabled on this link)
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [demoOtp, setDemoOtp] = useState<string | null>(null);
  const [otpToken, setOtpToken] = useState("");
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/customer/data/bank/form/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) {
          setInvalidState({
            message: d.error || "This link is no longer active.",
            status: d.linkStatus || "Invalid",
            referenceCode: d.referenceCode || null,
          });
        } else {
          setLinkData(d);
        }
      })
      .catch(() => {
        setInvalidState({ message: "Unable to verify link right now.", status: "Error" });
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleSendOtp = async () => {
    if (!form.email_id.trim()) {
      setError("Please enter your Email ID before requesting Email OTP.");
      return;
    }
    setError(null);
    setOtpLoading(true);
    try {
      const res = await fetch(`/api/customer/data/bank/form/${encodeURIComponent(token)}/otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          email: form.email_id.trim().toLowerCase(),
        }),
      });
      const d = await res.json();
      if (!res.ok) setError(d.error || "Failed to send OTP");
      else {
        setOtpSent(true);
        setDemoOtp(d.demoOtp || null);
      }
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError(null);
    setOtpLoading(true);
    try {
      const res = await fetch(`/api/customer/data/bank/form/${encodeURIComponent(token)}/otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          email: form.email_id.trim().toLowerCase(),
          otp,
        }),
      });
      const d = await res.json();
      if (!res.ok) setError(d.error || "Incorrect OTP");
      else {
        setOtpVerified(true);
        setOtpToken(d.verificationToken);
        setDemoOtp(null);
      }
    } finally {
      setOtpLoading(false);
    }
  };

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

  const districtOptions = Array.from(
    new Set([
      ...(form.state && INDIA_STATE_DISTRICTS[form.state] ? INDIA_STATE_DISTRICTS[form.state] : []),
      ...(form.district ? [form.district] : []),
    ])
  );

  const stateOptions = Array.from(
    new Set([...INDIA_STATES_LIST, ...(form.state ? [form.state] : [])])
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (phoneLocal.replace(/\D/g, "").length !== 10) {
      setError("Please enter a valid 10-digit phone number.");
      return;
    }
    if (!form.father_husband_name.trim()) {
      setError("Father / Husband Name is required.");
      return;
    }
    if (!form.district.trim()) {
      setError("District is required.");
      return;
    }
    if (form.pan_number.trim().length !== 10) {
      setError("PAN Number must be 10 characters (e.g. ABCDE1234F).");
      return;
    }
    if (form.aadhaar_number.replace(/\D/g, "").length !== 12) {
      setError("Aadhaar Number must be exact 12 digits.");
      return;
    }
    if (linkData?.requireOtp && !otpVerified) {
      setError("Please complete Email OTP verification before submitting.");
      return;
    }
    if (!form.consent_given) {
      setError("Please review the privacy notice and check consent to continue.");
      return;
    }
    setSubmitting(true);
    try {
      const combinedPhone = joinPhoneParts(countryCode, phoneLocal);
      const res = await fetch(`/api/customer/data/bank/form/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          customer_name: form.customer_name.trim().toUpperCase(),
          father_husband_name: form.father_husband_name.trim().toUpperCase(),
          phone_number: combinedPhone,
          email_id: form.email_id.trim().toLowerCase(),
          pan_number: form.pan_number.trim().toUpperCase(),
          aadhaar_number: form.aadhaar_number.replace(/\D/g, ""),
          address_line1: form.address_line1.trim().toUpperCase(),
          address_line2: form.address_line2.trim().toUpperCase(),
          address_line3: form.address_line3.trim().toUpperCase(),
          city: form.city.trim().toUpperCase(),
          district: form.district.trim().toUpperCase(),
          state: form.state.trim().toUpperCase(),
          pincode: form.pincode.replace(/\D/g, ""),
          otp_verification_token: otpToken || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Unable to submit your information.");
      } else {
        setSubmittedRef(d.referenceCode);
      }
    } catch {
      setError("Network error while submitting form. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen px-4 py-8 sm:py-12"
      style={{ background: "linear-gradient(135deg, #eef4ed 0%, #f8f8f4 100%)" }}
    >
      <div className="mx-auto w-full max-w-[760px] overflow-hidden rounded-[24px] border border-[#dfe7df] bg-white shadow-[0_24px_70px_rgba(23,60,41,0.14)]">
        {/* Brand Header */}
        <header className="flex items-center justify-between gap-4 bg-[#123528] px-6 py-6 text-white sm:px-8">
          <div className="flex items-center gap-3.5">
            <div className="rounded-xl bg-white/98 px-2.5 py-1.5 shadow-md ring-1 ring-[#C6A66C]/45">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/growth-realtech-logo.png"
                alt="Growth Realtech"
                className="h-11 w-auto object-contain sm:h-12"
              />
            </div>
            <div>
              <b className="block text-[15px] tracking-[0.13em] text-white sm:text-[17px]">
                GROWTH REALTECH
              </b>
              <small className="mt-0.5 block text-[10px] tracking-[0.12em] text-[#c6d7ca]">
                TRUST · TRANSPARENCY · SAFE INVESTMENT
              </small>
            </div>
          </div>
          <div className="hidden text-right text-[11px] uppercase leading-snug tracking-[0.12em] text-[#d7e7c2] sm:block">
            Verified Client
            <br />
            Data Form
          </div>
        </header>

        <div className="p-6 sm:p-8">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#164B34]" />
              <p className="mt-3 text-sm text-gray-600">Validating your secure form link...</p>
            </div>
          ) : submittedRef ? (
            <div className="py-8 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <h1 className="mt-5 font-editorial text-3xl font-semibold text-[#0C3323]">
                Details Submitted Securely
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-gray-600">
                Thank you for completing your customer profile with Growth Realtech. Your information is encrypted and queued for verification.
              </p>
              <div className="mx-auto mt-6 max-w-sm rounded-xl border border-[#C6A66C]/45 bg-[#F6F7F2] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">
                  Confirmation Reference Number
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-[#0C3323]">{submittedRef}</p>
              </div>
            </div>
          ) : invalidState ? (
            <div className="py-10 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-800">
                <AlertTriangle className="h-7 w-7" />
              </div>
              <h1 className="mt-4 font-editorial text-3xl font-semibold text-[#0C3323]">
                Link Status: {invalidState.status}
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-gray-600">{invalidState.message}</p>
              {invalidState.referenceCode && (
                <p className="mt-4 text-xs font-semibold text-[#164B34]">
                  Submission Reference: <span className="font-mono">{invalidState.referenceCode}</span>
                </p>
              )}
            </div>
          ) : linkData ? (
            <>
              {/* Shared Read-Only Summary Card */}
              <div className="rounded-2xl border border-[#164B34]/15 bg-[#F6F7F2] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#164B34]/10 pb-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#164B34]">
                    <Building2 className="h-4 w-4 text-[#C6A66C]" />
                    <span>
                      {linkData.deal
                        ? "Property & Deal Summary (Read-Only)"
                        : linkData.targetType === "sales_person"
                        ? "Sales Person KYC Registration Form"
                        : "Client Code KYC Registration Form"}
                    </span>
                  </div>
                  <span className="rounded-full bg-[#0C3323] px-3 py-1 text-[11px] font-semibold text-[#E0C796]">
                    {linkData.deal
                      ? `${linkData.customerType} Form · ${linkData.deal.dealCode}`
                      : linkData.profileCode
                      ? `${linkData.targetType === "sales_person" ? "Sales Person" : "Client Code"} · ${linkData.profileCode}`
                      : linkData.targetType === "sales_person"
                      ? "New Sales Person Profile"
                      : "New Client Profile"}
                  </span>
                </div>
                {linkData.deal ? (
                  <>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                      <div>
                        <span className="block text-[10px] uppercase text-gray-500">Project Name</span>
                        <strong className="text-[#0C3323]">{linkData.deal.projectName}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-gray-500">Unit Number</span>
                        <strong className="text-[#0C3323]">{linkData.deal.unitNumber}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-gray-500">Property Type</span>
                        <strong className="text-[#0C3323]">{linkData.deal.propertyType}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-gray-500">Size</span>
                        <strong className="text-[#0C3323]">
                          {linkData.deal.propertySize
                            ? `${linkData.deal.propertySize} ${linkData.deal.propertySizeUnit}`
                            : "As per record"}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-gray-500">Deal Type</span>
                        <strong className="text-[#0C3323]">{linkData.deal.dealType}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-gray-500">Deal Status</span>
                        <strong className="text-[#0C3323]">{linkData.deal.dealStatus}</strong>
                      </div>
                    </div>
                    <p className="mt-3 border-t border-[#164B34]/10 pt-2.5 text-xs text-gray-700">
                      {linkData.deal.completePropertyDetails}
                    </p>
                  </>
                ) : (
                  <p className="mt-2.5 text-xs text-gray-600">
                    Please complete all mandatory KYC details in CAPITAL LETTERS (except Email ID).
                  </p>
                )}
              </div>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {/* Optional Photo */}
                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#164B34]/15 bg-[#F6F7F2] p-3.5">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white">
                    {form.photo_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={form.photo_url} alt="Uploaded" className="h-full w-full object-cover" />
                    ) : (
                      <User className="h-7 w-7 text-gray-300" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-[#0C3323]">Photo (Optional)</p>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#164B34] px-3 py-1.5 text-xs font-semibold text-white">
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
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-[11px] font-bold text-[#536258]">
                      Full Name *
                    </label>
                    <input
                      required
                      value={form.customer_name}
                      onChange={(e) =>
                        setForm({ ...form, customer_name: e.target.value.toUpperCase() })
                      }
                      placeholder="ENTER FULL LEGAL NAME IN CAPITALS"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-3.5 py-2.5 text-sm uppercase outline-none focus:border-[#164B34]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-bold text-[#536258]">
                      Father / Husband Name *
                    </label>
                    <input
                      required
                      value={form.father_husband_name}
                      onChange={(e) =>
                        setForm({ ...form, father_husband_name: e.target.value.toUpperCase() })
                      }
                      placeholder="FATHER OR HUSBAND NAME"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-3.5 py-2.5 text-sm uppercase outline-none focus:border-[#164B34]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-bold text-[#536258]">
                      Phone Number * (Country Code + 10 Digits)
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="w-28 shrink-0 rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-2.5 py-2.5 text-xs font-bold outline-none focus:border-[#164B34]"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={phoneLocal}
                        onChange={(e) =>
                          setPhoneLocal(e.target.value.replace(/\D/g, "").slice(0, 10))
                        }
                        placeholder="98XXXXXXXX (10 digits)"
                        className="w-full rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#164B34]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-bold text-[#536258]">
                      Email ID *
                    </label>
                    <input
                      type="email"
                      required
                      value={form.email_id}
                      onChange={(e) =>
                        setForm({ ...form, email_id: e.target.value.toLowerCase() })
                      }
                      placeholder="name@example.com"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-3.5 py-2.5 text-sm lowercase outline-none focus:border-[#164B34]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-bold text-[#536258]">
                      Gender *
                    </label>
                    <select
                      required
                      value={form.gender}
                      onChange={(e) => setForm({ ...form, gender: e.target.value })}
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-3.5 py-2.5 text-sm outline-none focus:border-[#164B34]"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-bold text-[#536258]">
                      Date of Birth *
                    </label>
                    <input
                      type="date"
                      required
                      value={form.date_of_birth}
                      onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-3.5 py-2.5 text-sm outline-none focus:border-[#164B34]"
                    />
                  </div>
                </div>

                {linkData.requireOtp && (
                  <div className="rounded-xl border border-[#164B34]/15 bg-[#f8fbf7] p-4">
                    <p className="text-xs font-bold text-[#0C3323]">
                      Email OTP Verification Required
                    </p>
                    <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                        maxLength={6}
                        placeholder="6-digit OTP"
                        disabled={!otpSent || otpVerified}
                        className="flex-1 rounded-lg border bg-white px-3 py-2 text-sm font-bold tracking-widest"
                      />
                      <button
                        type="button"
                        disabled={otpLoading || otpVerified}
                        onClick={handleSendOtp}
                        className="rounded-lg border border-[#164B34]/20 bg-[#edf3ed] px-4 py-2 text-xs font-bold text-[#123528]"
                      >
                        {otpSent ? "Resend OTP" : "Send OTP"}
                      </button>
                      <button
                        type="button"
                        disabled={!otpSent || otpLoading || otpVerified}
                        onClick={handleVerifyOtp}
                        className="rounded-lg bg-[#123528] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {otpVerified ? "Verified ✓" : "Verify OTP"}
                      </button>
                    </div>
                    {demoOtp && !otpVerified && (
                      <p className="mt-2 text-[11px] text-[#164B34]">
                        Verification code: <strong>{demoOtp}</strong>{" "}
                        <button
                          type="button"
                          onClick={() => setOtp(demoOtp)}
                          className="ml-2 font-bold underline"
                        >
                          Auto-Fill
                        </button>
                      </p>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-[#dce5dc] bg-[#fcfdfb] p-4">
                  <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#164B34]">
                    Complete Address *
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      required
                      value={form.address_line1}
                      onChange={(e) =>
                        setForm({ ...form, address_line1: e.target.value.toUpperCase() })
                      }
                      placeholder="ADDRESS LINE 1 * (FLAT / HOUSE / STREET)"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-white px-3 py-2 text-sm uppercase sm:col-span-2"
                    />
                    <input
                      value={form.address_line2}
                      onChange={(e) =>
                        setForm({ ...form, address_line2: e.target.value.toUpperCase() })
                      }
                      placeholder="ADDRESS LINE 2 (SECTOR / AREA)"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-white px-3 py-2 text-sm uppercase"
                    />
                    <input
                      value={form.address_line3}
                      onChange={(e) =>
                        setForm({ ...form, address_line3: e.target.value.toUpperCase() })
                      }
                      placeholder="ADDRESS LINE 3 (LANDMARK)"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-white px-3 py-2 text-sm uppercase"
                    />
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
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-white px-3 py-2 text-sm uppercase"
                    >
                      <option value="">SELECT STATE *</option>
                      {stateOptions.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    {districtOptions.length > 0 ? (
                      <select
                        required
                        value={form.district}
                        onChange={(e) =>
                          setForm({ ...form, district: e.target.value.toUpperCase() })
                        }
                        className="w-full rounded-[11px] border border-[#dce5dc] bg-white px-3 py-2 text-sm uppercase"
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
                        placeholder="DISTRICT *"
                        className="w-full rounded-[11px] border border-[#dce5dc] bg-white px-3 py-2 text-sm uppercase"
                      />
                    )}
                    <input
                      required
                      list="cb-form-city-suggestions"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value.toUpperCase() })}
                      placeholder="CITY * (SELECT OR TYPE)"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-white px-3 py-2 text-sm uppercase"
                    />
                    <datalist id="cb-form-city-suggestions">
                      {Array.from(
                        new Set([...(form.district ? [form.district] : []), ...INDIA_CITIES_SUGGESTIONS])
                      ).map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                    <input
                      required
                      inputMode="numeric"
                      maxLength={6}
                      value={form.pincode}
                      onChange={(e) => handlePincodeChange(e.target.value)}
                      placeholder="PINCODE * (6 DIGITS)"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-white px-3 py-2 font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-[11px] font-bold text-[#536258]">
                      PAN Number *
                    </label>
                    <input
                      required
                      value={form.pan_number}
                      onChange={(e) =>
                        setForm({ ...form, pan_number: e.target.value.toUpperCase() })
                      }
                      maxLength={10}
                      placeholder="ABCDE1234F"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-3.5 py-3 font-mono text-sm uppercase outline-none focus:border-[#164B34]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-bold text-[#536258]">
                      Aadhaar Number * (12 Digits)
                    </label>
                    <input
                      required
                      inputMode="numeric"
                      value={form.aadhaar_number}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          aadhaar_number: e.target.value.replace(/\D/g, "").slice(0, 12),
                        })
                      }
                      maxLength={12}
                      placeholder="12-digit Aadhaar Number"
                      className="w-full rounded-[11px] border border-[#dce5dc] bg-[#fcfdfb] px-3.5 py-3 font-mono text-sm outline-none focus:border-[#164B34]"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-[#164B34]/15 bg-[#F6F7F2] p-3.5 text-xs text-gray-700">
                  <input
                    type="checkbox"
                    required
                    checked={form.consent_given}
                    onChange={(e) => setForm({ ...form, consent_given: e.target.checked })}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#123528]"
                  />
                  <span>
                    I confirm these details are accurate for my property documentation with Growth Realtech and consent to encrypted processing in accordance with applicable Indian privacy &amp; UIDAI standards and the{" "}
                    <Link href="/privacy-policy" target="_blank" className="font-semibold text-[#164B34] underline">
                      Privacy Notice
                    </Link>
                    .
                  </span>
                </label>

                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                    {error}
                  </div>
                )}

                <div className="flex flex-col-reverse items-center justify-between gap-3 pt-2 sm:flex-row">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-gray-500">
                    <Lock className="h-3.5 w-3.5 text-[#164B34]" />
                    End-to-end encrypted &amp; verified KYC storage
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-[11px] bg-[#c7a56a] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#17271f] shadow-md transition hover:bg-[#d8b87d] disabled:opacity-60 sm:w-auto"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Submitting...
                      </>
                    ) : (
                      <>
                        <span>Submit Customer Form</span>
                        <ArrowUpRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            </>
          ) : null}
        </div>

        <footer className="flex flex-col justify-between gap-1 border-t border-[#dfe7df] bg-[#f7f9f6] px-6 py-4 text-[11px] text-[#69776e] sm:flex-row sm:px-8">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#164B34]" /> Growth Realtech · Noida, India
          </span>
          <span>+91 82875 69844 · care@growthrealtech.in</span>
        </footer>
      </div>
    </div>
  );
}
