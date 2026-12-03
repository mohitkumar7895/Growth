import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { requireCustomerBankUser } from "@/lib/auth";
import {
  isValidPan,
  maskAadhaar,
  maskPan,
  normalizeAadhaar,
  normalizePan,
} from "@/lib/crypto";
import {
  allocateSequenceCode,
  bumpSequencePastCode,
  ensureCustomerBankSchema,
  logCustomerBankAudit,
  normalizeProjectName,
  packSensitiveIds,
  parseSizeParts,
  withTransaction,
} from "@/lib/customerBankDb";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ParsedExcelRow {
  rowNumber: number;
  deal_code: string;
  customer_code: string;
  customer_name: string;
  father_husband_name: string;
  gender: string;
  date_of_birth: string;
  pan_raw: string;
  pan_masked: string;
  aadhaar_raw: string;
  aadhaar_masked: string;
  complete_address: string;
  phone_number: string;
  email_id: string;
  customer_type: "Buyer" | "Seller" | "";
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

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val).trim();
  }
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === "object") {
    const obj = val as unknown as Record<string, unknown>;
    if (obj.result !== undefined) return cellToString(obj.result as ExcelJS.CellValue);
    if (typeof obj.text === "string") return obj.text.trim();
    if (Array.isArray(obj.richText)) {
      return (obj.richText as Array<{ text?: string }>).map((t) => t.text || "").join("").trim();
    }
    if (typeof obj.hyperlink === "string") {
      return obj.hyperlink.replace(/^mailto:/i, "").trim();
    }
  }
  return String(val).trim();
}

function cellToIsoDate(val: ExcelJS.CellValue): string {
  if (!val) return "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(val);
  }
  const s = cellToString(val);
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return "";
}

function normalizeHeaderText(h: string): string {
  return h
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function matchColumnKey(normHeader: string): keyof ParsedExcelRow | null {
  if (normHeader.startsWith("DEAL ID")) return "deal_code";
  if (normHeader.startsWith("CUSTOMER ID") || normHeader.startsWith("CLIENT ID")) return "customer_code";
  if (normHeader.startsWith("CUSTOMER NAME") || normHeader.startsWith("CLIENT NAME")) return "customer_name";
  if (normHeader.includes("FATHER") || normHeader.includes("HUSBAND")) return "father_husband_name";
  if (normHeader === "GENDER" || normHeader.startsWith("GENDER")) return "gender";
  if (normHeader === "DOB" || normHeader.includes("DATE OF BIRTH")) return "date_of_birth";
  if (normHeader.startsWith("PAN")) return "pan_raw";
  if (normHeader.includes("AADHAAR") || normHeader.includes("ADHAAR")) return "aadhaar_raw";
  if (normHeader.includes("ADDRESS")) return "complete_address";
  if (normHeader.includes("PHONE")) return "phone_number";
  if (normHeader.includes("EMAIL")) return "email_id";
  // Correct BYUER typo cleanly while mapping original column
  if (normHeader.startsWith("CUSTOMER TYPE") || normHeader.includes("BYUER")) return "customer_type";
  // Correct DEAR TYPE typo cleanly while mapping original column
  if (normHeader.startsWith("DEAL TYPE") || normHeader.startsWith("DEAR TYPE")) return "deal_type";
  if (normHeader.includes("COMPLETE PROPERTY DETAILS") || normHeader.includes("PROPERTY DETAILS")) {
    return "complete_property_details";
  }
  if (normHeader.startsWith("UNIT")) return "unit_number";
  if (normHeader.startsWith("PROJECT NAME")) return "project_name";
  if (normHeader.startsWith("PROPERTY TYPE")) return "property_type";
  if (normHeader.startsWith("SIZE") || normHeader.startsWith("PROPERTY SIZE")) return "property_size";
  if (normHeader.includes("DEAL DATE") || normHeader.includes("ATS")) return "deal_date";
  if (normHeader.startsWith("DEAL STATUS")) return "deal_status";
  return null;
}

function normalizeCustomerType(raw: string): "Buyer" | "Seller" | "" {
  const up = raw.trim().toUpperCase();
  if (up === "BUYER" || up === "BYUER") return "Buyer";
  if (up === "SELLER") return "Seller";
  return "";
}

function normalizeDealType(raw: string): string {
  const up = raw.trim().toUpperCase();
  if (up === "RESALE") return "Resale";
  if (up === "FRESH") return "Fresh";
  return raw.trim();
}

function normalizeDealStatus(raw: string): string {
  const up = raw.trim().toUpperCase();
  if (up === "UNDER TRANSFER") return "Under Transfer";
  if (up === "COMPLETED") return "Completed";
  if (up === "IN PROGRESS") return "In Progress";
  return raw.trim() || "In Progress";
}

function normalizePropertyType(raw: string): string {
  const up = raw.trim().toUpperCase();
  const map: Record<string, string> = {
    FLAT: "Flat",
    SHOP: "Shop",
    STUDIO: "Studio",
    OFFICE: "Office",
    "OFFICE SUIT": "Office Suit",
    "OFFICE SUITE": "Office Suit",
    LAND: "Land",
    PLOT: "Plot",
  };
  return map[up] || raw.trim();
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.excel.import");
    await ensureCustomerBankSchema();

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const mode = String(formData.get("mode") || "preview").toLowerCase();

    if (!file) {
      return NextResponse.json({ error: "Please upload an .xlsx Excel file." }, { status: 400 });
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      return NextResponse.json(
        { error: "Only .xlsx Excel workbooks are supported." },
        { status: 400 }
      );
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "Excel file must be 10 MB or smaller." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);

    // Explicitly choose 'Master Data' sheet and never use 'Filter' derived reporting sheet as source
    const masterSheet =
      wb.worksheets.find((w) => w.name.trim().toLowerCase() === "master data") ||
      wb.worksheets.find((w) => w.name.trim().toLowerCase() !== "filter");

    if (!masterSheet) {
      return NextResponse.json(
        { error: "Could not locate a 'Master Data' sheet inside the uploaded workbook." },
        { status: 400 }
      );
    }

    // Scan first 15 rows to locate the actual 18-column header row (ignoring decorative titles & blank rows)
    let headerRowNum = -1;
    const colMap = new Map<number, keyof ParsedExcelRow>();

    for (let r = 1; r <= Math.min(15, masterSheet.rowCount); r++) {
      const row = masterSheet.getRow(r);
      const tempMap = new Map<number, keyof ParsedExcelRow>();
      for (let c = 1; c <= masterSheet.columnCount; c++) {
        const text = normalizeHeaderText(cellToString(row.getCell(c).value));
        if (!text) continue;
        const key = matchColumnKey(text);
        if (key) tempMap.set(c, key);
      }
      const mappedKeys = new Set(tempMap.values());
      if (mappedKeys.has("customer_name") && (mappedKeys.has("deal_code") || mappedKeys.has("project_name"))) {
        headerRowNum = r;
        for (const [colIdx, k] of tempMap.entries()) colMap.set(colIdx, k);
        break;
      }
    }

    if (headerRowNum === -1 || colMap.size < 6) {
      return NextResponse.json(
        {
          error:
            "Header row could not be detected. Ensure the 'Master Data' sheet contains the 18 Growth Realtech columns.",
        },
        { status: 400 }
      );
    }

    const parsedRows: ParsedExcelRow[] = [];
    // Track shared deal snapshots within the file to detect conflicting shared property details
    const dealSharedSnapshot = new Map<
      string,
      { project: string; unit: string; dealType: string; propType: string; size: string }
    >();
    const seenDealCustomerPairs = new Set<string>();

    for (let r = headerRowNum + 1; r <= masterSheet.rowCount; r++) {
      const row = masterSheet.getRow(r);
      const record: ParsedExcelRow = {
        rowNumber: r,
        deal_code: "",
        customer_code: "",
        customer_name: "",
        father_husband_name: "",
        gender: "",
        date_of_birth: "",
        pan_raw: "",
        pan_masked: "",
        aadhaar_raw: "",
        aadhaar_masked: "",
        complete_address: "",
        phone_number: "",
        email_id: "",
        customer_type: "",
        deal_type: "",
        complete_property_details: "",
        unit_number: "",
        project_name: "",
        property_type: "",
        property_size: "",
        deal_date: "",
        deal_status: "",
        errors: [],
        warnings: [],
      };

      let hasAnyValue = false;
      for (const [colIdx, key] of colMap.entries()) {
        const cellVal = row.getCell(colIdx).value;
        if (key === "deal_date" || key === "date_of_birth") {
          const iso = cellToIsoDate(cellVal);
          (record as unknown as Record<string, unknown>)[key] = iso;
          if (iso) hasAnyValue = true;
        } else {
          const text = cellToString(cellVal);
          if (text) hasAnyValue = true;
          (record as unknown as Record<string, unknown>)[key] = text;
        }
      }

      if (!hasAnyValue) continue;

      // Normalize dropdown values
      record.customer_type = normalizeCustomerType(record.customer_type);
      record.deal_type = normalizeDealType(record.deal_type);
      record.deal_status = normalizeDealStatus(record.deal_status);
      record.property_type = normalizePropertyType(record.property_type);
      record.project_name = record.project_name.replace(/\s+/g, " ").trim();
      record.unit_number = record.unit_number.trim();

      // Mask PAN & Aadhaar for preview (never leak plaintext back unnecessarily in error lists)
      if (record.pan_raw) {
        const normPan = normalizePan(record.pan_raw);
        if (normPan && !isValidPan(normPan)) {
          record.errors.push(`Invalid PAN format`);
        }
        record.pan_masked = maskPan(normPan) || "";
      }
      if (record.aadhaar_raw) {
        const parsedAad = normalizeAadhaar(record.aadhaar_raw);
        if (!parsedAad.last4 || (parsedAad.rawDigits && parsedAad.rawDigits.length !== 12)) {
          record.errors.push("Aadhaar must be 12 digits or 4 last digits");
        }
        record.aadhaar_masked = parsedAad.last4 ? maskAadhaar(parsedAad.last4) || "" : "";
      }

      if (!record.customer_name) record.errors.push("Customer Name is missing");
      if (!record.phone_number) record.errors.push("Phone Number is missing");
      if (!record.customer_type) record.errors.push("Customer Type must be Buyer or Seller");
      if (!record.project_name) record.errors.push("Project Name is missing");
      if (!record.unit_number) record.errors.push("Unit No is missing");
      if (!record.property_type) record.errors.push("Property Type is missing");
      if (!record.deal_type) record.errors.push("Deal Type must be Fresh or Resale");

      // Check shared property consistency on repeated Deal IDs
      const dealKey = record.deal_code.trim().toUpperCase();
      if (dealKey) {
        const snap = {
          project: normalizeProjectName(record.project_name),
          unit: record.unit_number.toUpperCase(),
          dealType: record.deal_type.toUpperCase(),
          propType: record.property_type.toUpperCase(),
          size: record.property_size,
        };
        const prev = dealSharedSnapshot.get(dealKey);
        if (prev) {
          if (prev.project !== snap.project || prev.unit !== snap.unit) {
            record.errors.push(
              `Conflicting shared property info for ${dealKey}: expected ${prev.project} / Unit ${prev.unit}`
            );
          } else if (prev.dealType !== snap.dealType || prev.propType !== snap.propType) {
            record.warnings.push(`Shared deal metadata differs slightly for ${dealKey}`);
          }
        } else {
          dealSharedSnapshot.set(dealKey, snap);
        }

        if (record.customer_code) {
          const pairKey = `${dealKey}::${record.customer_code.trim().toUpperCase()}::${record.customer_type}`;
          if (seenDealCustomerPairs.has(pairKey)) {
            record.errors.push(`Duplicate Customer ID ${record.customer_code} in Deal ${dealKey}`);
          }
          seenDealCustomerPairs.add(pairKey);
        }
      }

      parsedRows.push(record);
    }

    const validRows = parsedRows.filter((r) => r.errors.length === 0);
    const invalidRows = parsedRows.filter((r) => r.errors.length > 0);

    if (mode !== "commit") {
      // Strip raw PAN/Aadhaar before returning preview payload
      const safePreview = parsedRows.map((r) => ({
        rowNumber: r.rowNumber,
        deal_code: r.deal_code,
        customer_code: r.customer_code,
        customer_name: r.customer_name,
        father_husband_name: r.father_husband_name,
        gender: r.gender,
        date_of_birth: r.date_of_birth,
        pan_masked: r.pan_masked,
        aadhaar_masked: r.aadhaar_masked,
        complete_address: r.complete_address,
        phone_number: r.phone_number,
        email_id: r.email_id,
        customer_type: r.customer_type,
        deal_type: r.deal_type,
        complete_property_details: r.complete_property_details,
        unit_number: r.unit_number,
        project_name: r.project_name,
        property_type: r.property_type,
        property_size: r.property_size,
        deal_date: r.deal_date,
        deal_status: r.deal_status,
        errors: r.errors,
        warnings: r.warnings,
      }));

      return NextResponse.json(
        {
          sheetName: masterSheet.name,
          headerRow: headerRowNum,
          totalRows: parsedRows.length,
          validCount: validRows.length,
          errorCount: invalidRows.length,
          rows: safePreview,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (validRows.length === 0) {
      return NextResponse.json(
        { error: "No valid rows found to import.", errorCount: invalidRows.length },
        { status: 400 }
      );
    }

    // Commit valid rows cleanly inside transaction
    const stats = await withTransaction(async (conn) => {
      let projectsCreated = 0;
      let unitsCreated = 0;
      let dealsCreated = 0;
      let customersCreated = 0;
      let linksCreated = 0;

      for (const row of validRows) {
        // 1. Project upsert
        const normProj = normalizeProjectName(row.project_name);
        const [projRows] = await conn.execute(
          `SELECT id, project_name FROM customer_bank_projects WHERE normalized_name = ? LIMIT 1`,
          [normProj]
        );
        let projectId = (projRows as Array<{ id: number }>)[0]?.id || 0;
        if (!projectId) {
          const [insP] = await conn.execute(
            `INSERT INTO customer_bank_projects (project_name, normalized_name, is_active, created_by)
             VALUES (?, ?, 1, ?)`,
            [row.project_name, normProj, actor.id]
          );
          projectId = (insP as { insertId: number }).insertId;
          projectsCreated++;
        }

        // 2. Unit / Property upsert
        const sizeParsed = parseSizeParts(row.property_size, "Sq. Ft.");
        const propDetails =
          row.complete_property_details ||
          `Unit No. ${row.unit_number}, ${row.project_name}`;

        const [unitRows] = await conn.execute(
          `SELECT id FROM customer_bank_properties WHERE project_id = ? AND LOWER(unit_number) = LOWER(?) LIMIT 1`,
          [projectId, row.unit_number]
        );
        let propertyId = (unitRows as Array<{ id: number }>)[0]?.id || 0;
        if (!propertyId) {
          const [insU] = await conn.execute(
            `INSERT INTO customer_bank_properties
             (project_id, unit_number, property_type, size_value, size_numeric, size_unit, complete_property_details, is_active, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
            [
              projectId,
              row.unit_number,
              row.property_type,
              sizeParsed.display,
              sizeParsed.numeric,
              sizeParsed.unit,
              propDetails,
              actor.id,
            ]
          );
          propertyId = (insU as { insertId: number }).insertId;
          unitsCreated++;
        }

        // 3. Deal group (preserve explicit Deal ID when present)
        let dealCode = row.deal_code.trim().toUpperCase();
        if (!dealCode) {
          dealCode = await allocateSequenceCode(conn, "DEAL");
        }
        const [dealRows] = await conn.execute(
          `SELECT id, project_id, property_id FROM customer_bank_deals WHERE deal_code = ? LIMIT 1`,
          [dealCode]
        );
        let dealId = (dealRows as Array<{ id: number }>)[0]?.id || 0;
        if (!dealId) {
          const [insD] = await conn.execute(
            `INSERT INTO customer_bank_deals
             (deal_code, property_id, project_id, project_name_snapshot, unit_number_snapshot,
              complete_property_details, property_type, property_size_display, property_size_numeric,
              property_size_unit, deal_type, deal_date, deal_status, created_by, updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              dealCode,
              propertyId,
              projectId,
              row.project_name,
              row.unit_number,
              propDetails,
              row.property_type,
              sizeParsed.display,
              sizeParsed.numeric,
              sizeParsed.unit,
              row.deal_type,
              row.deal_date || null,
              row.deal_status,
              actor.id,
              actor.id,
            ]
          );
          dealId = (insD as { insertId: number }).insertId;
          await bumpSequencePastCode(conn, "DEAL", dealCode);
          dealsCreated++;
        }

        // 4. Customer (preserve explicit Customer ID if present, otherwise auto-allocate; never duplicate Customer ID)
        let customerCode = row.customer_code.trim().toUpperCase();
        if (!customerCode) {
          customerCode = await allocateSequenceCode(conn, "CUSTOMER");
        }
        const [custRows] = await conn.execute(
          `SELECT id FROM customer_bank_customers WHERE customer_code = ? LIMIT 1`,
          [customerCode]
        );
        let customerId = (custRows as Array<{ id: number }>)[0]?.id || 0;
        if (!customerId) {
          const packed = packSensitiveIds({
            pan: row.pan_raw || null,
            aadhaar: row.aadhaar_raw || null,
          });
          const cleanDob = row.date_of_birth && /^\d{4}-\d{2}-\d{2}$/.test(row.date_of_birth) ? row.date_of_birth : null;
          const [insC] = await conn.execute(
            `INSERT INTO customer_bank_customers
             (customer_code, customer_name, father_husband_name, gender, date_of_birth,
              pan_masked, pan_encrypted, pan_hash,
              aadhaar_last4, aadhaar_masked, aadhaar_encrypted, aadhaar_hash,
              complete_address, phone_number, email_id, is_active, created_by, updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
            [
              customerCode,
              row.customer_name,
              row.father_husband_name || null,
              row.gender || null,
              cleanDob,
              packed.pan_masked,
              packed.pan_encrypted,
              packed.pan_hash,
              packed.aadhaar_last4,
              packed.aadhaar_masked,
              packed.aadhaar_encrypted,
              packed.aadhaar_hash,
              row.complete_address || null,
              row.phone_number,
              row.email_id || null,
              actor.id,
              actor.id,
            ]
          );
          customerId = (insC as { insertId: number }).insertId;
          await bumpSequencePastCode(conn, "CUSTOMER", customerCode);
          customersCreated++;
        }

        // 5. Link Deal <-> Customer (INSERT IGNORE prevents duplicates on re-import)
        const [linkRes] = await conn.execute(
          `INSERT IGNORE INTO customer_bank_deal_customers
           (deal_id, customer_id, customer_type, sort_order, is_archived, created_by)
           VALUES (?, ?, ?, ?, 0, ?)`,
          [dealId, customerId, row.customer_type, row.rowNumber, actor.id]
        );
        if ((linkRes as { affectedRows: number }).affectedRows > 0) {
          linksCreated++;
        }
      }

      return {
        importedRows: validRows.length,
        skippedInvalid: invalidRows.length,
        projectsCreated,
        unitsCreated,
        dealsCreated,
        customersCreated,
        linksCreated,
      };
    });

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "EXCEL_IMPORT",
      entityType: "excel",
      details: `Imported '${file.name}': ${stats.importedRows} valid rows (${stats.dealsCreated} deals, ${stats.customersCreated} customers, ${stats.projectsCreated} projects, ${stats.unitsCreated} units, ${stats.skippedInvalid} invalid skipped)`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true, ...stats });
  } catch (err) {
    return apiError(err, "Failed to process Excel import");
  }
}
