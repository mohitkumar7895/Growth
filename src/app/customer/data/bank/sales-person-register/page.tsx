"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Edit3, Eye, FileText, Search } from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";

interface SalesPersonRegisterRow {
  id: number;
  sales_person_code: string;
  photo_url: string | null;
  name: string;
  father_husband_name: string | null;
  phone_number: string;
  email_id: string | null;
  gender: string | null;
  date_of_birth: string | null;
  pan_masked: string | null;
  aadhaar_masked: string | null;
  complete_address: string | null;
  is_active: number;
  deals_count: number;
  last_deal_date: string | null;
}

function daysSince(date: string | null): number | null {
  if (!date) return null;
  const t = new Date(`${String(date).slice(0, 10)}T00:00:00`).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}

export default function SalesPersonRegisterPage() {
  const { can } = useCustomerDataBank();
  const [rows, setRows] = useState<SalesPersonRegisterRow[]>(
    () =>
      readAdminCacheJson<{ salesPersons?: SalesPersonRegisterRow[] }>(
        "/api/customer/data/bank/profiles/sales-persons?q="
      )?.salesPersons || []
  );
  const [loading, setLoading] = useState(rows.length === 0);
  const [searchQ, setSearchQ] = useState("");

  const load = async (q = searchQ) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/customer/data/bank/profiles/sales-persons?q=${encodeURIComponent(q)}`
      );
      if (res.ok) {
        const d = await res.json();
        setRows(d.salesPersons || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#164B34]/15 bg-white p-5 shadow-sm">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#C6A66C]">
            Display &amp; Modify · 15 Columns
          </span>
          <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
            Sales Person Register ({rows.length})
          </h2>
          <p className="text-xs text-gray-500">
            Click Eye (View) to open Sales Person 360 View with deals, NO OF DEALS, Last Deal Date &amp; Days Since Last Deal. Download PDF with photograph or the full register in Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border bg-[#F6F7F2] px-3 py-2">
            <Search className="h-3.5 w-3.5 text-gray-400" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void load()}
              placeholder="Search SP ID, Name, Phone..."
              className="w-52 bg-transparent text-xs outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white"
          >
            Search
          </button>
          {can("customer_bank.excel.export") && (
            <a
              href={`/api/customer/data/bank/registers/export?type=sales-persons&q=${encodeURIComponent(searchQ)}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6A66C]/60 bg-[#0C3323] px-4 py-2 text-xs font-semibold text-[#E0C796] hover:bg-[#164B34]"
            >
              <Download className="h-3.5 w-3.5" /> Download Excel
            </a>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#0C3323] text-[10px] uppercase tracking-wider text-[#E0C796]">
              <tr>
                {[
                  "1. SP ID",
                  "2. Photo (Y/N)",
                  "3. Name",
                  "4. Father / Husband Name",
                  "5. Phone No",
                  "6. Email ID",
                  "7. Gender",
                  "8. DOB",
                  "9. PAN No.",
                  "10. Aadhaar No.",
                  "11. Address",
                  "12. Status",
                  "13. No Of Deals",
                  "14. Last Deal Date",
                  "15. Days Since Last Deal",
                ].map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 py-3">
                    {h}
                  </th>
                ))}
                <th className="sticky right-0 bg-[#0C3323] px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={16} className="px-4 py-10 text-center text-gray-400">
                    Loading Sales Person Register...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={16} className="px-4 py-10 text-center text-gray-400">
                    No sales persons found yet.
                  </td>
                </tr>
              ) : (
                rows.map((s) => {
                  const days = daysSince(s.last_deal_date);
                  return (
                    <tr key={s.id} className="hover:bg-[#F6F7F2]/60">
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-bold text-[#0C3323]">
                        {s.sales_person_code}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {s.photo_url ? (
                          <div className="flex items-center gap-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={s.photo_url}
                              alt={s.name}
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
                      <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#164B34]">{s.name}</td>
                      <td className="whitespace-nowrap px-3 py-3">{s.father_husband_name || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">{s.phone_number}</td>
                      <td className="whitespace-nowrap px-3 py-3">{s.email_id || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3">{s.gender || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">
                        {s.date_of_birth ? String(s.date_of_birth).slice(0, 10) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">{s.pan_masked || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">{s.aadhaar_masked || "—"}</td>
                      <td className="max-w-xs truncate px-3 py-3" title={s.complete_address || ""}>
                        {s.complete_address || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            s.is_active ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-600"
                          }`}
                        >
                          {s.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-center">
                        <span className="inline-flex rounded-full bg-[#164B34]/10 px-2.5 py-0.5 font-mono font-bold text-[#0C3323]">
                          {s.deals_count ?? 0}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono">
                        {s.last_deal_date ? String(s.last_deal_date).slice(0, 10) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-center font-mono">
                        {days !== null ? `${days} d` : "—"}
                      </td>
                      <td className="sticky right-0 bg-white px-3 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Link
                            href={`/customer/data/bank/profiles/sales-persons/${s.id}`}
                            title="Open Sales Person 360 View"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#F6F7F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" /> View
                          </Link>
                          <a
                            href={`/api/customer/data/bank/profiles/sales-persons/${s.id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            title="Download Sales Person 360 PDF"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#F6F7F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white"
                          >
                            <FileText className="h-3.5 w-3.5" /> PDF
                          </a>
                          {can("customer_bank.edit") && (
                            <Link
                              href={`/customer/data/bank/profiles/sales-persons?editId=${s.id}`}
                              title="Edit Sales Person"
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
