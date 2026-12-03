"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Edit3, Eye, Search, ShieldAlert } from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";

interface ClientRegisterRow {
  id: number;
  customer_code: string;
  photo_url: string | null;
  customer_name: string;
  father_husband_name: string | null;
  phone_number: string;
  email_id: string | null;
  gender: string | null;
  date_of_birth: string | null;
  pan_masked: string | null;
  aadhaar_masked: string | null;
  complete_address: string | null;
  deals_count: number;
  last_deal_date: string | null;
  days_since_last_deal: number | null;
}

export default function ClientRegisterPage() {
  const { can, notify } = useCustomerDataBank();
  const [clients, setClients] = useState<ClientRegisterRow[]>(
    () =>
      readAdminCacheJson<{ clients?: ClientRegisterRow[] }>(
        "/api/customer/data/bank/profiles/clients?q="
      )?.clients || []
  );
  const [loading, setLoading] = useState(clients.length === 0);
  const [searchQ, setSearchQ] = useState("");
  const [revealed, setRevealed] = useState<
    Record<number, { pan: string | null; aadhaar: string | null }>
  >({});

  const loadClients = async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/customer/data/bank/profiles/clients?q=${encodeURIComponent(searchQ)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const d = await res.json();
        setClients(d.clients || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadClients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleReveal = async (id: number) => {
    const res = await fetch("/api/customer/data/bank/profiles/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revealSensitive", id }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Permission required", "error");
      return;
    }
    setRevealed((prev) => ({ ...prev, [id]: { pan: d.pan, aadhaar: d.aadhaar } }));
    notify("Sensitive PAN & Aadhaar revealed (access audited)", "info");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#164B34]/15 bg-white p-5 shadow-sm">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#C6A66C]">
            Display &amp; Modify · 14 Columns
          </span>
          <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
            Client Register ({clients.length})
          </h2>
          <p className="text-xs text-gray-500">
            Click Eye (View) to open Customer 360 View with deal links, NO OF DEALS, Last Deal Date &amp; Days Since Last Deal.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border bg-[#F6F7F2] px-3 py-2">
            <Search className="h-3.5 w-3.5 text-gray-400" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void loadClients()}
              placeholder="Search Client ID, Name, Phone..."
              className="w-52 bg-transparent text-xs outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadClients()}
            className="rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white"
          >
            Search
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#0C3323] text-[10px] uppercase tracking-wider text-[#E0C796]">
              <tr>
                <th className="whitespace-nowrap px-3 py-3">1. Client ID</th>
                <th className="whitespace-nowrap px-3 py-3">2. Photo (Y/N)</th>
                <th className="whitespace-nowrap px-3 py-3">3. Client Name</th>
                <th className="whitespace-nowrap px-3 py-3">4. Father / Husband Name</th>
                <th className="whitespace-nowrap px-3 py-3">5. Phone No</th>
                <th className="whitespace-nowrap px-3 py-3">6. Email ID</th>
                <th className="whitespace-nowrap px-3 py-3">7. Gender</th>
                <th className="whitespace-nowrap px-3 py-3">8. DOB</th>
                <th className="whitespace-nowrap px-3 py-3">9. PAN No.</th>
                <th className="whitespace-nowrap px-3 py-3">10. Aadhaar No.</th>
                <th className="whitespace-nowrap px-3 py-3">11. Address</th>
                <th className="whitespace-nowrap px-3 py-3 text-center">12. No Of Deals</th>
                <th className="whitespace-nowrap px-3 py-3">13. Last Deal Date</th>
                <th className="whitespace-nowrap px-3 py-3 text-center">14. Days Since Last Deal</th>
                <th className="sticky right-0 bg-[#0C3323] px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && clients.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-4 py-10 text-center text-gray-400">
                    Loading Client Register...
                  </td>
                </tr>
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-4 py-10 text-center text-gray-400">
                    No clients found yet.
                  </td>
                </tr>
              ) : (
                clients.map((c) => {
                  const unmasked = revealed[c.id];
                  return (
                    <tr key={c.id} className="hover:bg-[#F6F7F2]/60">
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-bold text-[#0C3323]">
                        {c.customer_code}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {c.photo_url ? (
                          <div className="flex items-center gap-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={c.photo_url}
                              alt={c.customer_name}
                              className="h-7 w-7 rounded-full border object-cover"
                            />
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              Y
                            </span>
                          </div>
                        ) : (
                          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">
                            N
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#164B34]">
                        {c.customer_name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">{c.father_husband_name || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">{c.phone_number}</td>
                      <td className="whitespace-nowrap px-3 py-3">{c.email_id || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3">{c.gender || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">
                        {c.date_of_birth ? String(c.date_of_birth).slice(0, 10) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">
                        <div className="flex items-center gap-1">
                          <span>{unmasked ? unmasked.pan || "—" : c.pan_masked || "—"}</span>
                          {can("customer_bank.sensitive.view") && !unmasked && c.pan_masked && (
                            <button
                              type="button"
                              onClick={() => void handleReveal(c.id)}
                              title="Reveal PAN & Aadhaar (Audited)"
                              className="text-amber-600 hover:text-amber-800"
                            >
                              <ShieldAlert className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">
                        {unmasked ? unmasked.aadhaar || "—" : c.aadhaar_masked || "—"}
                      </td>
                      <td className="max-w-xs truncate px-3 py-3" title={c.complete_address || ""}>
                        {c.complete_address || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-center">
                        <span className="inline-flex rounded-full bg-[#164B34]/10 px-2.5 py-0.5 font-mono font-bold text-[#0C3323]">
                          {c.deals_count ?? 0}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">
                        {c.last_deal_date ? String(c.last_deal_date).slice(0, 10) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-center font-mono">
                        {c.days_since_last_deal !== null && c.days_since_last_deal !== undefined
                          ? `${c.days_since_last_deal} d`
                          : "—"}
                      </td>
                      {/* Only View & Edit allowed in Client Register (Delete removed as requested) */}
                      <td className="sticky right-0 bg-white px-3 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Link
                            href={`/customer/data/bank/view/${c.id}`}
                            title="Open Customer 360 View"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#F6F7F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" /> View
                          </Link>
                          {can("customer_bank.edit") && (
                            <Link
                              href={`/customer/data/bank/edit/${c.id}`}
                              title="Edit Customer Details"
                              className="inline-flex items-center gap-1 rounded-lg bg-[#F6F7F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#0C3323] hover:bg-[#C6A66C]/30"
                            >
                              <Edit3 className="h-3.5 w-3.5" /> Edit
                            </Link>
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
