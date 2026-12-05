"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Share2,
  X,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";
import type { CustomerBankFormLinkRow, CustomerBankSubmissionRow } from "@/types/customerBank";

const PAGE_SIZE = 10;

interface SimpleClientOption {
  id: number;
  customer_code: string;
  customer_name: string;
  phone_number: string;
}

interface SimpleSalesOption {
  id: number;
  sales_person_code: string;
  name: string;
  phone_number: string;
}

export default function GeneratedClientFormLinksPage() {
  const { can, notify } = useCustomerDataBank();
  const [links, setLinks] = useState<CustomerBankFormLinkRow[]>(
    () =>
      readAdminCacheJson<{ links?: CustomerBankFormLinkRow[] }>(
        "/api/customer/data/bank/links"
      )?.links || []
  );
  const [submissions, setSubmissions] = useState<CustomerBankSubmissionRow[]>(
    () =>
      readAdminCacheJson<{ submissions?: CustomerBankSubmissionRow[] }>(
        "/api/customer/data/bank/submissions"
      )?.submissions || []
  );
  const [clients, setClients] = useState<SimpleClientOption[]>([]);
  const [salesPersons, setSalesPersons] = useState<SimpleSalesOption[]>([]);
  const [loading, setLoading] = useState(links.length === 0);

  const [createOpen, setCreateOpen] = useState(false);
  const [targetType, setTargetType] = useState<"client" | "sales_person">("client");
  const [selectedProfileId, setSelectedProfileId] = useState<string>("");
  const [expiryHours, setExpiryHours] = useState(72);
  const [requireOtp, setRequireOtp] = useState(false);
  const [collectPan, setCollectPan] = useState(true);
  const [collectAadhaar, setCollectAadhaar] = useState(true);
  const [notes, setNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [generatedShare, setGeneratedShare] = useState<{
    formUrl: string;
    whatsappUrl: string;
  } | null>(null);

  const [reviewing, setReviewing] = useState<CustomerBankSubmissionRow | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewingAction, setReviewingAction] = useState(false);
  const [dispatchInfo, setDispatchInfo] = useState<{
    action: "Approved" | "Rejected";
    message: string;
    phone: string;
    emailSent?: boolean;
    email?: string | null;
  } | null>(null);

  // Links Table Search, Filter & Pagination (max 10 visible + tabs)
  const [linkSearch, setLinkSearch] = useState("");
  const [linkStatusFilter, setLinkStatusFilter] = useState("All");
  const [linkTypeFilter, setLinkTypeFilter] = useState("All");
  const [linkPage, setLinkPage] = useState(1);

  // Submissions Table Search, Filter & Pagination (max 10 visible + tabs)
  const [subSearch, setSubSearch] = useState("");
  const [subStatusFilter, setSubStatusFilter] = useState("All");
  const [subTypeFilter, setSubTypeFilter] = useState("All");
  const [subPage, setSubPage] = useState(1);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [lRes, sRes, cRes, spRes] = await Promise.all([
        fetch("/api/customer/data/bank/links", { cache: "no-store" }),
        can("customer_bank.submissions.review")
          ? fetch("/api/customer/data/bank/submissions", { cache: "no-store" })
          : Promise.resolve(null),
        fetch("/api/customer/data/bank/profiles/clients", { cache: "no-store" }),
        fetch("/api/customer/data/bank/profiles/sales-persons", { cache: "no-store" }),
      ]);
      if (lRes.ok) {
        const ld = await lRes.json();
        setLinks(ld.links || []);
      }
      if (sRes && sRes.ok) {
        const sd = await sRes.json();
        setSubmissions(sd.submissions || []);
      }
      if (cRes.ok) {
        const cd = await cRes.json();
        setClients(cd.clients || []);
      }
      if (spRes.ok) {
        const spd = await spRes.json();
        setSalesPersons(spd.salesPersons || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/customer/data/bank/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_type: targetType,
          customer_id: targetType === "client" && selectedProfileId ? Number(selectedProfileId) : null,
          sales_person_id:
            targetType === "sales_person" && selectedProfileId ? Number(selectedProfileId) : null,
          expiry_hours: expiryHours,
          require_otp: requireOtp,
          collect_pan: collectPan,
          collect_aadhaar: collectAadhaar,
          notes: notes || null,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || "Failed to generate link", "error");
        return;
      }
      setGeneratedShare({ formUrl: d.formUrl, whatsappUrl: d.whatsappUrl });
      notify("Client form link generated!");
      await loadAll();
    } finally {
      setCreating(false);
    }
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
      setCreateOpen(true);
      setGeneratedShare({ formUrl: d.formUrl, whatsappUrl: d.whatsappUrl });
      notify("Regenerated fresh link!");
    } else {
      notify("Link revoked immediately.");
    }
    await loadAll();
  };

  const filteredLinks = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return links.filter((l) => {
      if (linkStatusFilter !== "All" && l.status !== linkStatusFilter) return false;
      if (linkTypeFilter !== "All" && l.target_type !== linkTypeFilter) return false;
      if (!q) return true;
      return [
        l.token_prefix,
        l.reference_code,
        l.customer_code,
        l.sales_person_code,
        l.deal_code,
        l.customer_name,
        l.sales_person_name,
        l.notes,
        l.status,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [links, linkSearch, linkStatusFilter, linkTypeFilter]);

  const linkTotalPages = Math.max(1, Math.ceil(filteredLinks.length / PAGE_SIZE));
  const safeLinkPage = Math.min(linkPage, linkTotalPages);
  const pagedLinks = useMemo(() => {
    const start = (safeLinkPage - 1) * PAGE_SIZE;
    return filteredLinks.slice(start, start + PAGE_SIZE);
  }, [filteredLinks, safeLinkPage]);

  const filteredSubmissions = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return submissions.filter((s) => {
      if (subStatusFilter !== "All" && s.review_status !== subStatusFilter) return false;
      if (subTypeFilter !== "All" && s.target_type !== subTypeFilter) return false;
      if (!q) return true;
      return [
        s.reference_code,
        s.customer_code,
        s.sales_person_code,
        s.deal_code,
        s.customer_name,
        s.phone_number,
        s.email_id,
        s.review_status,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [submissions, subSearch, subStatusFilter, subTypeFilter]);

  const subTotalPages = Math.max(1, Math.ceil(filteredSubmissions.length / PAGE_SIZE));
  const safeSubPage = Math.min(subPage, subTotalPages);
  const pagedSubmissions = useMemo(() => {
    const start = (safeSubPage - 1) * PAGE_SIZE;
    return filteredSubmissions.slice(start, start + PAGE_SIZE);
  }, [filteredSubmissions, safeSubPage]);

  const buildFallbackMessage = (
    sub: CustomerBankSubmissionRow,
    status: "Approved" | "Rejected",
    notesText: string
  ) => {
    if (status === "Approved") {
      return `Dear ${sub.customer_name}, your KYC submission (Ref: ${sub.reference_code}) with Growth Realtech has been APPROVED and added to our verified master records. Thank you!`;
    }
    const reason = notesText.trim()
      ? ` Reason: ${notesText.trim()}.`
      : " Please contact our Growth Realtech desk to submit corrected KYC details.";
    return `Dear ${sub.customer_name}, your KYC submission (Ref: ${sub.reference_code}) with Growth Realtech was REJECTED.${reason}`;
  };

  const openReviewModal = (sub: CustomerBankSubmissionRow) => {
    setReviewing(sub);
    setReviewNotes(sub.review_notes || "");
    if (sub.review_status === "Approved" || sub.review_status === "Rejected") {
      setDispatchInfo({
        action: sub.review_status,
        message: buildFallbackMessage(sub, sub.review_status, sub.review_notes || ""),
        phone: sub.phone_number || "",
        email: sub.email_id || null,
      });
    } else {
      setDispatchInfo(null);
    }
  };

  const handleSubmissionDecision = async (
    sub: CustomerBankSubmissionRow,
    action: "approve" | "reject"
  ) => {
    setReviewingAction(true);
    try {
      const res = await fetch("/api/customer/data/bank/submissions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sub.id,
          action,
          review_notes: reviewNotes.trim() || null,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || "Failed to process submission", "error");
        return;
      }
      const nextStatus: "Approved" | "Rejected" = action === "approve" ? "Approved" : "Rejected";
      notify(
        action === "approve"
          ? `Approved! Profile ${d.customerCode || d.salesPersonCode || ""} saved.`
          : "Submission rejected."
      );
      setReviewing({ ...sub, review_status: nextStatus, review_notes: reviewNotes.trim() || null });
      setDispatchInfo({
        action: nextStatus,
        message:
          d.notificationMessage || buildFallbackMessage(sub, nextStatus, reviewNotes),
        phone: sub.phone_number || "",
        emailSent: Boolean(d.emailSent),
        email: sub.email_id || null,
      });
      await loadAll();
    } finally {
      setReviewingAction(false);
    }
  };

  const downloadLinksExcel = () => {
    const p = new URLSearchParams({
      type: "links",
      q: linkSearch.trim(),
      status: linkStatusFilter,
      targetType: linkTypeFilter,
    });
    window.open(`/api/customer/data/bank/links/export?${p.toString()}`, "_blank");
  };

  const downloadSubmissionsExcel = () => {
    const p = new URLSearchParams({
      type: "submissions",
      q: subSearch.trim(),
      status: subStatusFilter,
      targetType: subTypeFilter,
    });
    window.open(`/api/customer/data/bank/links/export?${p.toString()}`, "_blank");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#164B34]/15 bg-white p-5 shadow-sm">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#C6A66C]">
            External KYC Portal · Client &amp; Sales Person Links
          </span>
          <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
            Generated Client Form Links ({links.length})
          </h2>
          <p className="text-xs text-gray-500">
            Displays Client Code (`GR-CUSID-...`) or Sales Person Code (`GR-SPID-...`) instead of Deal &amp; Unit.
          </p>
        </div>
        {can("customer_bank.links.manage") && (
          <button
            type="button"
            onClick={() => {
              setCreateOpen(true);
              setGeneratedShare(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0C3323]"
          >
            <Plus className="h-4 w-4 text-[#E0C796]" /> Generate New Form Link
          </button>
        )}
      </div>

      {/* Links Table — Search, Filter, Download & 10-row Paginated Tabs */}
      <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-[#F6F7F2]/60 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 text-gray-400" />
              <input
                value={linkSearch}
                onChange={(e) => {
                  setLinkSearch(e.target.value);
                  setLinkPage(1);
                }}
                placeholder="Search token, ref, code, name..."
                className="w-48 bg-transparent text-xs outline-none"
              />
            </div>
            <select
              value={linkTypeFilter}
              onChange={(e) => {
                setLinkTypeFilter(e.target.value);
                setLinkPage(1);
              }}
              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#164B34]"
            >
              <option value="All">All Types</option>
              <option value="client">Client Code</option>
              <option value="sales_person">Sales Person Code</option>
              <option value="deal_client">Deal KYC</option>
            </select>
            <select
              value={linkStatusFilter}
              onChange={(e) => {
                setLinkStatusFilter(e.target.value);
                setLinkPage(1);
              }}
              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#164B34]"
            >
              <option value="All">All Statuses</option>
              <option value="Generated">Generated</option>
              <option value="Submitted">Submitted</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Revoked">Revoked</option>
              <option value="Expired">Expired</option>
            </select>
          </div>
          <button
            type="button"
            onClick={downloadLinksExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#164B34]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white"
          >
            <Download className="h-3.5 w-3.5" /> Download (.xlsx)
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0C3323] text-[10px] uppercase tracking-wider text-[#E0C796]">
              <tr>
                <th className="px-4 py-3">Token Ref</th>
                <th className="px-4 py-3">Profile Type</th>
                <th className="px-4 py-3">Client Code / Sales Person Code</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Expires</th>
                <th className="px-4 py-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && links.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    Loading form links...
                  </td>
                </tr>
              ) : pagedLinks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    No form links match the current filter.
                  </td>
                </tr>
              ) : (
                pagedLinks.map((l) => {
                  const codeDisplay =
                    l.customer_code ||
                    l.sales_person_code ||
                    (l.target_type === "sales_person"
                      ? "New Sales Person Registration"
                      : l.target_type === "client"
                      ? "New Client Code Registration"
                      : l.deal_code || "Client KYC Link");
                  const nameDisplay = l.customer_name || l.sales_person_name || l.notes || "";
                  return (
                    <tr key={l.id} className="hover:bg-[#F6F7F2]/50">
                      <td className="px-4 py-3 font-mono font-bold text-[#0C3323]">
                        {l.token_prefix}…
                        {l.reference_code && (
                          <span className="block text-[10px] text-emerald-700">
                            Ref: {l.reference_code}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-[#F6F7F2] px-2 py-0.5 text-[11px] font-semibold text-[#164B34]">
                          {l.target_type === "sales_person"
                            ? "Sales Person Code"
                            : l.target_type === "client"
                            ? "Client Code"
                            : `Deal ${l.customer_type}`}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono font-bold text-[#0C3323]">{codeDisplay}</p>
                        {nameDisplay && (
                          <p className="text-[11px] text-gray-500">{nameDisplay}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            l.status === "Approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : l.status === "Revoked" || l.status === "Expired" || l.status === "Rejected"
                              ? "bg-red-100 text-red-700"
                              : l.status === "Submitted"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-sky-100 text-sky-800"
                          }`}
                        >
                          {l.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-gray-600">
                        {String(l.expires_at).slice(0, 16).replace("T", " ")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {l.status !== "Approved" && l.status !== "Revoked" && (
                            <button
                              type="button"
                              onClick={() => void handleLinkAction(l.id, "revoke")}
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                            >
                              <Ban className="h-3 w-3" /> Revoke
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleLinkAction(l.id, "regenerate")}
                            className="inline-flex items-center gap-1 rounded border border-[#164B34]/20 px-2.5 py-1 text-[11px] font-semibold text-[#164B34] hover:bg-[#F6F7F2]"
                          >
                            <RefreshCw className="h-3 w-3" /> Regenerate
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Links Pagination Tabs (Max 10 Visible) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-[#F6F7F2]/50 px-4 py-2.5 text-xs">
          <span className="text-gray-600">
            Showing {pagedLinks.length} of {filteredLinks.length} link(s) · Max 10 per tab
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              disabled={safeLinkPage <= 1}
              onClick={() => setLinkPage(Math.max(1, safeLinkPage - 1))}
              className="rounded border bg-white px-2.5 py-1 font-semibold text-[#164B34] disabled:opacity-40"
            >
              Prev
            </button>
            {Array.from({ length: linkTotalPages }, (_, i) => i + 1).map((pg) => (
              <button
                key={pg}
                type="button"
                onClick={() => setLinkPage(pg)}
                className={`rounded px-2.5 py-1 font-bold transition ${
                  pg === safeLinkPage
                    ? "bg-[#0C3323] text-[#E0C796]"
                    : "border bg-white text-[#164B34] hover:bg-[#F6F7F2]"
                }`}
              >
                {pg}
              </button>
            ))}
            <button
              type="button"
              disabled={safeLinkPage >= linkTotalPages}
              onClick={() => setLinkPage(Math.min(linkTotalPages, safeLinkPage + 1))}
              className="rounded border bg-white px-2.5 py-1 font-semibold text-[#164B34] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Submitted Responses Queue */}
      {can("customer_bank.submissions.review") && (
        <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[#C6A66C]" />
              <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
                Client &amp; Sales Person Form Submissions ({submissions.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={downloadSubmissionsExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#164B34]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white"
            >
              <Download className="h-3.5 w-3.5" /> Download (.xlsx)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b bg-[#F6F7F2]/60 px-4 py-3">
            <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 text-gray-400" />
              <input
                value={subSearch}
                onChange={(e) => {
                  setSubSearch(e.target.value);
                  setSubPage(1);
                }}
                placeholder="Search ref code, name, phone, email..."
                className="w-52 bg-transparent text-xs outline-none"
              />
            </div>
            <select
              value={subTypeFilter}
              onChange={(e) => {
                setSubTypeFilter(e.target.value);
                setSubPage(1);
              }}
              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#164B34]"
            >
              <option value="All">All Types</option>
              <option value="client">Client Code</option>
              <option value="sales_person">Sales Person Code</option>
              <option value="deal_client">Deal KYC</option>
            </select>
            <select
              value={subStatusFilter}
              onChange={(e) => {
                setSubStatusFilter(e.target.value);
                setSubPage(1);
              }}
              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#164B34]"
            >
              <option value="All">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Under Review">Under Review</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-4 py-2.5">Ref Code</th>
                  <th className="px-4 py-2.5">Target / Code</th>
                  <th className="px-4 py-2.5">Submitted Name &amp; Contact</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pagedSubmissions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gray-400">
                      No submissions match the current filter.
                    </td>
                  </tr>
                ) : (
                  pagedSubmissions.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F6F7F2]/40">
                      <td className="px-4 py-3 font-mono font-bold text-[#0C3323]">
                        {s.reference_code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#164B34]">
                          {s.target_type === "sales_person"
                            ? s.sales_person_code || "New Sales Person"
                            : s.customer_code || s.deal_code || "New Client Code"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{s.customer_name}</p>
                        <p className="text-[11px] text-gray-500">
                          {s.phone_number} {s.email_id ? `· ${s.email_id}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            s.review_status === "Approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : s.review_status === "Rejected"
                              ? "bg-red-100 text-red-700"
                              : "bg-[#F6F7F2] text-[#0C3323]"
                          }`}
                        >
                          {s.review_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openReviewModal(s)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#164B34] px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          <Eye className="h-3 w-3" /> Review
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Submissions Pagination Tabs (Max 10 Visible) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-[#F6F7F2]/50 px-4 py-2.5 text-xs">
            <span className="text-gray-600">
              Showing {pagedSubmissions.length} of {filteredSubmissions.length} submission(s) · Max 10 per tab
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={safeSubPage <= 1}
                onClick={() => setSubPage(Math.max(1, safeSubPage - 1))}
                className="rounded border bg-white px-2.5 py-1 font-semibold text-[#164B34] disabled:opacity-40"
              >
                Prev
              </button>
              {Array.from({ length: subTotalPages }, (_, i) => i + 1).map((pg) => (
                <button
                  key={pg}
                  type="button"
                  onClick={() => setSubPage(pg)}
                  className={`rounded px-2.5 py-1 font-bold transition ${
                    pg === safeSubPage
                      ? "bg-[#0C3323] text-[#E0C796]"
                      : "border bg-white text-[#164B34] hover:bg-[#F6F7F2]"
                  }`}
                >
                  {pg}
                </button>
              ))}
              <button
                type="button"
                disabled={safeSubPage >= subTotalPages}
                onClick={() => setSubPage(Math.min(subTotalPages, safeSubPage + 1))}
                className="rounded border bg-white px-2.5 py-1 font-semibold text-[#164B34] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Link Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
                  Generate Client / Sales Person Form Link
                </h3>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="h-5 w-5 text-gray-400" />
              </button>
            </div>

            {!generatedShare ? (
              <form onSubmit={handleGenerate} className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-[#164B34]">Profile Target</label>
                  <select
                    value={targetType}
                    onChange={(e) => {
                      setTargetType(e.target.value as "client" | "sales_person");
                      setSelectedProfileId("");
                    }}
                    className="w-full rounded-lg border px-3 py-2"
                  >
                    <option value="client">Client Code (GR-CUSID)</option>
                    <option value="sales_person">Sales Person Code (GR-SPID)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#164B34]">
                    Select Existing {targetType === "client" ? "Client Code" : "Sales Person Code"} (Optional)
                  </label>
                  <select
                    value={selectedProfileId}
                    onChange={(e) => setSelectedProfileId(e.target.value)}
                    className="w-full rounded-lg border px-3 py-2"
                  >
                    <option value="">
                      Create New {targetType === "client" ? "Client Code" : "Sales Person"} on Approval
                    </option>
                    {targetType === "client"
                      ? clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.customer_code} — {c.customer_name} ({c.phone_number})
                          </option>
                        ))
                      : salesPersons.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.sales_person_code} — {sp.name} ({sp.phone_number})
                          </option>
                        ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#164B34]">Expiry (Hours)</label>
                  <select
                    value={expiryHours}
                    onChange={(e) => setExpiryHours(Number(e.target.value))}
                    className="w-full rounded-lg border px-3 py-2"
                  >
                    <option value={24}>24 Hours</option>
                    <option value={72}>72 Hours</option>
                    <option value={168}>7 Days</option>
                    <option value={720}>30 Days</option>
                  </select>
                </div>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={collectPan}
                    onChange={(e) => setCollectPan(e.target.checked)}
                  />
                  <span>Collect Mandatory PAN Number</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={collectAadhaar}
                    onChange={(e) => setCollectAadhaar(e.target.checked)}
                  />
                  <span>Collect Mandatory 12-Digit Aadhaar</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={requireOtp}
                    onChange={(e) => setRequireOtp(e.target.checked)}
                  />
                  <span>Require Email OTP Verification</span>
                </label>
                <div>
                  <label className="mb-1 block font-semibold text-[#164B34]">Notes</label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional internal note"
                    className="w-full rounded-lg border px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#164B34] py-2.5 font-semibold text-white"
                >
                  {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
                  Generate Secure Link
                </button>
              </form>
            ) : (
              <div className="mt-4 space-y-3 text-xs">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                  <CheckCircle2 className="mb-1 inline h-4 w-4 text-emerald-600" /> Link Generated!
                </div>
                <div className="break-all rounded-lg border bg-[#F6F7F2] p-3 font-mono text-[11px]">
                  {generatedShare.formUrl}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(generatedShare.formUrl);
                      notify("Copied link!");
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border py-2 font-semibold"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </button>
                  <a
                    href={generatedShare.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 py-2 font-semibold text-white"
                  >
                    WhatsApp
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Submission Review Modal */}
      {reviewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#C6A66C]">{reviewing.reference_code}</p>
                <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
                  Review KYC Submission
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReviewing(null);
                  setDispatchInfo(null);
                }}
              >
                <X className="h-5 w-5 text-gray-400" />
              </button>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              {reviewing.photo_url && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={reviewing.photo_url}
                  alt={reviewing.customer_name}
                  className="h-20 w-20 rounded-xl border object-cover"
                />
              )}
              <p><strong>Name:</strong> {reviewing.customer_name}</p>
              <p><strong>Father / Husband:</strong> {reviewing.father_husband_name || "—"}</p>
              <p><strong>Phone:</strong> {reviewing.phone_number}</p>
              <p><strong>Email:</strong> {reviewing.email_id || "—"}</p>
              <p>
                <strong>Gender / DOB:</strong> {reviewing.gender || "—"} /{" "}
                {reviewing.date_of_birth ? String(reviewing.date_of_birth).slice(0, 10) : "—"}
              </p>
              <p>
                <strong>PAN / Aadhaar:</strong> {reviewing.pan_masked || "—"} /{" "}
                {reviewing.aadhaar_masked || "—"}
              </p>
              <p><strong>Address:</strong> {reviewing.complete_address}</p>
            </div>

            {reviewing.review_status !== "Approved" && reviewing.review_status !== "Rejected" ? (
              <div className="mt-4 space-y-3 border-t pt-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                    Approval / Rejection Remarks (included in client message)
                  </label>
                  <textarea
                    rows={2}
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Optional approval note or rejection reason..."
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={reviewingAction}
                    onClick={() => void handleSubmissionDecision(reviewing, "reject")}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Ban className="h-3.5 w-3.5" /> Reject
                  </button>
                  <button
                    type="button"
                    disabled={reviewingAction}
                    onClick={() => void handleSubmissionDecision(reviewing, "approve")}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve &amp; Save Profile
                  </button>
                </div>
              </div>
            ) : dispatchInfo ? (
              <div className="mt-4 space-y-3 rounded-xl border border-[#164B34]/20 bg-[#F6F7F2] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#0C3323]">
                    <MessageSquare className="h-3.5 w-3.5 text-[#C6A66C]" />
                    Message to Send ({dispatchInfo.action})
                  </span>
                  {dispatchInfo.email && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#164B34]">
                      <Mail className="h-3 w-3 text-[#C6A66C]" />
                      {dispatchInfo.emailSent ? `Emailed to ${dispatchInfo.email}` : `Email: ${dispatchInfo.email}`}
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={dispatchInfo.message}
                  onChange={(e) =>
                    setDispatchInfo({ ...dispatchInfo, message: e.target.value })
                  }
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(dispatchInfo.message);
                      notify("Message copied!");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-1.5 font-semibold text-[#0C3323]"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Message
                  </button>
                  <a
                    href={`https://wa.me/${dispatchInfo.phone.replace(/\D/g, "")}?text=${encodeURIComponent(
                      dispatchInfo.message
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-700"
                  >
                    Send on WhatsApp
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
