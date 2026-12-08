import ExcelJS from "exceljs";
import { query } from "@/lib/db";

export type SalesView = "monthly" | "annual" | "yearly" | "salesperson" | "client" | "project";

export const SALES_VIEWS: SalesView[] = [
  "monthly",
  "annual",
  "yearly",
  "salesperson",
  "client",
  "project",
];

export function parseSalesView(raw: string | null | undefined): SalesView {
  return (SALES_VIEWS as string[]).includes(String(raw)) ? (raw as SalesView) : "monthly";
}

export interface PersonRef {
  id: number;
  code: string;
  name: string;
  phone: string;
}

export interface SalesDeal {
  id: number;
  code: string;
  date: string; // YYYY-MM-DD (ATS date, falls back to creation date)
  project_id: number;
  project_name: string;
  unit_number: string;
  property_type: string;
  size: string;
  deal_type: string;
  deal_status: string;
  buyers: PersonRef[];
  sellers: PersonRef[];
  salesPersons: PersonRef[];
}

export interface SalesFilters {
  dateFrom?: string;
  dateTo?: string;
  year?: string;
  projectId?: number;
  salesPersonId?: number;
  dealType?: string;
  dealStatus?: string;
}

export interface AggRow {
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

interface Acc extends AggRow {
  dealSet: Set<number>;
  clientSet: Set<number>;
  spSet: Set<number>;
  unitSet: Set<string>;
}

const EFF_DATE_SQL = `COALESCE(NULLIF(d.deal_date, '0000-00-00'), DATE(d.created_at))`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function loadAllSalesDeals(): Promise<SalesDeal[]> {
  const [deals, parts, sps] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT d.id, d.deal_code, DATE_FORMAT(${EFF_DATE_SQL}, '%Y-%m-%d') AS eff_date,
              d.project_id, d.project_name_snapshot, d.unit_number_snapshot, d.property_type,
              d.property_size_display, d.property_size_unit, d.deal_type, d.deal_status
       FROM customer_bank_deals d
       WHERE d.is_archived = 0
       ORDER BY ${EFF_DATE_SQL} DESC, d.id DESC`
    ),
    query<Record<string, unknown>>(
      `SELECT dc.deal_id, dc.customer_type, c.id, c.customer_code, c.customer_name, c.phone_number
       FROM customer_bank_deal_customers dc
       JOIN customer_bank_deals d ON d.id = dc.deal_id
       JOIN customer_bank_customers c ON c.id = dc.customer_id
       WHERE dc.is_archived = 0 AND d.is_archived = 0
       ORDER BY dc.sort_order ASC, dc.id ASC`
    ),
    query<Record<string, unknown>>(
      `SELECT dsp.deal_id, sp.id, sp.sales_person_code, sp.name, sp.phone_number
       FROM customer_bank_deal_sales_persons dsp
       JOIN customer_bank_deals d ON d.id = dsp.deal_id
       JOIN customer_bank_sales_persons sp ON sp.id = dsp.sales_person_id
       WHERE d.is_archived = 0
       ORDER BY dsp.sort_order ASC, dsp.id ASC`
    ),
  ]);

  const byId = new Map<number, SalesDeal>();
  const result: SalesDeal[] = deals.map((r) => {
    const deal: SalesDeal = {
      id: Number(r.id),
      code: String(r.deal_code),
      date: String(r.eff_date || ""),
      project_id: Number(r.project_id),
      project_name: String(r.project_name_snapshot || ""),
      unit_number: String(r.unit_number_snapshot || ""),
      property_type: String(r.property_type || ""),
      size: r.property_size_display
        ? `${r.property_size_display} ${r.property_size_unit || ""}`.trim()
        : "",
      deal_type: String(r.deal_type || ""),
      deal_status: String(r.deal_status || ""),
      buyers: [],
      sellers: [],
      salesPersons: [],
    };
    byId.set(deal.id, deal);
    return deal;
  });

  for (const p of parts) {
    const deal = byId.get(Number(p.deal_id));
    if (!deal) continue;
    const ref: PersonRef = {
      id: Number(p.id),
      code: String(p.customer_code),
      name: String(p.customer_name),
      phone: String(p.phone_number || ""),
    };
    if (String(p.customer_type) === "Seller") deal.sellers.push(ref);
    else deal.buyers.push(ref);
  }
  for (const s of sps) {
    const deal = byId.get(Number(s.deal_id));
    if (!deal) continue;
    deal.salesPersons.push({
      id: Number(s.id),
      code: String(s.sales_person_code),
      name: String(s.name),
      phone: String(s.phone_number || ""),
    });
  }
  return result;
}

export function filterSalesDeals(deals: SalesDeal[], f: SalesFilters): SalesDeal[] {
  return deals.filter((d) => {
    if (f.dateFrom && d.date < f.dateFrom) return false;
    if (f.dateTo && d.date > f.dateTo) return false;
    if (f.year && f.year !== "All" && !d.date.startsWith(`${f.year}-`)) return false;
    if (f.projectId && d.project_id !== f.projectId) return false;
    if (f.salesPersonId && !d.salesPersons.some((s) => s.id === f.salesPersonId)) return false;
    if (f.dealType && f.dealType !== "All" && d.deal_type !== f.dealType) return false;
    if (f.dealStatus && f.dealStatus !== "All" && d.deal_status !== f.dealStatus) return false;
    return true;
  });
}

export function parseSalesFilters(sp: URLSearchParams): SalesFilters {
  const isDate = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const num = (v: string | null) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : undefined;
  };
  const text = (v: string | null) => (v && v !== "All" ? v : undefined);
  return {
    dateFrom: isDate(sp.get("dateFrom")),
    dateTo: isDate(sp.get("dateTo")),
    year: text(sp.get("year")),
    projectId: num(sp.get("projectId")),
    salesPersonId: num(sp.get("salesPersonId")),
    dealType: text(sp.get("dealType")),
    dealStatus: text(sp.get("dealStatus")),
  };
}

function newAcc(key: string, label: string, sublabel = ""): Acc {
  return {
    key,
    label,
    sublabel,
    deals: 0,
    fresh: 0,
    resale: 0,
    inProgress: 0,
    underTransfer: 0,
    completed: 0,
    buyers: 0,
    sellers: 0,
    uniqueClients: 0,
    salesPersonsCount: 0,
    units: 0,
    lastDealDate: null,
    dealSet: new Set<number>(),
    clientSet: new Set<number>(),
    spSet: new Set<number>(),
    unitSet: new Set<string>(),
  };
}

function addDeal(acc: Acc, d: SalesDeal, countParticipants: boolean): boolean {
  if (acc.dealSet.has(d.id)) return false;
  acc.dealSet.add(d.id);
  acc.deals++;
  if (d.deal_type === "Fresh") acc.fresh++;
  else if (d.deal_type === "Resale") acc.resale++;
  if (d.deal_status === "Completed") acc.completed++;
  else if (d.deal_status === "Under Transfer") acc.underTransfer++;
  else acc.inProgress++;
  if (countParticipants) {
    acc.buyers += d.buyers.length;
    acc.sellers += d.sellers.length;
  }
  d.buyers.forEach((c) => acc.clientSet.add(c.id));
  d.sellers.forEach((c) => acc.clientSet.add(c.id));
  d.salesPersons.forEach((s) => acc.spSet.add(s.id));
  acc.unitSet.add(`${d.project_id}|${d.unit_number}`);
  if (d.date && (!acc.lastDealDate || d.date > acc.lastDealDate)) acc.lastDealDate = d.date;
  return true;
}

function finalize(acc: Acc): AggRow {
  return {
    key: acc.key,
    label: acc.label,
    sublabel: acc.sublabel,
    deals: acc.deals,
    fresh: acc.fresh,
    resale: acc.resale,
    inProgress: acc.inProgress,
    underTransfer: acc.underTransfer,
    completed: acc.completed,
    buyers: acc.buyers,
    sellers: acc.sellers,
    uniqueClients: acc.clientSet.size,
    salesPersonsCount: acc.spSet.size,
    units: acc.unitSet.size,
    lastDealDate: acc.lastDealDate,
  };
}

export function financialYearOf(date: string): { key: string; label: string } {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return { key: String(start), label: `FY ${start}-${String((start + 1) % 100).padStart(2, "0")}` };
}

export function monthLabelOf(date: string): { key: string; label: string } {
  const key = date.slice(0, 7);
  const m = Number(date.slice(5, 7));
  return { key, label: `${MONTHS[m - 1] || "?"} ${date.slice(0, 4)}` };
}

export function aggregateSalesDeals(deals: SalesDeal[], view: SalesView): AggRow[] {
  const map = new Map<string, Acc>();
  const get = (key: string, label: string, sub = "") => {
    let acc = map.get(key);
    if (!acc) {
      acc = newAcc(key, label, sub);
      map.set(key, acc);
    }
    return acc;
  };

  for (const d of deals) {
    if (view === "monthly") {
      const m = monthLabelOf(d.date);
      addDeal(get(m.key, m.label), d, true);
    } else if (view === "annual") {
      const fy = financialYearOf(d.date);
      addDeal(get(fy.key, fy.label, "Apr - Mar"), d, true);
    } else if (view === "yearly") {
      const y = d.date.slice(0, 4);
      addDeal(get(y, y, "Jan - Dec"), d, true);
    } else if (view === "project") {
      addDeal(get(String(d.project_id), d.project_name || "Unknown Project"), d, true);
    } else if (view === "salesperson") {
      if (d.salesPersons.length === 0) {
        addDeal(get("none", "Unassigned", "No sales person linked"), d, true);
      } else {
        for (const s of d.salesPersons) {
          addDeal(get(String(s.id), s.name, s.code), d, true);
        }
      }
    } else if (view === "client") {
      const seen = new Set<number>();
      const handle = (c: PersonRef, role: "buyer" | "seller") => {
        const acc = get(String(c.id), c.name, `${c.code} | ${c.phone}`);
        addDeal(acc, d, false);
        const marker = c.id * 2 + (role === "buyer" ? 0 : 1);
        if (!seen.has(marker)) {
          seen.add(marker);
          if (role === "buyer") acc.buyers++;
          else acc.sellers++;
        }
      };
      d.buyers.forEach((c) => handle(c, "buyer"));
      d.sellers.forEach((c) => handle(c, "seller"));
    }
  }

  const rows = Array.from(map.values()).map(finalize);
  if (view === "monthly" || view === "annual" || view === "yearly") {
    rows.sort((a, b) => (a.key < b.key ? 1 : -1));
  } else {
    rows.sort((a, b) => b.deals - a.deals || a.label.localeCompare(b.label));
  }
  return rows;
}

export function totalsForSalesDeals(deals: SalesDeal[]): AggRow {
  const acc = newAcc("total", "TOTAL");
  deals.forEach((d) => addDeal(acc, d, true));
  return finalize(acc);
}

export function collectSalesYears(deals: SalesDeal[]): string[] {
  return Array.from(new Set(deals.map((d) => d.date.slice(0, 4)).filter(Boolean)))
    .sort()
    .reverse();
}

// ---------------------------------------------------------------------------------------------
// Excel helpers
// ---------------------------------------------------------------------------------------------

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164B34" } };
const TITLE_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0C3323" } };

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 30;
  row.eachCell((cell) => {
    cell.font = { bold: true, size: 10.5, color: { argb: "FFE0C796" } };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FFC6A66C" } },
      bottom: { style: "medium", color: { argb: "FFC6A66C" } },
    };
  });
}

function addTitle(ws: ExcelJS.Worksheet, text: string, lastCol: number) {
  ws.mergeCells(1, 1, 1, lastCol);
  const cell = ws.getCell(1, 1);
  cell.value = text;
  cell.font = { bold: true, size: 14, color: { argb: "FFE0C796" } };
  cell.fill = TITLE_FILL;
  cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 30;
}

export function addSalesRegisterDetailSheet(wb: ExcelJS.Workbook, deals: SalesDeal[]) {
  const ws = wb.addWorksheet("SALES REGISTER");
  const headers = [
    "SR NO",
    "DEAL ID",
    "DEAL DATE",
    "MONTH",
    "FINANCIAL YEAR",
    "YEAR",
    "PROJECT NAME",
    "UNIT NO",
    "PROPERTY TYPE",
    "SIZE",
    "DEAL TYPE",
    "DEAL STATUS",
    "BUYER(S)",
    "SELLER(S)",
    "SALES PERSON(S)",
  ];
  const widths = [8, 16, 14, 14, 16, 8, 26, 14, 18, 16, 12, 18, 36, 36, 34];
  addTitle(ws, "GROWTH REALTECH - SALES REGISTER (DEAL WISE)", headers.length);
  ws.getRow(2).height = 8;
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const hr = ws.getRow(3);
  headers.forEach((h, i) => (hr.getCell(i + 1).value = h));
  styleHeaderRow(hr);
  ws.views = [{ state: "frozen", ySplit: 3 }];
  ws.autoFilter = { from: "A3", to: "O3" };

  const people = (list: PersonRef[]) => list.map((p) => `${p.code} - ${p.name}`).join(", ");
  deals.forEach((d, idx) => {
    const row = ws.getRow(4 + idx);
    row.values = [
      idx + 1,
      d.code,
      d.date,
      monthLabelOf(d.date).label,
      financialYearOf(d.date).label,
      d.date.slice(0, 4),
      d.project_name,
      d.unit_number,
      d.property_type,
      d.size,
      d.deal_type,
      d.deal_status,
      people(d.buyers),
      people(d.sellers),
      people(d.salesPersons),
    ];
    row.eachCell((cell) => {
      cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
      cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8E3" } } };
      if (idx % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F7F2" } };
    });
  });
}

const VIEW_TITLES: Record<SalesView, { sheet: string; first: string; second: string }> = {
  monthly: { sheet: "MONTHLY", first: "MONTH", second: "PERIOD" },
  annual: { sheet: "ANNUAL (FY)", first: "FINANCIAL YEAR", second: "PERIOD" },
  yearly: { sheet: "YEAR WISE", first: "YEAR", second: "PERIOD" },
  salesperson: { sheet: "SALES PERSON WISE", first: "SALES PERSON", second: "CODE" },
  client: { sheet: "CLIENT WISE", first: "CLIENT", second: "CODE | PHONE" },
  project: { sheet: "PROJECT WISE", first: "PROJECT", second: "-" },
};

export function addSalesSummarySheet(
  wb: ExcelJS.Workbook,
  deals: SalesDeal[],
  view: SalesView
) {
  const meta = VIEW_TITLES[view];
  const ws = wb.addWorksheet(meta.sheet);
  const headers = [
    meta.first,
    meta.second,
    "TOTAL DEALS",
    "FRESH",
    "RESALE",
    "IN PROGRESS",
    "UNDER TRANSFER",
    "COMPLETED",
    "BUYERS",
    "SELLERS",
    "UNIQUE CLIENTS",
    "SALES PERSONS",
    "UNITS",
    "LAST DEAL DATE",
  ];
  addTitle(ws, `GROWTH REALTECH - SALES REGISTER - ${meta.sheet}`, headers.length);
  ws.getRow(2).height = 8;
  [28, 26, 12, 10, 10, 13, 15, 12, 10, 10, 14, 14, 10, 16].forEach(
    (w, i) => (ws.getColumn(i + 1).width = w)
  );
  const hr = ws.getRow(3);
  headers.forEach((h, i) => (hr.getCell(i + 1).value = h));
  styleHeaderRow(hr);
  ws.views = [{ state: "frozen", ySplit: 3 }];

  const toValues = (r: AggRow) => [
    r.label,
    r.sublabel,
    r.deals,
    r.fresh,
    r.resale,
    r.inProgress,
    r.underTransfer,
    r.completed,
    r.buyers,
    r.sellers,
    r.uniqueClients,
    r.salesPersonsCount,
    r.units,
    r.lastDealDate || "",
  ];

  const rows = aggregateSalesDeals(deals, view);
  rows.forEach((r, idx) => {
    const row = ws.getRow(4 + idx);
    row.values = toValues(r);
    row.eachCell((cell) => {
      cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8E3" } } };
      if (idx % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F7F2" } };
    });
  });

  const totalRow = ws.getRow(4 + rows.length);
  totalRow.values = toValues(totalsForSalesDeals(deals));
  totalRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF0C3323" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0C796" } };
  });
}

export function addAllSalesSummarySheets(wb: ExcelJS.Workbook, deals: SalesDeal[]) {
  SALES_VIEWS.forEach((v) => addSalesSummarySheet(wb, deals, v));
}
