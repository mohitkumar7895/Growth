"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  BriefcaseBusiness,
  UserPlus,
  UserCheck,
  Sparkles,
  RefreshCw,
  Clock,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Activity,
  Eye,
  X,
  Check,
  Ban,
  ShieldAlert,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";
import type { CustomerBankSubmissionRow } from "@/types/customerBank";

const CHART_COLORS = ["#164B34", "#C6A66C", "#246C49", "#0C3323", "#E0C796"];

interface DashboardData {
  summary: {
    totalCustomers: number;
    totalDeals: number;
    totalBuyers: number;
    totalSellers: number;
    freshDeals: number;
    resaleDeals: number;
    inProgressDeals: number;
    underTransferDeals: number;
    completedDeals: number;
    pendingSubmissions: number;
    activeProjects: number;
    activeUnits: number;
  };
  charts: {
    dealStatusBreakdown: { name: string; value: number }[];
    dealTypeBreakdown: { name: string; value: number }[];
  };
  recentDeals: Array<{
    id: number;
    deal_code: string;
    project_name_snapshot: string;
    unit_number_snapshot: string;
    property_type: string;
    deal_type: string;
    deal_date: string | null;
    deal_status: string;
    buyers_count: number;
    sellers_count: number;
  }>;
  recentActivity: Array<{
    id: number;
    actor_name: string;
    action: string;
    entity_type: string;
    details: string;
    created_at: string;
  }>;
}

export default function CustomerDataBankDashboardPage() {
  const { can, notify } = useCustomerDataBank();
  const [data, setData] = useState<DashboardData | null>(() =>
    readAdminCacheJson<DashboardData>("/api/customer/data/bank/dashboard")
  );
  const [submissions, setSubmissions] = useState<CustomerBankSubmissionRow[]>(
    () =>
      readAdminCacheJson<{ submissions?: CustomerBankSubmissionRow[] }>(
        "/api/customer/data/bank/submissions"
      )?.submissions || []
  );
  const [loading, setLoading] = useState(
    () => !readAdminCacheJson<DashboardData>("/api/customer/data/bank/dashboard")
  );
  const [reviewing, setReviewing] = useState<CustomerBankSubmissionRow | null>(null);
  const [reviewForm, setReviewForm] = useState({
    customer_name: "",
    father_husband_name: "",
    phone_number: "",
    email_id: "",
    complete_address: "",
    customer_type: "Buyer" as "Buyer" | "Seller",
    pan_number: "",
    aadhaar_number: "",
    review_notes: "",
  });
  const [revealedIds, setRevealedIds] = useState<{ pan?: string; aadhaar?: string } | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadAll = async () => {
    try {
      const requests: Promise<Response>[] = [fetch("/api/customer/data/bank/dashboard")];
      if (can("customer_bank.submissions.review")) {
        requests.push(fetch("/api/customer/data/bank/submissions"));
      }
      const [dashRes, subRes] = await Promise.all(requests);
      if (dashRes.ok) {
        setData(await dashRes.json());
      }
      if (subRes && subRes.ok) {
        const subJson = await subRes.json();
        setSubmissions(subJson.submissions || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openReviewModal = async (sub: CustomerBankSubmissionRow) => {
    setReviewing(sub);
    setRevealedIds(null);
    setReviewForm({
      customer_name: sub.customer_name,
      father_husband_name: sub.father_husband_name || "",
      phone_number: sub.phone_number,
      email_id: sub.email_id || "",
      complete_address: sub.complete_address || "",
      customer_type: sub.customer_type,
      pan_number: "",
      aadhaar_number: "",
      review_notes: sub.review_notes || "",
    });
    if (sub.review_status === "Submitted") {
      await fetch("/api/customer/data/bank/submissions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sub.id, action: "markUnderReview" }),
      });
      void loadAll();
    }
  };

  const revealSubmissionSensitive = async (id: number) => {
    const res = await fetch(`/api/customer/data/bank/submissions?revealId=${id}`);
    const d = await res.json();
    if (res.ok) {
      setRevealedIds({ pan: d.pan || "", aadhaar: d.aadhaar || "" });
    } else {
      notify(d.error || "Not authorized to view sensitive IDs", "error");
    }
  };

  const handleReviewAction = async (action: "approve" | "reject") => {
    if (!reviewing) return;
    setSubmittingReview(true);
    try {
      const res = await fetch("/api/customer/data/bank/submissions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: reviewing.id,
          action,
          customer_name: reviewForm.customer_name,
          father_husband_name: reviewForm.father_husband_name,
          phone_number: reviewForm.phone_number,
          email_id: reviewForm.email_id,
          complete_address: reviewForm.complete_address,
          customer_type: reviewForm.customer_type,
          pan_number: reviewForm.pan_number.trim() ? reviewForm.pan_number.trim() : undefined,
          aadhaar_number: reviewForm.aadhaar_number.trim()
            ? reviewForm.aadhaar_number.trim()
            : undefined,
          review_notes: reviewForm.review_notes,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || "Failed to update submission", "error");
      } else {
        notify(
          action === "approve"
            ? `Approved! Created Customer ${d.customerCode} in Deal ${reviewing.deal_code}`
            : `Submission ${reviewing.reference_code} marked Rejected`
        );
        setReviewing(null);
        await loadAll();
      }
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-white shadow-sm" />
        ))}
      </div>
    );
  }

  const s = data.summary;
  const summaryCards = [
    { label: "Total Customers", value: s.totalCustomers, icon: Users, href: "/customer/data/bank/customers" },
    { label: "Total Deals", value: s.totalDeals, icon: BriefcaseBusiness, href: "/customer/data/bank/deals" },
    { label: "Total Buyers", value: s.totalBuyers, icon: UserPlus, href: "/customer/data/bank/customers?customerType=Buyer" },
    { label: "Total Sellers", value: s.totalSellers, icon: UserCheck, href: "/customer/data/bank/customers?customerType=Seller" },
    { label: "Fresh Deals", value: s.freshDeals, icon: Sparkles, href: "/customer/data/bank/deals?dealType=Fresh" },
    { label: "Resale Deals", value: s.resaleDeals, icon: RefreshCw, href: "/customer/data/bank/deals?dealType=Resale" },
    { label: "In Progress Deals", value: s.inProgressDeals, icon: Clock, href: "/customer/data/bank/deals?status=In+Progress" },
    { label: "Under Transfer Deals", value: s.underTransferDeals, icon: ArrowRightLeft, href: "/customer/data/bank/deals?status=Under+Transfer" },
    { label: "Completed Deals", value: s.completedDeals, icon: CheckCircle2, href: "/customer/data/bank/deals?status=Completed" },
    {
      label: "Pending Client Submissions",
      value: s.pendingSubmissions,
      icon: ClipboardList,
      href: "#pending-submissions",
      highlight: s.pendingSubmissions > 0,
    },
  ];

  const pendingQueue = submissions.filter((x) =>
    ["Submitted", "Under Review"].includes(x.review_status)
  );

  return (
    <div className="space-y-6">
      {/* 10 Real Database Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className={`group rounded-xl border p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                card.highlight
                  ? "border-[#C6A66C] bg-gradient-to-br from-[#0C3323] to-[#164B34] text-white"
                  : "border-[#164B34]/12 bg-white text-[#0C3323] hover:border-[#C6A66C]"
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                    card.highlight
                      ? "bg-[#C6A66C] text-[#0C3323]"
                      : "bg-[#0C3323] text-[#E0C796]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span
                  className={`font-editorial text-3xl font-bold ${
                    card.highlight ? "text-[#E0C796]" : "text-[#0C3323]"
                  }`}
                >
                  {card.value}
                </span>
              </div>
              <p
                className={`mt-3 text-xs font-semibold ${
                  card.highlight ? "text-white/90" : "text-gray-600"
                }`}
              >
                {card.label}
              </p>
            </Link>
          );
        })}
      </div>

      {/* Charts + Recent Deals */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm lg:col-span-5">
          <h2 className="font-editorial text-xl font-semibold text-[#0C3323]">
            Deal Status Distribution
          </h2>
          <p className="text-xs text-gray-500">Live breakdown from MySQL deals registry</p>
          <div className="mt-4 h-60 w-full">
            {data.charts.dealStatusBreakdown.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-gray-400">
                No deals created yet. Add a deal or import an Excel sheet to view charts.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.charts.dealStatusBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={82}
                    label
                  >
                    {data.charts.dealStatusBreakdown.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm lg:col-span-7">
          <h2 className="font-editorial text-xl font-semibold text-[#0C3323]">
            Deal Type Overview (Fresh vs Resale)
          </h2>
          <p className="text-xs text-gray-500">
            Active Projects: {s.activeProjects} · Units: {s.activeUnits}
          </p>
          <div className="mt-4 h-60 w-full">
            {data.charts.dealTypeBreakdown.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-gray-400">
                No deals created yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.dealTypeBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#164B34" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Pending Client Form Submissions Approval Queue */}
      {can("customer_bank.submissions.review") && (
        <div
          id="pending-submissions"
          className="rounded-xl border border-[#C6A66C]/35 bg-white p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Client Form Submissions Queue
              </h2>
              <p className="text-xs text-gray-500">
                External client submissions wait here until reviewed, edited, and approved into the Customer Master Data table.
              </p>
            </div>
            <span className="rounded-full bg-[#0C3323] px-3 py-1 text-xs font-semibold text-[#E0C796]">
              {pendingQueue.length} Pending Review
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-3 py-2.5">Ref ID</th>
                  <th className="px-3 py-2.5">Deal / Property</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Client Name &amp; Contact</th>
                  <th className="px-3 py-2.5">IDs (Masked)</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {submissions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                      No external client form submissions yet. Generate a shareable link from Deals Registry.
                    </td>
                  </tr>
                ) : (
                  submissions.map((sub) => (
                    <tr key={sub.id} className="hover:bg-[#F6F7F2]/60">
                      <td className="px-3 py-3 font-mono font-bold text-[#0C3323]">
                        {sub.reference_code}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-[#164B34]">
                          {sub.deal_code} · {sub.project_name}
                        </p>
                        <p className="text-[11px] text-gray-500">Unit {sub.unit_number}</p>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            sub.customer_type === "Buyer"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {sub.customer_type}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-[#0C3323]">{sub.customer_name}</p>
                        <p className="text-[11px] text-gray-500">{sub.phone_number}</p>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-gray-600">
                        <div>PAN: {sub.pan_masked || "—"}</div>
                        <div>Aadhaar: {sub.aadhaar_masked || "—"}</div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            sub.review_status === "Approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : sub.review_status === "Rejected"
                              ? "bg-red-100 text-red-700"
                              : sub.review_status === "Under Review"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-blue-100 text-blue-800"
                          }`}
                        >
                          {sub.review_status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        {["Submitted", "Under Review"].includes(sub.review_status) ? (
                          <button
                            type="button"
                            onClick={() => openReviewModal(sub)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#164B34] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0C3323]"
                          >
                            <Eye className="h-3.5 w-3.5" /> Review &amp; Approve
                          </button>
                        ) : (
                          <span className="text-[11px] text-gray-400">Processed</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Deals & Recent Audit Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-xl font-semibold text-[#0C3323]">
              Recent Deals
            </h2>
            <Link
              href="/customer/data/bank/deals"
              className="text-xs font-semibold text-[#164B34] hover:text-[#C6A66C]"
            >
              View All Deals →
            </Link>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-3 py-2">Deal ID</th>
                  <th className="px-3 py-2">Project &amp; Unit</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Participants</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.recentDeals.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-gray-400">
                      No deals recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.recentDeals.map((d) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2.5 font-mono font-bold text-[#0C3323]">
                        {d.deal_code}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-[#164B34]">{d.project_name_snapshot}</p>
                        <p className="text-[11px] text-gray-500">
                          Unit {d.unit_number_snapshot} · {d.property_type}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">{d.deal_type}</td>
                      <td className="px-3 py-2.5 text-[11px]">
                        {d.buyers_count}B / {d.sellers_count}S
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="rounded-full bg-[#F6F7F2] px-2 py-0.5 text-[10px] font-semibold text-[#164B34]">
                          {d.deal_status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#C6A66C]" />
              <h2 className="font-editorial text-xl font-semibold text-[#0C3323]">
                Recent Vault Activity
              </h2>
            </div>
            {can("customer_bank.logs.view") && (
              <Link
                href="/customer/data/bank/settings?tab=logs"
                className="text-xs font-semibold text-[#164B34] hover:text-[#C6A66C]"
              >
                Full Audit →
              </Link>
            )}
          </div>
          <ul className="mt-4 space-y-2.5 text-xs">
            {data.recentActivity.length === 0 ? (
              <li className="py-6 text-center text-gray-400">No activity logged yet.</li>
            ) : (
              data.recentActivity.map((act) => (
                <li key={act.id} className="rounded-lg border border-gray-100 bg-[#F6F7F2] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0C3323]">{act.action}</span>
                    <span className="text-[10px] text-gray-500">
                      {new Date(act.created_at).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-gray-600">{act.details}</p>
                  <p className="mt-0.5 text-[10px] text-[#246C49]">By {act.actor_name}</p>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      {/* Review & Approval Modal */}
      {reviewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#C6A66C]">
                  {reviewing.reference_code} · {reviewing.deal_code}
                </p>
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  Review &amp; Approve Client Submission
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewing(null)}
                className="rounded-lg p-1.5 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-[#164B34]/15 bg-[#F6F7F2] p-3.5 text-xs">
              <p className="font-semibold text-[#0C3323]">
                {reviewing.project_name} · Unit {reviewing.unit_number} ({reviewing.deal_type})
              </p>
              <p className="mt-0.5 text-gray-600">{reviewing.complete_property_details}</p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Customer Name *
                </label>
                <input
                  value={reviewForm.customer_name}
                  onChange={(e) =>
                    setReviewForm({ ...reviewForm, customer_name: e.target.value })
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Father / Husband Name
                </label>
                <input
                  value={reviewForm.father_husband_name}
                  onChange={(e) =>
                    setReviewForm({ ...reviewForm, father_husband_name: e.target.value })
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Phone Number *
                </label>
                <input
                  value={reviewForm.phone_number}
                  onChange={(e) =>
                    setReviewForm({ ...reviewForm, phone_number: e.target.value })
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Email ID
                </label>
                <input
                  value={reviewForm.email_id}
                  onChange={(e) =>
                    setReviewForm({ ...reviewForm, email_id: e.target.value })
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Customer Type
                </label>
                <select
                  value={reviewForm.customer_type}
                  onChange={(e) =>
                    setReviewForm({
                      ...reviewForm,
                      customer_type: e.target.value as "Buyer" | "Seller",
                    })
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="Buyer">Buyer</option>
                  <option value="Seller">Seller</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Submitted IDs (Masked)
                </label>
                <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-mono">
                  <span>
                    {revealedIds
                      ? `${revealedIds.pan || "—"} | ${revealedIds.aadhaar || "—"}`
                      : `${reviewing.pan_masked || "—"} | ${reviewing.aadhaar_masked || "—"}`}
                  </span>
                  {can("customer_bank.sensitive.view") && !revealedIds && (
                    <button
                      type="button"
                      onClick={() => revealSubmissionSensitive(reviewing.id)}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#164B34] underline"
                    >
                      <ShieldAlert className="h-3 w-3" /> Reveal
                    </button>
                  )}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Complete Address
                </label>
                <textarea
                  rows={2}
                  value={reviewForm.complete_address}
                  onChange={(e) =>
                    setReviewForm({ ...reviewForm, complete_address: e.target.value })
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Reviewer Notes
                </label>
                <input
                  value={reviewForm.review_notes}
                  onChange={(e) =>
                    setReviewForm({ ...reviewForm, review_notes: e.target.value })
                  }
                  placeholder="Optional verification remarks..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t pt-4">
              <button
                type="button"
                disabled={submittingReview}
                onClick={() => handleReviewAction("reject")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Ban className="h-3.5 w-3.5" /> Reject
              </button>
              <button
                type="button"
                disabled={submittingReview}
                onClick={() => handleReviewAction("approve")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]"
              >
                <Check className="h-3.5 w-3.5 text-[#E0C796]" /> Approve &amp; Save to Master Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
