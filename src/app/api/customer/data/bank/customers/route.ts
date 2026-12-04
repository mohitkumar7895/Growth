import { NextRequest, NextResponse } from "next/server";
import { query, queryOne, execute } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_SORTS: Record<string, string> = {
  deal_code: "d.deal_code",
  customer_code: "c.customer_code",
  customer_name: "c.customer_name",
  customer_type: "dc.customer_type",
  deal_type: "d.deal_type",
  project_name: "d.project_name_snapshot",
  unit_number: "d.unit_number_snapshot",
  property_type: "d.property_type",
  property_size: "d.property_size_numeric",
  deal_date: "d.deal_date",
  deal_status: "d.deal_status",
  created_at: "dc.created_at",
};

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode");

    // 1. Existing Customer Search Dropdown (by Customer ID, Name, or Phone — never auto-merges!)
    if (mode === "lookup") {
      const q = searchParams.get("q")?.trim() || "";
      const params: unknown[] = [];
      let where = "WHERE is_archived = 0";
      if (q) {
        where += " AND (customer_code LIKE ? OR customer_name LIKE ? OR phone_number LIKE ?)";
        const t = `%${q}%`;
        params.push(t, t, t);
      }
      const rawCustomers = await query<Record<string, unknown>>(
        `SELECT id, customer_code, customer_name, father_husband_name, gender,
                DATE_FORMAT(NULLIF(date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
                pan_masked, pan_encrypted, aadhaar_masked, aadhaar_encrypted, aadhaar_last4, complete_address,
                address_line1, address_line2, address_line3, city, district, state, pincode,
                phone_number, email_id, photo_url
         FROM customer_bank_customers
         ${where} AND is_active = 1
         ORDER BY customer_code DESC, id DESC
         LIMIT 25`,
        params
      );
      const customers = rawCustomers.map((r) => {
        const { pan_encrypted, aadhaar_encrypted, ...rest } = r;
        const panFull = decryptSensitiveText(pan_encrypted as string | null) || (r.pan_masked as string | null) || null;
        const aadhaarFull =
          decryptSensitiveText(aadhaar_encrypted as string | null) ||
          (r.aadhaar_masked as string | null) ||
          (r.aadhaar_last4 ? `XXXX XXXX ${String(r.aadhaar_last4)}` : null);
        return {
          ...rest,
          pan_masked: panFull,
          aadhaar_masked: aadhaarFull,
        };
      });
      return NextResponse.json({ customers }, { headers: { "Cache-Control": "no-store" } });
    }

    // 2. Master Data 18-Column Table & Excel Filter Query
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const pageSize = Math.min(100, Math.max(5, Number(searchParams.get("pageSize") || 25)));
    const sortBy = ALLOWED_SORTS[searchParams.get("sortBy") || ""] || "d.deal_code";
    const sortDir = searchParams.get("sortDir")?.toLowerCase() === "asc" ? "ASC" : "DESC";

    const q = searchParams.get("q")?.trim() || "";
    const projectId = searchParams.get("projectId");
    const unitNumber = searchParams.get("unitNumber")?.trim() || "";
    const dealCode = searchParams.get("dealCode")?.trim() || "";
    const customerCode = searchParams.get("customerCode")?.trim() || "";
    const customerName = searchParams.get("customerName")?.trim() || "";
    const customerType = searchParams.get("customerType");
    const dealType = searchParams.get("dealType");
    const propertyType = searchParams.get("propertyType");
    const dealStatus = searchParams.get("dealStatus");
    const phone = searchParams.get("phone")?.trim() || "";
    const email = searchParams.get("email")?.trim() || "";
    const dateFrom = searchParams.get("dateFrom")?.trim() || "";
    const dateTo = searchParams.get("dateTo")?.trim() || "";
    const sizeMin = searchParams.get("sizeMin")?.trim() || "";
    const sizeMax = searchParams.get("sizeMax")?.trim() || "";
    const includeArchived = searchParams.get("includeArchived") === "1";

    const conds: string[] = [];
    const params: unknown[] = [];

    if (!includeArchived) {
      conds.push("dc.is_archived = 0 AND d.is_archived = 0 AND c.is_archived = 0");
    }
    if (projectId && projectId !== "All") {
      conds.push("d.project_id = ?");
      params.push(Number(projectId));
    }
    if (unitNumber && unitNumber !== "All") {
      conds.push("d.unit_number_snapshot LIKE ?");
      params.push(`%${unitNumber}%`);
    }
    if (dealCode) {
      conds.push("d.deal_code LIKE ?");
      params.push(`%${dealCode}%`);
    }
    if (customerCode) {
      conds.push("c.customer_code LIKE ?");
      params.push(`%${customerCode}%`);
    }
    if (customerName) {
      conds.push("(c.customer_name LIKE ? OR c.father_husband_name LIKE ?)");
      params.push(`%${customerName}%`, `%${customerName}%`);
    }
    if (customerType && customerType !== "All") {
      conds.push("dc.customer_type = ?");
      params.push(customerType);
    }
    if (dealType && dealType !== "All") {
      conds.push("d.deal_type = ?");
      params.push(dealType);
    }
    if (propertyType && propertyType !== "All") {
      conds.push("d.property_type = ?");
      params.push(propertyType);
    }
    if (dealStatus && dealStatus !== "All") {
      conds.push("d.deal_status = ?");
      params.push(dealStatus);
    }
    if (phone) {
      conds.push("c.phone_number LIKE ?");
      params.push(`%${phone}%`);
    }
    if (email) {
      conds.push("c.email_id LIKE ?");
      params.push(`%${email}%`);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      conds.push("d.deal_date >= ?");
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      conds.push("d.deal_date <= ?");
      params.push(dateTo);
    }
    if (sizeMin !== "" && Number.isFinite(Number(sizeMin))) {
      conds.push("d.property_size_numeric >= ?");
      params.push(Number(sizeMin));
    }
    if (sizeMax !== "" && Number.isFinite(Number(sizeMax))) {
      conds.push("d.property_size_numeric <= ?");
      params.push(Number(sizeMax));
    }
    if (q) {
      conds.push(
        `(d.deal_code LIKE ? OR c.customer_code LIKE ? OR c.customer_name LIKE ? OR c.father_husband_name LIKE ?
          OR c.phone_number LIKE ? OR c.email_id LIKE ? OR d.project_name_snapshot LIKE ?
          OR d.unit_number_snapshot LIKE ? OR d.complete_property_details LIKE ?)`
      );
      const t = `%${q}%`;
      params.push(t, t, t, t, t, t, t, t, t);
    }

    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

    const countRow = await queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total
       FROM customer_bank_deal_customers dc
       JOIN customer_bank_deals d ON d.id = dc.deal_id
       JOIN customer_bank_customers c ON c.id = dc.customer_id
       ${where}`,
      params
    );

    const total = Number(countRow?.total || 0);
    const offset = (page - 1) * pageSize;

    const rawRows = await query<Record<string, unknown>>(
      `SELECT dc.id AS deal_customer_id,
              d.id AS deal_id,
              d.deal_code,
              c.id AS customer_id,
              c.customer_code,
              c.customer_name,
              c.father_husband_name,
              c.gender,
              DATE_FORMAT(NULLIF(c.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
              c.pan_masked,
              c.pan_encrypted,
              c.aadhaar_masked,
              c.aadhaar_encrypted,
              c.aadhaar_last4,
              c.complete_address,
              c.phone_number,
              c.email_id,
              c.photo_url,
              dc.customer_type,
              d.deal_type,
              d.complete_property_details,
              d.unit_number_snapshot AS unit_number,
              d.project_name_snapshot AS project_name,
              d.project_id,
              d.property_id,
              d.property_type,
              d.property_size_display AS property_size,
              d.property_size_numeric,
              d.property_size_unit,
              DATE_FORMAT(NULLIF(d.deal_date, '0000-00-00'), '%Y-%m-%d') AS deal_date,
              d.deal_status,
              (SELECT GROUP_CONCAT(CONCAT(sp.sales_person_code, ' · ', sp.name) ORDER BY dsp.sort_order ASC, dsp.id ASC SEPARATOR ', ')
               FROM customer_bank_deal_sales_persons dsp
               JOIN customer_bank_sales_persons sp ON sp.id = dsp.sales_person_id
               WHERE dsp.deal_id = d.id) AS sales_person_names,
              CASE WHEN dc.is_archived = 1 OR d.is_archived = 1 OR c.is_archived = 1 THEN 1 ELSE 0 END AS is_archived,
              dc.created_at,
              DATE_FORMAT(d.created_at, '%Y-%m-%d %H:%i') AS deal_created_at
       FROM customer_bank_deal_customers dc
       JOIN customer_bank_deals d ON d.id = dc.deal_id
       JOIN customer_bank_customers c ON c.id = dc.customer_id
       ${where}
       ORDER BY ${sortBy} ${sortDir}, dc.id ASC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );

    const rows = rawRows.map((r) => {
      const { pan_encrypted, aadhaar_encrypted, ...rest } = r;
      const panFull = decryptSensitiveText(pan_encrypted as string | null) || (r.pan_masked as string | null) || null;
      const aadhaarFull =
        decryptSensitiveText(aadhaar_encrypted as string | null) ||
        (r.aadhaar_masked as string | null) ||
        (r.aadhaar_last4 ? `XXXX XXXX ${String(r.aadhaar_last4)}` : null);
      return {
        ...rest,
        pan_masked: panFull,
        aadhaar_masked: aadhaarFull,
      };
    });

    return NextResponse.json(
      {
        rows,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return apiError(err, "Failed to load Master Data table");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.archive");
    await ensureCustomerBankSchema();
    const body = await req.json();

    if (body.action === "bulkArchive" && Array.isArray(body.dealCustomerIds)) {
      const ids = (body.dealCustomerIds as unknown[])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (ids.length === 0) {
        return NextResponse.json({ error: "No records selected" }, { status: 400 });
      }
      const archiveFlag = body.archived === false ? 0 : 1;
      const placeholders = ids.map(() => "?").join(",");
      await execute(
        `UPDATE customer_bank_deal_customers SET is_archived = ? WHERE id IN (${placeholders})`,
        [archiveFlag, ...ids]
      );
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: archiveFlag ? "BULK_ARCHIVE_RECORDS" : "BULK_RESTORE_RECORDS",
        entityType: "deal_customer",
        details: `${archiveFlag ? "Archived" : "Restored"} ${ids.length} Master Data records`,
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ success: true, count: ids.length });
    }

    return NextResponse.json({ error: "Unsupported bulk action" }, { status: 400 });
  } catch (err) {
    return apiError(err, "Bulk action failed");
  }
}
