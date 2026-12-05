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
import { readAdminCacheJson } from "@/lib/adminCache";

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
}

export default function CustomerDataBankDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(() =>
    readAdminCacheJson<DashboardData>("/api/customer/data/bank/dashboard")
  );
  const [loading, setLoading] = useState(
    () => !readAdminCacheJson<DashboardData>("/api/customer/data/bank/dashboard")
  );

  useEffect(() => {
    let active = true;
    fetch("/api/customer/data/bank/dashboard")
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (active && d) setData(d);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
      href: "/customer/data/bank/links",
      highlight: s.pendingSubmissions > 0,
    },
  ];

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
              prefetch={true}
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

      {/* Charts Overview */}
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
    </div>
  );
}
