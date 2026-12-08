"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BriefcaseBusiness,
  CheckCircle2,
  Clock,
  Download,
  Search,
  UserCheck,
  Users,
  ArrowRightLeft,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";

type SalesView = "monthly" | "annual" | "yearly" | "salesperson" | "client" | "project";

interface AggRow {
  key: string;
  label: string;
  sublabel: string;
  deals: number;
  fresh: number;
  resale: number;
  inProgress: number;
  underTransfer: number;
  completed: number;
  buyers: number;
  sellers: number;
  uniqueClients: number;
  salesPersonsCount: number;
  units: number;
  lastDealDate: string | null;
}

interface SalesRegisterResponse {
  view: SalesView;
  rows: AggRow[];
  totals: AggRow;
  years: string[];
}

const TABS: Array<{ key: SalesView; label: string; first: string; second: string }> = [
  { key: "monthly", label: "Monthly", first: "Month", second: "Period" },
  { key: "annual", label: "Annual (FY)", first: "Financial Year", second: "Period" },
  { key: "yearly", label: "Year Wise", first: "Year", second: "Period" },
  { key: "salesperson", label: "Sales Person Wise", first: "Sales Person", second: "Code" },
  { key: "client", label: "Client Wise", first: "Client", second: "Code | Phone" },
  { key: "project", label: "Project Wise", first: "Project", second: "" },
];

const EMPTY_FILTERS = {
  year: "All",
  projectId: "All",
  salesPersonId: "All",
  dealType: "All",
  dealStatus: "All",
  dateFrom: "",
  dateTo: "",
};

export default function SalesRegisterPage() {
  const { can, projects, dropdowns } = useCustomerDataBank();
  const [view, setView] = useState<SalesView>("monthly");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState("");
  const [data, setData] = useState<SalesRegisterResponse | null>(() =>
    readAdminCacheJson<SalesRegisterResponse>("/api/customer/data/bank/sales-register?view=monthly")
  );
  const [loading, setLoading] = useState(data === null);
  const [salesPersons, setSalesPersons] = useState<Array<{ id: number; sales_person_code: string; name: string }>>(
    () =>
      readAdminCacheJson<{ salesPersons?: Array<{ id: number; sales_person_code: string; name: string }> }>(
        "/api/customer/data/bank/profiles/sales-persons?q="
      )?.salesPersons || []
  );

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== "All") p.set(k, v);
    });
    return p.toString();
  }, [filters]);

  useEffect(() => {
    fetch("/api/customer/data/bank/profiles/sales-persons?q=")
      .then((r) => (r.ok ? r.json() : { salesPersons: [] }))
      .then((d) => setSalesPersons(d.salesPersons || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const url = `/api/customer/data/bank/sales-register?view=${view}${queryString ? `&${queryString}` : ""}`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d) setData(d);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [view, queryString]);

  const tab = TABS.find((t) => t.key === view) || TABS[0];
  const isTimeView = view === "monthly" || view === "annual" || view === "yearly";

  const rows = useMemo(() => {
    const all = data?.rows || [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((r) => `${r.label} ${r.sublabel}`.toLowerCase().includes(q));
  }, [data, search]);

  const chartData = useMemo(() => {
    const source = isTimeView ? [...rows].slice(0, 12).reverse() : rows.slice(0, 10);
    return source.map((r) => ({ name: r.label, Fresh: r.fresh, Resale: r.resale }));
  }, [rows, isTimeView]);

  const totals = data?.totals;
  const kpis = [
    { label: "Total Deals", value: totals?.deals ?? 0, icon: BriefcaseBusiness },
    { label: "Completed", value: totals?.completed ?? 0, icon: CheckCircle2 },
    { label: "In Progress", value: totals?.inProgress ?? 0, icon: Clock },
    { label: "Under Transfer", value: totals?.underTransfer ?? 0, icon: ArrowRightLeft },
    { label: "Unique Clients", value: totals?.uniqueClients ?? 0, icon: Users },
    { label: "Sales Persons", value: totals?.salesPersonsCount ?? 0, icon: UserCheck },
  ];

  const dealTypes = (dropdowns.deal_type || []).map((o) => o.option_value);
  const dealStatuses = (dropdowns.deal_status || []).map((o) => o.option_value);
  const selectCls =
    "w-full rounded-lg border border-[#164B34]/20 bg-white px-2.5 py-2 text-xs outline-none focus:border-[#164B34]";

  const exportHref = `/api/customer/data/bank/sales-register/export${queryString ? `?${queryString}` : ""}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#164B34]/15 bg-white p-5 shadow-sm">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#C6A66C]">
            Display &amp; Modify · Sales Register
          </span>
          <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">Sales Register Dashboard</h2>
          <p className="text-xs text-gray-500">
            Monthly · Annual (Financial Year Apr–Mar) · Year Wise · Sales Person Wise · Client Wise · Project Wise. Based on deals (ATS date, falling back to creation date).
          </p>
        </div>
        {can("customer_bank.excel.export") && (
          <a
            href={exportHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6A66C]/60 bg-[#0C3323] px-4 py-2 text-xs font-semibold text-[#E0C796] hover:bg-[#164B34]"
          >
            <Download className="h-3.5 w-3.5" /> Download Excel (Sales Register)
          </a>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setView(t.key)}
            className={`rounded-lg border px-4 py-2 text-xs font-semibold transition ${
              view === t.key
                ? "border-[#C6A66C] bg-[#0C3323] text-[#E0C796] shadow-sm"
                : "border-[#164B34]/15 bg-white text-[#164B34] hover:bg-[#F6F7F2]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#164B34]/15 bg-white p-4 shadow-sm sm:grid-cols-4 lg:grid-cols-8">
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-gray-500">Year</label>
          <select
            className={selectCls}
            value={filters.year}
            onChange={(e) => setFilters({ ...filters, year: e.target.value })}
          >
            <option value="All">All Years</option>
            {(data?.years || []).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-gray-500">Project</label>
          <select
            className={selectCls}
            value={filters.projectId}
            onChange={(e) => setFilters({ ...filters, projectId: e.target.value })}
          >
            <option value="All">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.project_name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-gray-500">Sales Person</label>
          <select
            className={selectCls}
            value={filters.salesPersonId}
            onChange={(e) => setFilters({ ...filters, salesPersonId: e.target.value })}
          >
            <option value="All">All Sales Persons</option>
            {salesPersons.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.sales_person_code} · {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-gray-500">Deal Type</label>
          <select
            className={selectCls}
            value={filters.dealType}
            onChange={(e) => setFilters({ ...filters, dealType: e.target.value })}
          >
            <option value="All">All Types</option>
            {(dealTypes.length ? dealTypes : ["Fresh", "Resale"]).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-gray-500">Status</label>
          <select
            className={selectCls}
            value={filters.dealStatus}
            onChange={(e) => setFilters({ ...filters, dealStatus: e.target.value })}
          >
            <option value="All">All Status</option>
            {(dealStatuses.length ? dealStatuses : ["In Progress", "Under Transfer", "Completed"]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-gray-500">From</label>
          <input
            type="date"
            className={selectCls}
            value={filters.dateFrom}
            onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-gray-500">To</label>
          <input
            type="date"
            className={selectCls}
            value={filters.dateTo}
            onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })}
          />
        </div>
        <div className="flex items-end">
          <button
            type="button"
            onClick={() => setFilters(EMPTY_FILTERS)}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-xl border border-[#164B34]/12 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0C3323] text-[#E0C796]">
                  <Icon className="h-4 w-4" />
                </div>
                <span className="font-editorial text-3xl font-bold text-[#0C3323]">{k.value}</span>
              </div>
              <p className="mt-3 text-xs font-semibold text-gray-600">{k.label}</p>
            </div>
          );
        })}
      </div>

      {/* Chart */}
      <div className="rounded-xl border border-[#164B34]/12 bg-white p-5 shadow-sm">
        <h3 className="font-editorial text-lg font-semibold text-[#0C3323]">
          Deals — {tab.label} (Fresh vs Resale)
        </h3>
        <div className="mt-3 h-64 w-full">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-gray-400">
              No deals found for the selected filters.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Fresh" stackId="a" fill="#164B34" />
                <Bar dataKey="Resale" stackId="a" fill="#C6A66C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-[#164B34]/15 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
          <h3 className="font-editorial text-lg font-semibold text-[#0C3323]">
            {tab.label} Sales Register ({rows.length})
          </h3>
          <div className="flex items-center gap-2 rounded-lg border bg-[#F6F7F2] px-3 py-2">
            <Search className="h-3.5 w-3.5 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${tab.first.toLowerCase()}...`}
              className="w-48 bg-transparent text-xs outline-none"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0C3323] text-[10px] uppercase tracking-wider text-[#E0C796]">
              <tr>
                <th className="whitespace-nowrap px-3 py-3">{tab.first}</th>
                {tab.second && <th className="whitespace-nowrap px-3 py-3">{tab.second}</th>}
                {["Deals", "Fresh", "Resale", "In Progress", "Under Transfer", "Completed", "Buyers", "Sellers", "Unique Clients", "Sales Persons", "Units", "Last Deal"].map(
                  (h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-3 text-center">
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && !data ? (
                <tr>
                  <td colSpan={14} className="px-4 py-10 text-center text-gray-400">
                    Loading Sales Register...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="px-4 py-10 text-center text-gray-400">
                    No deals found for the selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.key} className="hover:bg-[#F6F7F2]/60">
                    <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-[#164B34]">{r.label}</td>
                    {tab.second && (
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-gray-600">
                        {r.sublabel || "—"}
                      </td>
                    )}
                    <td className="px-3 py-2.5 text-center font-mono font-bold text-[#0C3323]">{r.deals}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.fresh}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.resale}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.inProgress}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.underTransfer}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.completed}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.buyers}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.sellers}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.uniqueClients}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.salesPersonsCount}</td>
                    <td className="px-3 py-2.5 text-center font-mono">{r.units}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-center font-mono">
                      {r.lastDealDate || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {totals && rows.length > 0 && (
              <tfoot className="bg-[#E0C796]/45 text-[#0C3323]">
                <tr className="font-bold">
                  <td className="px-3 py-2.5" colSpan={tab.second ? 2 : 1}>
                    TOTAL
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.deals}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.fresh}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.resale}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.inProgress}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.underTransfer}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.completed}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.buyers}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.sellers}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.uniqueClients}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.salesPersonsCount}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.units}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{totals.lastDealDate || "—"}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
