"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Filter,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Upload,
  X,
  AlertTriangle,
} from "lucide-react";
import SearchableSelect from "@/components/customerBank/SearchableSelect";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";
import type {
  CustomerBankMasterRow,
  CustomerBankProperty,
} from "@/types/customerBank";

interface ImportPreviewRow {
  rowNumber: number;
  deal_code: string;
  customer_code: string;
  customer_name: string;
  father_husband_name: string;
  pan_masked: string;
  aadhaar_masked: string;
  complete_address: string;
  phone_number: string;
  email_id: string;
  customer_type: string;
  deal_type: string;
  complete_property_details: string;
  unit_number: string;
  project_name: string;
  property_type: string;
  property_size: string;
  deal_date: string;
  deal_status: string;
  errors: string[];
  warnings: string[];
}

interface ImportPreviewResponse {
  sheetName: string;
  headerRow: number;
  totalRows: number;
  validCount: number;
  errorCount: number;
  rows: ImportPreviewRow[];
}

interface ColumnDef {
  key: string;
  label: string;
  sortKey?: string;
  compact: boolean;
  minWidth: string;
}

const MASTER_COLUMNS: ColumnDef[] = [
  { key: "deal_code", label: "DEAL ID", sortKey: "deal_code", compact: true, minWidth: "120px" },
  { key: "photo_url", label: "PHOTO (Y/N)", compact: true, minWidth: "95px" },
  { key: "customer_code", label: "CLIENT ID", sortKey: "customer_code", compact: true, minWidth: "130px" },
  { key: "customer_name", label: "CLIENT NAME", sortKey: "customer_name", compact: true, minWidth: "170px" },
  { key: "father_husband_name", label: "FATHER / HUSBAND NAME", compact: false, minWidth: "170px" },
  { key: "phone_number", label: "PHONE NO", compact: true, minWidth: "130px" },
  { key: "email_id", label: "EMAIL ID", compact: false, minWidth: "190px" },
  { key: "gender", label: "GENDER", compact: false, minWidth: "95px" },
  { key: "date_of_birth", label: "DOB", compact: false, minWidth: "115px" },
  { key: "pan_masked", label: "PAN NO.", compact: false, minWidth: "135px" },
  { key: "aadhaar_masked", label: "AADHAAR CARD NO.", compact: false, minWidth: "160px" },
  { key: "complete_address", label: "ADDRESS", compact: false, minWidth: "220px" },
  { key: "customer_type", label: "CUSTOMER TYPE", sortKey: "customer_type", compact: true, minWidth: "120px" },
  { key: "deal_type", label: "DEAL TYPE", sortKey: "deal_type", compact: true, minWidth: "110px" },
  { key: "complete_property_details", label: "COMPLETE PROPERTY DETAILS", compact: false, minWidth: "240px" },
  { key: "unit_number", label: "UNIT NO", sortKey: "unit_number", compact: true, minWidth: "115px" },
  { key: "project_name", label: "PROJECT NAME", sortKey: "project_name", compact: true, minWidth: "160px" },
  { key: "property_type", label: "PROPERTY TYPE", sortKey: "property_type", compact: true, minWidth: "130px" },
  { key: "property_size", label: "SIZE", sortKey: "property_size", compact: true, minWidth: "120px" },
  { key: "deal_date", label: "DEAL DATE (ATS)", sortKey: "deal_date", compact: true, minWidth: "125px" },
  { key: "deal_status", label: "DEAL STATUS", sortKey: "deal_status", compact: true, minWidth: "135px" },
  { key: "sales_person_names", label: "SALES PERSON", compact: true, minWidth: "190px" },
  { key: "deal_created_at", label: "CREATION DATE", sortKey: "created_at", compact: true, minWidth: "150px" },
];

const DEFAULT_FILTERS = {
  q: "",
  projectId: "All",
  unitNumber: "All",
  dealCode: "",
  customerCode: "",
  customerName: "",
  customerType: "All",
  dealType: "All",
  propertyType: "All",
  dealStatus: "All",
  phone: "",
  email: "",
  dateFrom: "",
  dateTo: "",
  sizeMin: "",
  sizeMax: "",
  includeArchived: false,
};

function formatDate(d: string | null | undefined) {
  if (!d) return "—";
  return d.slice(0, 10);
}

function statusBadge(status: string) {
  switch (status) {
    case "Completed":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "Under Transfer":
      return "bg-amber-100 text-amber-800 border-amber-200";
    default:
      return "bg-sky-100 text-sky-800 border-sky-200";
  }
}

function CustomersMasterContent() {
  const searchParams = useSearchParams();
  const { can, dropdowns, projects, refreshReferenceData, notify } = useCustomerDataBank();

  const initialDealCode = searchParams.get("dealCode") || "";
  const initialStatus = searchParams.get("status") || "All";

  const [draftFilters, setDraftFilters] = useState({
    ...DEFAULT_FILTERS,
    dealCode: initialDealCode,
    dealStatus: initialStatus,
  });
  const [appliedFilters, setAppliedFilters] = useState({
    ...DEFAULT_FILTERS,
    dealCode: initialDealCode,
    dealStatus: initialStatus,
  });

  const initialCustomersCache =
    !initialDealCode && initialStatus === "All"
      ? readAdminCacheJson<{
          rows?: CustomerBankMasterRow[];
          pagination?: { total?: number; totalPages?: number };
        }>("/api/customer/data/bank/customers?page=1&pageSize=25&sortBy=deal_code&sortDir=desc")
      : null;

  const [projectUnits, setProjectUnits] = useState<CustomerBankProperty[]>([]);
  const [rows, setRows] = useState<CustomerBankMasterRow[]>(
    () => initialCustomersCache?.rows || []
  );
  const [loading, setLoading] = useState(() => !initialCustomersCache?.rows);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(() => initialCustomersCache?.pagination?.total || 0);
  const [totalPages, setTotalPages] = useState(
    () => initialCustomersCache?.pagination?.totalPages || 1
  );
  const [sortBy, setSortBy] = useState("deal_code");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // View Modes & Columns
  const [viewMode, setViewMode] = useState<"compact" | "full">("full");
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [hiddenCols, setHiddenCols] = useState<string[]>([]);

  // Selection
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Sensitive Reveal cache keyed by customer_id
  const [revealedSensitive, setRevealedSensitive] = useState<
    Record<number, { pan: string | null; aadhaar: string | null }>
  >({});
  const [revealingCustomerId, setRevealingCustomerId] = useState<number | null>(null);

  // Excel Import Modal
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreviewResponse | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  const visibleColumns = useMemo(() => {
    return MASTER_COLUMNS.filter((col) => {
      if (hiddenCols.includes(col.key)) return false;
      if (viewMode === "compact" && !col.compact) return false;
      return true;
    });
  }, [hiddenCols, viewMode]);

  // Dependent Project -> Units dropdown for Excel Filter Sheet
  useEffect(() => {
    if (!draftFilters.projectId || draftFilters.projectId === "All") {
      setProjectUnits([]);
      return;
    }
    let active = true;
    fetch(`/api/customer/data/bank/properties?projectId=${encodeURIComponent(draftFilters.projectId)}&activeOnly=1`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : { properties: [] }))
      .then((data) => {
        if (active) setProjectUnits(data.properties || []);
      })
      .catch(() => {
        if (active) setProjectUnits([]);
      });
    return () => {
      active = false;
    };
  }, [draftFilters.projectId]);

  const buildFilterQuery = useCallback(
    (filters: typeof appliedFilters, extra?: Record<string, string>) => {
      const p = new URLSearchParams();
      if (filters.q) p.set("q", filters.q);
      if (filters.projectId && filters.projectId !== "All") p.set("projectId", filters.projectId);
      if (filters.unitNumber && filters.unitNumber !== "All") p.set("unitNumber", filters.unitNumber);
      if (filters.dealCode) p.set("dealCode", filters.dealCode);
      if (filters.customerCode) p.set("customerCode", filters.customerCode);
      if (filters.customerName) p.set("customerName", filters.customerName);
      if (filters.customerType && filters.customerType !== "All") p.set("customerType", filters.customerType);
      if (filters.dealType && filters.dealType !== "All") p.set("dealType", filters.dealType);
      if (filters.propertyType && filters.propertyType !== "All") p.set("propertyType", filters.propertyType);
      if (filters.dealStatus && filters.dealStatus !== "All") p.set("dealStatus", filters.dealStatus);
      if (filters.phone) p.set("phone", filters.phone);
      if (filters.email) p.set("email", filters.email);
      if (filters.dateFrom) p.set("dateFrom", filters.dateFrom);
      if (filters.dateTo) p.set("dateTo", filters.dateTo);
      if (filters.sizeMin) p.set("sizeMin", filters.sizeMin);
      if (filters.sizeMax) p.set("sizeMax", filters.sizeMax);
      if (filters.includeArchived) p.set("includeArchived", "1");
      if (extra) {
        Object.entries(extra).forEach(([k, v]) => {
          if (v !== undefined && v !== "") p.set(k, v);
        });
      }
      return p.toString();
    },
    []
  );

  const fetchRows = useCallback(async () => {
    setLoading((prev) => (rows.length === 0 ? true : prev));
    try {
      const qs = buildFilterQuery(appliedFilters, {
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortDir,
      });
      const res = await fetch(`/api/customer/data/bank/customers?${qs}`);
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Failed to load Master Data", "error");
        return;
      }
      setRows(data.rows || []);
      setTotal(data.pagination?.total || 0);
      setTotalPages(data.pagination?.totalPages || 1);
      setSelectedIds([]);
    } catch {
      notify("Network error loading Master Data", "error");
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, buildFilterQuery, notify, page, pageSize, sortBy, sortDir]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (appliedFilters.q) count++;
    if (appliedFilters.projectId !== "All") count++;
    if (appliedFilters.unitNumber !== "All") count++;
    if (appliedFilters.dealCode) count++;
    if (appliedFilters.customerCode) count++;
    if (appliedFilters.customerName) count++;
    if (appliedFilters.customerType !== "All") count++;
    if (appliedFilters.dealType !== "All") count++;
    if (appliedFilters.propertyType !== "All") count++;
    if (appliedFilters.dealStatus !== "All") count++;
    if (appliedFilters.phone) count++;
    if (appliedFilters.email) count++;
    if (appliedFilters.dateFrom || appliedFilters.dateTo) count++;
    if (appliedFilters.sizeMin || appliedFilters.sizeMax) count++;
    if (appliedFilters.includeArchived) count++;
    return count;
  }, [appliedFilters]);

  const applyFilters = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPage(1);
    setAppliedFilters({ ...draftFilters });
  };

  const resetFilters = () => {
    setDraftFilters({ ...DEFAULT_FILTERS });
    setAppliedFilters({ ...DEFAULT_FILTERS });
    setPage(1);
  };

  const toggleSort = (colSortKey?: string) => {
    if (!colSortKey) return;
    if (sortBy === colSortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(colSortKey);
      setSortDir("asc");
    }
    setPage(1);
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === rows.length && rows.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(rows.map((r) => r.deal_customer_id));
    }
  };

  const toggleSelectRow = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRevealSensitive = async (customerId: number) => {
    if (revealedSensitive[customerId]) {
      setRevealedSensitive((prev) => {
        const next = { ...prev };
        delete next[customerId];
        return next;
      });
      return;
    }
    setRevealingCustomerId(customerId);
    try {
      const res = await fetch(`/api/customer/data/bank/customers/${customerId}/sensitive`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Not authorized to reveal sensitive IDs", "error");
        return;
      }
      setRevealedSensitive((prev) => ({
        ...prev,
        [customerId]: { pan: data.pan || null, aadhaar: data.aadhaar || null },
      }));
      notify("Sensitive IDs revealed & recorded in audit log", "info");
    } catch {
      notify("Failed to reveal sensitive details", "error");
    } finally {
      setRevealingCustomerId(null);
    }
  };

  const handleArchiveSingle = async (row: CustomerBankMasterRow) => {
    const nextArchived = row.is_archived ? false : true;
    try {
      const res = await fetch(`/api/customer/data/bank/customers/${row.customer_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_archived: nextArchived }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Failed to update archive status", "error");
        return;
      }
      notify(
        nextArchived
          ? `Archived customer ${row.customer_code}`
          : `Restored customer ${row.customer_code}`,
        "success"
      );
      fetchRows();
    } catch {
      notify("Network error updating customer", "error");
    }
  };

  const handleBulkArchive = async (archived: boolean) => {
    if (selectedIds.length === 0) return;
    try {
      const res = await fetch("/api/customer/data/bank/customers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulkArchive",
          dealCustomerIds: selectedIds,
          archived,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Bulk action failed", "error");
        return;
      }
      notify(
        `${archived ? "Archived" : "Restored"} ${data.count || selectedIds.length} assignment(s)`,
        "success"
      );
      fetchRows();
    } catch {
      notify("Network error performing bulk archive", "error");
    }
  };

  const handleExportExcel = (includeSensitive = false, onlySelected = false) => {
    const qs = buildFilterQuery(appliedFilters, {
      includeSensitive: includeSensitive ? "1" : "0",
      selectedIds: onlySelected && selectedIds.length > 0 ? selectedIds.join(",") : "",
    });
    window.open(`/api/customer/data/bank/excel/export?${qs}`, "_blank");
  };

  const handleImportPreview = async (file: File) => {
    setImportFile(file);
    setImportPreview(null);
    setImportBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", "preview");
      const res = await fetch("/api/customer/data/bank/excel/import", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Failed to parse Excel workbook", "error");
        return;
      }
      setImportPreview(data);
    } catch {
      notify("Error uploading Excel file for preview", "error");
    } finally {
      setImportBusy(false);
    }
  };

  const handleImportCommit = async () => {
    if (!importFile) return;
    setImportBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      fd.append("mode", "commit");
      const res = await fetch("/api/customer/data/bank/excel/import", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Excel import commit failed", "error");
        return;
      }
      notify(
        `Imported ${data.importedRows} row(s): ${data.dealsCreated} deals, ${data.customersCreated} customers, ${data.projectsCreated} projects`,
        "success"
      );
      setImportOpen(false);
      setImportFile(null);
      setImportPreview(null);
      await refreshReferenceData();
      await fetchRows();
    } catch {
      notify("Network error committing Excel import", "error");
    } finally {
      setImportBusy(false);
    }
  };

  const downloadErrorReportCsv = () => {
    if (!importPreview) return;
    const issueRows = importPreview.rows.filter((r) => r.errors.length > 0 || r.warnings.length > 0);
    if (issueRows.length === 0) return;
    const esc = (v: string) => `"${String(v || "").replace(/"/g, '""')}"`;
    const lines = [
      ["Row", "Deal ID", "Customer ID", "Customer Name", "Errors", "Warnings"].join(","),
      ...issueRows.map((r) =>
        [
          r.rowNumber,
          esc(r.deal_code),
          esc(r.customer_code),
          esc(r.customer_name),
          esc(r.errors.join("; ")),
          esc(r.warnings.join("; ")),
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "customer-data-bank-import-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const projectOptions = useMemo(
    () => [
      { value: "All", label: "All Projects" },
      ...projects.map((p) => ({
        value: String(p.id),
        label: p.project_name,
        sublabel: p.location || undefined,
      })),
    ],
    [projects]
  );

  const unitOptions = useMemo(
    () => [
      { value: "All", label: draftFilters.projectId === "All" ? "Select Project First" : "All Units" },
      ...projectUnits.map((u) => ({
        value: u.unit_number,
        label: u.unit_number,
        sublabel: `${u.property_type}${u.size_value ? ` • ${u.size_value}` : ""}`,
      })),
    ],
    [draftFilters.projectId, projectUnits]
  );

  const renderCell = (row: CustomerBankMasterRow, colKey: string) => {
    const rev = revealedSensitive[row.customer_id];
    switch (colKey) {
      case "deal_code":
        return (
          <Link
            href={`/customer/data/bank/deals?dealCode=${encodeURIComponent(row.deal_code)}`}
            className="font-mono text-xs font-bold text-[#164B34] hover:underline"
          >
            {row.deal_code}
          </Link>
        );
      case "photo_url":
        return row.photo_url ? (
          <div className="flex items-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={row.photo_url}
              alt={row.customer_name}
              className="h-7 w-7 rounded-full border border-[#C6A66C]/60 object-cover"
            />
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
              YES
            </span>
          </div>
        ) : (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
            NO
          </span>
        );
      case "customer_code":
        return (
          <Link
            href={`/customer/data/bank/view/${row.customer_id}`}
            className="font-mono text-xs font-bold text-slate-800 hover:text-[#164B34] hover:underline"
          >
            {row.customer_code}
          </Link>
        );
      case "customer_name":
        return (
          <div>
            <p className="font-semibold text-slate-900">{row.customer_name}</p>
            {row.is_archived === 1 && (
              <span className="inline-block rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                Archived
              </span>
            )}
          </div>
        );
      case "father_husband_name":
        return <span className="text-slate-700">{row.father_husband_name || "—"}</span>;
      case "phone_number":
        return <span className="font-mono text-xs font-medium text-slate-800">{row.phone_number}</span>;
      case "email_id":
        return <span className="text-xs text-slate-700">{row.email_id || "—"}</span>;
      case "gender":
        return <span className="text-xs text-slate-700">{row.gender || "—"}</span>;
      case "date_of_birth":
        return <span className="font-mono text-xs text-slate-700">{formatDate(row.date_of_birth)}</span>;
      case "pan_masked":
        return (
          <span className="font-mono text-xs text-slate-700">
            {rev?.pan || row.pan_masked || "—"}
          </span>
        );
      case "aadhaar_masked":
        return (
          <span className="font-mono text-xs text-slate-700">
            {rev?.aadhaar || row.aadhaar_masked || "—"}
          </span>
        );
      case "complete_address":
        return (
          <span className="line-clamp-2 max-w-[240px] text-xs text-slate-600" title={row.complete_address || ""}>
            {row.complete_address || "—"}
          </span>
        );
      case "phone_number":
        return <span className="font-mono text-xs font-medium text-slate-800">{row.phone_number}</span>;
      case "email_id":
        return <span className="text-xs text-slate-700">{row.email_id || "—"}</span>;
      case "customer_type":
        return (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${row.customer_type === "Buyer"
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-amber-50 text-amber-800 border border-amber-200"
              }`}
          >
            {row.customer_type}
          </span>
        );
      case "deal_type":
        return <span className="text-xs font-semibold text-slate-700">{row.deal_type}</span>;
      case "complete_property_details":
        return (
          <span
            className="line-clamp-2 max-w-[260px] text-xs text-slate-600"
            title={row.complete_property_details}
          >
            {row.complete_property_details || "—"}
          </span>
        );
      case "unit_number":
        return <span className="font-semibold text-slate-800">{row.unit_number}</span>;
      case "project_name":
        return <span className="font-semibold text-[#164B34]">{row.project_name}</span>;
      case "property_type":
        return <span className="text-xs text-slate-700">{row.property_type}</span>;
      case "property_size":
        return <span className="text-xs text-slate-700">{row.property_size || "—"}</span>;
      case "deal_date":
        return <span className="font-mono text-xs text-slate-700">{formatDate(row.deal_date)}</span>;
      case "deal_status":
        return (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge(
              row.deal_status
            )}`}
          >
            {row.deal_status}
          </span>
        );
      case "sales_person_names":
        return (
          <span className="text-xs font-medium text-[#164B34]">
            {row.sales_person_names || "—"}
          </span>
        );
      case "deal_created_at":
        return (
          <span className="font-mono text-[11px] text-slate-600">
            {row.deal_created_at || (row.created_at ? String(row.created_at).slice(0, 16).replace("T", " ") : "—")}
          </span>
        );
      default:
        return "—";
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#164B34]/12 bg-white p-4 shadow-sm">
        <div>
          <h2 className="font-serif text-xl font-bold text-[#164B34]">
            Client Data Bank (23 Columns)
          </h2>
          <p className="text-xs text-slate-500">
            Showing {rows.length} of {total} deal-customer assignments • Masked PII by default
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Toggle */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setViewMode("compact")}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${viewMode === "compact"
                ? "bg-[#164B34] text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Compact View
            </button>
            <button
              type="button"
              onClick={() => setViewMode("full")}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${viewMode === "full"
                ? "bg-[#164B34] text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Complete 18 Columns
            </button>
          </div>

          {/* Column Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnPicker((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Columns3 className="h-3.5 w-3.5" />
              Columns
            </button>
            {showColumnPicker && (
              <div className="absolute right-0 z-30 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Toggle Columns</span>
                  <button
                    type="button"
                    onClick={() => setHiddenCols([])}
                    className="cursor-pointer text-[11px] font-semibold text-[#164B34] hover:underline"
                  >
                    Show All
                  </button>
                </div>
                <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
                  {MASTER_COLUMNS.map((col) => {
                    const checked = !hiddenCols.includes(col.key);
                    return (
                      <label
                        key={col.key}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setHiddenCols((prev) =>
                              prev.includes(col.key)
                                ? prev.filter((k) => k !== col.key)
                                : [...prev, col.key]
                            )
                          }
                          className="accent-[#164B34]"
                        />
                        <span className="truncate text-slate-700">{col.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Filter Sheet Toggle */}
          <button
            type="button"
            onClick={() => setShowFilterSheet((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${showFilterSheet || activeFilterCount > 0
              ? "border-[#164B34] bg-[#164B34]/8 text-[#164B34]"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Excel Filter Sheet
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-[#164B34] px-1.5 py-0.5 text-[10px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          {can("customer_bank.excel.import") && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#C6A66C] bg-[#FBF7EE] px-3 py-2 text-xs font-bold text-[#7A5920] hover:bg-[#F5ECD7]"
            >
              <Upload className="h-3.5 w-3.5" />
              Import .xlsx
            </button>
          )}

          {can("customer_bank.excel.export") && (
            <>
              <button
                type="button"
                onClick={() => handleExportExcel(false, false)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#164B34]/20 bg-white px-3 py-2 text-xs font-semibold text-[#164B34] hover:bg-emerald-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download Filtered (.xlsx)
              </button>
              <button
                type="button"
                onClick={() =>
                  window.open("/api/customer/data/bank/excel/export?template=1", "_blank")
                }
                title="Download blank 18-column Excel template to add new customers offline and import"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#164B34]/20 bg-[#F6F7F2] px-3 py-2 text-xs font-semibold text-[#0C3323] hover:bg-white"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#C6A66C]" />
                Add Template (.xlsx)
              </button>
            </>
          )}

          {can("customer_bank.excel.export_sensitive") && (
            <button
              type="button"
              onClick={() => handleExportExcel(true, false)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              title="Export includes unmasked PAN & Aadhaar (audited)"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Full Unmasked .xlsx
            </button>
          )}

          {can("customer_bank.create") && (
            <Link
              href="/customer/data/bank/add"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#164B34] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Deal & Customer
            </Link>
          )}
        </div>
      </div>

      {/* Quick Search Strip + Excel Filter Sheet Panel */}
      <form
        onSubmit={applyFilters}
        className="rounded-2xl border border-[#164B34]/12 bg-white p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={draftFilters.q}
              onChange={(e) => setDraftFilters((f) => ({ ...f, q: e.target.value }))}
              placeholder="Quick search Deal ID, Customer ID, Name, Phone, Email, Project, Unit..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#164B34] focus:bg-white"
            />
          </div>
          <div className="w-56">
            <SearchableSelect
              options={projectOptions}
              value={draftFilters.projectId}
              onChange={(val) =>
                setDraftFilters((f) => ({ ...f, projectId: val, unitNumber: "All" }))
              }
              placeholder="Project Name"
              searchPlaceholder="Search project..."
            />
          </div>
          <div className="w-48">
            <SearchableSelect
              options={unitOptions}
              value={draftFilters.unitNumber}
              onChange={(val) => setDraftFilters((f) => ({ ...f, unitNumber: val }))}
              placeholder="Unit Number"
              searchPlaceholder="Search unit..."
              disabled={draftFilters.projectId === "All" && projectUnits.length === 0}
            />
          </div>
          <button
            type="submit"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#164B34] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]"
          >
            <Filter className="h-3.5 w-3.5" />
            Apply
          </button>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        {/* Expanded Excel Filter Sheet Controls */}
        {showFilterSheet && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#164B34]">
                Excel Filter Sheet Controls (Multi-Attribute Query)
              </span>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={draftFilters.includeArchived}
                  onChange={(e) =>
                    setDraftFilters((f) => ({ ...f, includeArchived: e.target.checked }))
                  }
                  className="accent-[#164B34]"
                />
                Include Archived Records
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Deal ID (e.g. GR-DID-001)
                </label>
                <input
                  type="text"
                  value={draftFilters.dealCode}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, dealCode: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                  placeholder="GR-DID-..."
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Customer ID (e.g. GR-CUSID-001)
                </label>
                <input
                  type="text"
                  value={draftFilters.customerCode}
                  onChange={(e) =>
                    setDraftFilters((f) => ({ ...f, customerCode: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                  placeholder="GR-CUSID-..."
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={draftFilters.customerName}
                  onChange={(e) =>
                    setDraftFilters((f) => ({ ...f, customerName: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                  placeholder="Filter by name..."
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Customer Type
                </label>
                <select
                  value={draftFilters.customerType}
                  onChange={(e) =>
                    setDraftFilters((f) => ({ ...f, customerType: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                >
                  <option value="All">All Types</option>
                  {(dropdowns.customer_type || []).map((o) => (
                    <option key={o.id} value={o.option_value}>
                      {o.option_label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Deal Type
                </label>
                <select
                  value={draftFilters.dealType}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, dealType: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                >
                  <option value="All">All Deal Types</option>
                  {(dropdowns.deal_type || []).map((o) => (
                    <option key={o.id} value={o.option_value}>
                      {o.option_label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Property Type
                </label>
                <select
                  value={draftFilters.propertyType}
                  onChange={(e) =>
                    setDraftFilters((f) => ({ ...f, propertyType: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                >
                  <option value="All">All Property Types</option>
                  {(dropdowns.property_type || []).map((o) => (
                    <option key={o.id} value={o.option_value}>
                      {o.option_label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Deal Status
                </label>
                <select
                  value={draftFilters.dealStatus}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, dealStatus: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                >
                  <option value="All">All Statuses</option>
                  {(dropdowns.deal_status || []).map((o) => (
                    <option key={o.id} value={o.option_value}>
                      {o.option_label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">Phone</label>
                <input
                  type="text"
                  value={draftFilters.phone}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                  placeholder="Phone number..."
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">Email</label>
                <input
                  type="text"
                  value={draftFilters.email}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                  placeholder="Email..."
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  ATS Date From
                </label>
                <input
                  type="date"
                  value={draftFilters.dateFrom}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  ATS Date To
                </label>
                <input
                  type="date"
                  value={draftFilters.dateTo}
                  onChange={(e) => setDraftFilters((f) => ({ ...f, dateTo: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Size Min
                  </label>
                  <input
                    type="number"
                    value={draftFilters.sizeMin}
                    onChange={(e) => setDraftFilters((f) => ({ ...f, sizeMin: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                    placeholder="e.g. 500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Size Max
                  </label>
                  <input
                    type="number"
                    value={draftFilters.sizeMax}
                    onChange={(e) => setDraftFilters((f) => ({ ...f, sizeMax: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#164B34]"
                    placeholder="e.g. 5000"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </form>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C6A66C]/40 bg-[#FBF7EE] px-4 py-3 text-xs">
          <span className="font-bold text-[#7A5920]">
            {selectedIds.length} row(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {can("customer_bank.excel.export") && (
              <button
                type="button"
                onClick={() => handleExportExcel(false, true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#164B34] px-3 py-1.5 font-semibold text-white hover:bg-[#0C3323]"
              >
                <Download className="h-3.5 w-3.5" />
                Export Selected (.xlsx)
              </button>
            )}
            {can("customer_bank.archive") && (
              <>
                <button
                  type="button"
                  onClick={() => handleBulkArchive(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-50"
                >
                  <Archive className="h-3.5 w-3.5" />
                  Archive Selected
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkArchive(false)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50"
                >
                  Restore Selected
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="cursor-pointer rounded-xl px-2 py-1.5 font-semibold text-slate-600 hover:bg-white"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Desktop 18-Column Sticky Table */}
      <div className="hidden md:block overflow-hidden rounded-2xl border border-[#164B34]/12 bg-white shadow-sm">
        <div className="max-h-[65vh] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-20 bg-[#164B34] text-white">
              <tr>
                <th className="sticky left-0 z-30 w-10 bg-[#164B34] px-3 py-3">
                  <input
                    type="checkbox"
                    checked={rows.length > 0 && selectedIds.length === rows.length}
                    onChange={toggleSelectAll}
                    className="accent-[#C6A66C]"
                  />
                </th>
                {visibleColumns.map((col) => (
                  <th
                    key={col.key}
                    style={{ minWidth: col.minWidth }}
                    onClick={() => toggleSort(col.sortKey)}
                    className={`whitespace-nowrap px-3 py-3 text-[11px] font-bold uppercase tracking-wider text-[#F4E6C3] ${col.sortKey ? "cursor-pointer hover:bg-[#0C3323]" : ""
                      }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {col.label}
                      {col.sortKey && sortBy === col.sortKey && (
                        <span>{sortDir === "asc" ? "↑" : "↓"}</span>
                      )}
                    </span>
                  </th>
                ))}
                <th className="sticky right-0 z-30 bg-[#0C3323] px-3 py-3 text-right text-[11px] font-bold uppercase tracking-wider text-[#F4E6C3]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 2}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-[#164B34]" />
                    Loading Customer Data Bank...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 2}
                    className="py-14 text-center text-sm text-slate-500"
                  >
                    <FileSpreadsheet className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    No records match the current filters.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const isRevealed = Boolean(revealedSensitive[row.customer_id]);
                  return (
                    <tr
                      key={row.deal_customer_id}
                      className={`group transition hover:bg-emerald-50/40 ${row.is_archived ? "opacity-60 bg-slate-50" : "bg-white"
                        }`}
                    >
                      <td className="sticky left-0 z-10 bg-inherit px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(row.deal_customer_id)}
                          onChange={() => toggleSelectRow(row.deal_customer_id)}
                          className="accent-[#164B34]"
                        />
                      </td>
                      {visibleColumns.map((col) => (
                        <td key={col.key} className="px-3 py-2.5 align-top">
                          {renderCell(row, col.key)}
                        </td>
                      ))}
                      <td className="sticky right-0 z-10 border-l border-slate-100 bg-inherit px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {can("customer_bank.sensitive.view") && (
                            <button
                              type="button"
                              onClick={() => handleRevealSensitive(row.customer_id)}
                              disabled={revealingCustomerId === row.customer_id}
                              title={isRevealed ? "Hide PAN/Aadhaar" : "Reveal PAN/Aadhaar (Audited)"}
                              className={`cursor-pointer rounded-lg p-1.5 transition ${isRevealed
                                ? "bg-amber-100 text-amber-800"
                                : "text-slate-500 hover:bg-slate-100 hover:text-[#164B34]"
                                }`}
                            >
                              {isRevealed ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <ShieldAlert className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                          <Link
                            href={`/customer/data/bank/view/${row.customer_id}`}
                            title="View Complete Profile"
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#164B34]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Link>
                          <a
                            href={`/api/customer/data/bank/customers/${row.customer_id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            title="Download Customer 360 PDF"
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-emerald-50 hover:text-[#164B34]"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </a>
                          {can("customer_bank.edit") && (
                            <Link
                              href={`/customer/data/bank/edit/${row.customer_id}`}
                              title="Edit Customer"
                              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#164B34]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Link>
                          )}
                          {can("customer_bank.archive") && (
                            <button
                              type="button"
                              onClick={() => handleArchiveSingle(row)}
                              title={row.is_archived ? "Restore Customer" : "Archive Customer"}
                              className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <Archive className="h-3.5 w-3.5" />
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

      {/* Mobile Card View */}
      <div className="space-y-3 md:hidden">
        {rows.map((row) => (
          <div
            key={row.deal_customer_id}
            className="rounded-2xl border border-[#164B34]/12 bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-bold text-[#164B34]">{row.deal_code}</span>
                <span className="mx-1.5 text-slate-300">•</span>
                <span className="font-mono text-xs font-semibold text-slate-600">
                  {row.customer_code}
                </span>
                <h3 className="mt-1 font-serif text-base font-bold text-slate-900">
                  {row.customer_name}
                </h3>
              </div>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadge(
                  row.deal_status
                )}`}
              >
                {row.deal_status}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
              <div>
                <span className="text-slate-400">Role:</span> {row.customer_type} ({row.deal_type})
              </div>
              <div>
                <span className="text-slate-400">Phone:</span> {row.phone_number}
              </div>
              <div>
                <span className="text-slate-400">Project:</span> {row.project_name}
              </div>
              <div>
                <span className="text-slate-400">Unit:</span> {row.unit_number}
              </div>
              <div>
                <span className="text-slate-400">Size:</span> {row.property_size || "—"}
              </div>
              <div>
                <span className="text-slate-400">ATS Date:</span> {formatDate(row.deal_date)}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
              <Link
                href={`/customer/data/bank/view/${row.customer_id}`}
                className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                View
              </Link>
              <a
                href={`/api/customer/data/bank/customers/${row.customer_id}/pdf`}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-[#164B34]"
              >
                PDF
              </a>
              {can("customer_bank.edit") && (
                <Link
                  href={`/customer/data/bank/edit/${row.customer_id}`}
                  className="rounded-lg bg-[#164B34] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Edit
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Pagination Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#164B34]/12 bg-white px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-slate-600">
          <span>Rows per page:</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold"
          >
            {[10, 25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <span className="ml-2">
            Page <b>{page}</b> of <b>{totalPages}</b> ({total} total)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Excel Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#164B34] px-6 py-4 text-white">
              <div>
                <h3 className="font-serif text-lg font-bold">
                  Import Customer Data Bank Workbook (.xlsx)
                </h3>
                <p className="text-xs text-[#F4E6C3]/85">
                  Reads the 18-column Master Data sheet, validates PAN/Aadhaar/Phone/Enums, and
                  previews before transactional commit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setImportOpen(false);
                  setImportPreview(null);
                  setImportFile(null);
                }}
                className="cursor-pointer rounded-lg p-1.5 text-white/80 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <div className="rounded-2xl border-2 border-dashed border-[#164B34]/25 bg-[#F7FAF7] p-6 text-center">
                <Upload className="mx-auto mb-2 h-8 w-8 text-[#164B34]" />
                <p className="text-sm font-semibold text-slate-800">
                  Select an Excel workbook (.xlsx) matching the Master Data format
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Header row auto-detected. Legacy labels such as BYUER or DEAR TYPE are normalized
                  automatically.
                </p>
                <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#164B34] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]">
                  <input
                    type="file"
                    accept=".xlsx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportPreview(f);
                    }}
                  />
                  {importFile ? `Selected: ${importFile.name}` : "Choose .xlsx File"}
                </label>
              </div>

              {importBusy && (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-[#164B34]">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Processing Excel workbook...
                </div>
              )}

              {importPreview && !importBusy && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-semibold text-slate-500">Sheet / Header Row</p>
                      <p className="mt-1 text-sm font-bold text-slate-900">
                        {importPreview.sheetName} (Row {importPreview.headerRow})
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-semibold text-slate-500">Total Rows</p>
                      <p className="mt-1 text-sm font-bold text-slate-900">
                        {importPreview.totalRows}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <p className="text-[11px] font-semibold text-emerald-700">Valid Rows</p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                        <CheckCircle2 className="h-4 w-4" />
                        {importPreview.validCount}
                      </p>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                      <p className="text-[11px] font-semibold text-rose-700">Invalid Rows</p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-rose-900">
                        <AlertTriangle className="h-4 w-4" />
                        {importPreview.errorCount}
                      </p>
                    </div>
                  </div>

                  {importPreview.rows.some((r) => r.errors.length > 0 || r.warnings.length > 0) && (
                    <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                      <span>
                        Some rows have validation errors or warnings. Invalid rows are skipped on
                        commit.
                      </span>
                      <button
                        type="button"
                        onClick={downloadErrorReportCsv}
                        className="cursor-pointer font-bold underline"
                      >
                        Download Error Report (.csv)
                      </button>
                    </div>
                  )}

                  <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700">
                        <tr>
                          <th className="px-3 py-2">Row</th>
                          <th className="px-3 py-2">Deal ID</th>
                          <th className="px-3 py-2">Customer</th>
                          <th className="px-3 py-2">Project / Unit</th>
                          <th className="px-3 py-2">Type / Status</th>
                          <th className="px-3 py-2">Validation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {importPreview.rows.map((r) => (
                          <tr
                            key={r.rowNumber}
                            className={r.errors.length > 0 ? "bg-rose-50/70" : "bg-white"}
                          >
                            <td className="px-3 py-2 font-mono">{r.rowNumber}</td>
                            <td className="px-3 py-2 font-mono">
                              {r.deal_code || <span className="text-slate-400">Auto</span>}
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900">
                                {r.customer_name || "—"}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {r.phone_number || "No phone"} • {r.customer_code || "Auto ID"}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <div>{r.project_name || "—"}</div>
                              <div className="text-[11px] text-slate-500">
                                Unit {r.unit_number || "—"} • {r.property_type}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <div>
                                {r.customer_type || "—"} / {r.deal_type}
                              </div>
                              <div className="text-[11px] text-slate-500">{r.deal_status}</div>
                            </td>
                            <td className="px-3 py-2">
                              {r.errors.length === 0 && r.warnings.length === 0 && (
                                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  Ready
                                </span>
                              )}
                              {r.errors.map((err, i) => (
                                <div key={i} className="text-[11px] font-semibold text-rose-700">
                                  • {err}
                                </div>
                              ))}
                              {r.warnings.map((warn, i) => (
                                <div key={i} className="text-[11px] text-amber-700">
                                  • {warn}
                                </div>
                              ))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => {
                  setImportOpen(false);
                  setImportPreview(null);
                  setImportFile(null);
                }}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!importPreview || importPreview.validCount === 0 || importBusy}
                onClick={handleImportCommit}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#164B34] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0C3323] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                Commit {importPreview?.validCount || 0} Valid Row(s)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CustomerDataBankCustomersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500">
          Loading Master Customer Data Bank...
        </div>
      }
    >
      <CustomersMasterContent />
    </Suspense>
  );
}
