"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Edit3,
  ShieldAlert,
  Archive,
  BriefcaseBusiness,
  Phone,
  Mail,
  MapPin,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";

interface CustomerDetailPayload {
  customer: {
    id: number;
    customer_code: string;
    customer_name: string;
    father_husband_name: string | null;
    gender?: string | null;
    date_of_birth?: string | null;
    pan_masked: string | null;
    aadhaar_last4: string | null;
    aadhaar_masked: string | null;
    complete_address: string | null;
    phone_number: string;
    email_id: string | null;
    photo_url?: string | null;
    is_archived: number;
    created_at: string;
  };
  deals: Array<{
    deal_customer_id: number;
    customer_type: string;
    deal_id: number;
    deal_code: string;
    project_name: string;
    unit_number: string;
    complete_property_details: string;
    property_type: string;
    property_size: string | null;
    property_size_unit: string;
    deal_type: string;
    deal_date: string | null;
    deal_status: string;
    sales_person_names?: string | null;
    deal_created_at?: string | null;
    photo_urls?: string | null;
  }>;
  coParticipants: Array<{
    deal_id: number;
    customer_type: string;
    customer_id: number;
    customer_code: string;
    customer_name: string;
    phone_number: string;
  }>;
  stats?: {
    noOfDeals: number;
    lastDealDate: string | null;
    daysSinceLastDeal: number | null;
  };
}

export default function CustomerDataBankViewPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { can, notify } = useCustomerDataBank();
  const [data, setData] = useState<CustomerDetailPayload | null>(null);
  const [revealed, setRevealed] = useState<{ pan: string | null; aadhaar: string | null } | null>(
    null
  );

  useEffect(() => {
    if (!params?.id) return;
    fetch(`/api/customer/data/bank/customers/${params.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .catch(() => {});
  }, [params?.id]);

  const handleRevealSensitive = async () => {
    if (!params?.id) return;
    const res = await fetch(`/api/customer/data/bank/customers/${params.id}/sensitive`, {
      method: "POST",
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Not authorized to reveal sensitive fields", "error");
      return;
    }
    setRevealed({ pan: d.pan, aadhaar: d.aadhaar });
    notify("Unmasked PAN & Aadhaar revealed (access audited)", "info");
  };

  const handleToggleArchive = async () => {
    if (!data) return;
    const nextArchived = !data.customer.is_archived;
    const res = await fetch(`/api/customer/data/bank/customers/${data.customer.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_archived: nextArchived }),
    });
    if (res.ok) {
      notify(nextArchived ? "Customer archived" : "Customer restored");
      router.push("/customer/data/bank/customers");
    }
  };

  if (!data) {
    return <div className="h-48 animate-pulse rounded-xl bg-white" />;
  }

  const { customer, deals, coParticipants } = data;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/customer/data/bank/customers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#164B34] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Customers Table
        </Link>
        <div className="flex flex-wrap gap-2">
          {can("customer_bank.sensitive.view") && !revealed && (
            <button
              type="button"
              onClick={handleRevealSensitive}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Reveal PAN &amp; Aadhaar (Audited)
            </button>
          )}
          {can("customer_bank.edit") && (
            <Link
              href={`/customer/data/bank/edit/${customer.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white"
            >
              <Edit3 className="h-3.5 w-3.5" /> Edit Customer
            </Link>
          )}
          {can("customer_bank.archive") && (
            <button
              type="button"
              onClick={handleToggleArchive}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700"
            >
              <Archive className="h-3.5 w-3.5" />
              {customer.is_archived ? "Restore" : "Archive"}
            </button>
          )}
        </div>
      </div>

      {/* Customer Profile Card */}
      <div className="rounded-2xl border border-[#164B34]/15 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-4">
            {customer.photo_url && (
              <a href={customer.photo_url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={customer.photo_url}
                  alt={customer.customer_name}
                  className="h-16 w-16 rounded-2xl border-2 border-[#C6A66C]/60 object-cover shadow-sm"
                />
              </a>
            )}
            <div>
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-[#C6A66C]">
                {customer.customer_code}
              </span>
              <h2 className="mt-1 font-editorial text-3xl font-semibold text-[#0C3323]">
                {customer.customer_name}
              </h2>
              {customer.father_husband_name && (
                <p className="text-xs text-gray-600">
                  Father / Husband Name: <strong>{customer.father_husband_name}</strong>
                </p>
              )}
            </div>
          </div>
          {customer.is_archived === 1 && (
            <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
              Archived Record
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl bg-[#F6F7F2] p-3.5">
            <span className="flex items-center gap-1 text-[10px] uppercase text-gray-500">
              <Phone className="h-3 w-3" /> Phone Number
            </span>
            <strong className="mt-1 block text-sm text-[#0C3323]">{customer.phone_number}</strong>
          </div>
          <div className="rounded-xl bg-[#F6F7F2] p-3.5">
            <span className="flex items-center gap-1 text-[10px] uppercase text-gray-500">
              <Mail className="h-3 w-3" /> Email ID
            </span>
            <strong className="mt-1 block text-sm text-[#0C3323]">
              {customer.email_id || "—"}
            </strong>
          </div>
          <div className="rounded-xl bg-[#F6F7F2] p-3.5">
            <span className="block text-[10px] uppercase text-gray-500">Gender &amp; DOB</span>
            <strong className="mt-1 block text-sm text-[#0C3323]">
              {customer.gender || "—"}
              {customer.date_of_birth ? ` · ${String(customer.date_of_birth).slice(0, 10)}` : ""}
            </strong>
          </div>
          <div className="rounded-xl bg-[#F6F7F2] p-3.5">
            <span className="block text-[10px] uppercase text-gray-500">
              PAN / Aadhaar ({revealed ? "Unmasked" : "Masked"})
            </span>
            <strong className="mt-1 block font-mono text-sm text-[#0C3323]">
              PAN: {revealed ? revealed.pan || "—" : customer.pan_masked || "—"}
            </strong>
            <strong className="block font-mono text-sm text-[#0C3323]">
              Aadhaar: {revealed ? revealed.aadhaar || "—" : customer.aadhaar_masked || "—"}
            </strong>
          </div>
          <div className="rounded-xl bg-[#F6F7F2] p-3.5 sm:col-span-2">
            <span className="flex items-center gap-1 text-[10px] uppercase text-gray-500">
              <MapPin className="h-3 w-3" /> Complete Address
            </span>
            <p className="mt-1 text-sm font-medium text-[#0C3323]">
              {customer.complete_address || "—"}
            </p>
          </div>
        </div>

        {/* NEW SECTION: No of Deals, Last Deal Date, Days Since Last Deal */}
        <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-[#C6A66C]/35 bg-[#0C3323] p-4 text-white sm:grid-cols-3">
          <div>
            <span className="block text-[10px] uppercase tracking-wider text-[#E0C796]">
              No. of Deals
            </span>
            <strong className="mt-0.5 block font-mono text-2xl text-white">
              {data.stats?.noOfDeals ?? deals.length}
            </strong>
          </div>
          <div>
            <span className="block text-[10px] uppercase tracking-wider text-[#E0C796]">
              Last Deal Date
            </span>
            <strong className="mt-0.5 block font-mono text-xl text-white">
              {data.stats?.lastDealDate ? String(data.stats.lastDealDate).slice(0, 10) : "—"}
            </strong>
          </div>
          <div>
            <span className="block text-[10px] uppercase tracking-wider text-[#E0C796]">
              Days Since Last Deal
            </span>
            <strong className="mt-0.5 block font-mono text-xl text-white">
              {data.stats?.daysSinceLastDeal !== null && data.stats?.daysSinceLastDeal !== undefined
                ? `${data.stats.daysSinceLastDeal} days`
                : "—"}
            </strong>
          </div>
        </div>
      </div>

      {/* Associated Deals */}
      <div className="space-y-4">
        <h3 className="flex items-center gap-2 font-editorial text-2xl font-semibold text-[#0C3323]">
          <BriefcaseBusiness className="h-5 w-5 text-[#C6A66C]" />
          Associated Deals ({deals.length})
        </h3>
        {deals.map((d) => {
          const peers = coParticipants.filter((cp) => cp.deal_id === d.deal_id);
          return (
            <div
              key={d.deal_customer_id}
              className="rounded-2xl border border-[#164B34]/15 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-sm font-bold text-[#0C3323]">{d.deal_code}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      d.customer_type === "Buyer"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {d.customer_type}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#F6F7F2] px-3 py-1 text-xs font-semibold text-[#164B34]">
                    {d.deal_type} · {d.deal_status}
                  </span>
                  <Link
                    href={`/customer/data/bank/deals?viewDealId=${d.deal_id}`}
                    className="rounded-lg bg-[#164B34] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0C3323]"
                  >
                    View Deal
                  </Link>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="block text-[10px] text-gray-500">Project</span>
                  <strong>{d.project_name}</strong>
                </div>
                <div>
                  <span className="block text-[10px] text-gray-500">Unit</span>
                  <strong>{d.unit_number}</strong>
                </div>
                <div>
                  <span className="block text-[10px] text-gray-500">Property Type &amp; Size</span>
                  <strong>
                    {d.property_type}{" "}
                    {d.property_size ? `(${d.property_size} ${d.property_size_unit})` : ""}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] text-gray-500">ATS Date</span>
                  <strong>{d.deal_date || "—"}</strong>
                </div>
              </div>
              {(() => {
                let photos: string[] = [];
                try {
                  photos = d.photo_urls ? JSON.parse(d.photo_urls) : [];
                } catch {
                  photos = [];
                }
                if (!Array.isArray(photos) || photos.length === 0) return null;
                return (
                  <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                    {photos.map((url, idx) => (
                      <a key={idx} href={url} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={`Deal ${d.deal_code} photo ${idx + 1}`}
                          className="h-14 w-14 rounded-lg border object-cover hover:opacity-90"
                        />
                      </a>
                    ))}
                  </div>
                );
              })()}
              <p className="mt-2 text-xs text-gray-600">{d.complete_property_details}</p>

              {peers.length > 1 && (
                <div className="mt-3 border-t pt-3">
                  <p className="mb-1.5 text-[11px] font-semibold text-gray-500">
                    All Parties in {d.deal_code}:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {peers.map((peer) => (
                      <Link
                        key={`${peer.customer_id}-${peer.customer_type}`}
                        href={`/customer/data/bank/view/${peer.customer_id}`}
                        className="rounded-lg border border-gray-200 bg-[#F6F7F2] px-2.5 py-1 text-[11px] hover:border-[#164B34]"
                      >
                        <span className="font-bold text-[#164B34]">{peer.customer_type}:</span>{" "}
                        {peer.customer_name} ({peer.customer_code})
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
