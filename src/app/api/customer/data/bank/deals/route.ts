import { NextRequest, NextResponse } from "next/server";
import { query, queryOne, execute } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { decryptSensitiveText } from "@/lib/crypto";
import {
  allocateSequenceCode,
  ensureCustomerBankSchema,
  formatCompleteAddress,
  invalidateServerCustomerBankCache,
  logCustomerBankAudit,
  normalizeEmailLower,
  normalizeProjectName,
  packSensitiveIds,
  parseSizeParts,
  toIsoDateString,
  toUpperTrimmed,
  withTransaction,
} from "@/lib/customerBankDb";
import {
  cbCreateOrAttachDealSchema,
  cbUpdateSharedDealSchema,
} from "@/lib/customerBankValidations";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get("id");

    // Fetch single deal with all linked buyers, sellers & sales persons
    if (idParam) {
      const dealId = Number(idParam);
      const deal = await queryOne<Record<string, unknown>>(
        `SELECT * FROM customer_bank_deals WHERE id = ? LIMIT 1`,
        [dealId]
      );
      if (!deal) {
        return NextResponse.json({ error: "Deal not found" }, { status: 404 });
      }
      const [rawParticipants, salesPersons] = await Promise.all([
        query<Record<string, unknown>>(
          `SELECT dc.id AS deal_customer_id, dc.customer_type, dc.sort_order, dc.is_archived AS link_archived,
                  c.id AS customer_id, c.customer_code, c.customer_name, c.father_husband_name,
                  c.gender, DATE_FORMAT(NULLIF(c.date_of_birth, '0000-00-00'), '%Y-%m-%d') AS date_of_birth,
                  c.pan_masked, c.pan_encrypted, c.aadhaar_masked, c.aadhaar_encrypted, c.aadhaar_last4, c.complete_address,
                  c.phone_number, c.email_id, c.photo_url, c.is_active, c.is_archived
           FROM customer_bank_deal_customers dc
           JOIN customer_bank_customers c ON c.id = dc.customer_id
           WHERE dc.deal_id = ? AND dc.is_archived = 0
           ORDER BY FIELD(dc.customer_type, 'Buyer', 'Seller'), dc.sort_order ASC, dc.id ASC`,
          [dealId]
        ),
        query<Record<string, unknown>>(
          `SELECT dsp.id AS link_id, sp.id, sp.sales_person_code, sp.name, sp.phone_number, sp.email_id, sp.photo_url
           FROM customer_bank_deal_sales_persons dsp
           JOIN customer_bank_sales_persons sp ON sp.id = dsp.sales_person_id
           WHERE dsp.deal_id = ?
           ORDER BY dsp.sort_order ASC, dsp.id ASC`,
          [dealId]
        ),
      ]);
      const participants = rawParticipants.map((r) => {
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
        { deal, participants, salesPersons },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const q = searchParams.get("q")?.trim() || "";
    const status = searchParams.get("status");
    const dealType = searchParams.get("dealType");
    const projectId = searchParams.get("projectId");
    const includeArchived = searchParams.get("includeArchived") === "1";

    const conds: string[] = [];
    const params: unknown[] = [];

    if (!includeArchived) conds.push("d.is_archived = 0");
    if (status && status !== "All") {
      conds.push("d.deal_status = ?");
      params.push(status);
    }
    if (dealType && dealType !== "All") {
      conds.push("d.deal_type = ?");
      params.push(dealType);
    }
    if (projectId && projectId !== "All") {
      conds.push("d.project_id = ?");
      params.push(Number(projectId));
    }
    if (q) {
      conds.push(
        `(d.deal_code LIKE ? OR d.project_name_snapshot LIKE ? OR d.unit_number_snapshot LIKE ? OR d.complete_property_details LIKE ? OR EXISTS (
          SELECT 1 FROM customer_bank_deal_customers dc2
          JOIN customer_bank_customers c2 ON c2.id = dc2.customer_id
          WHERE dc2.deal_id = d.id AND (c2.customer_name LIKE ? OR c2.customer_code LIKE ? OR c2.phone_number LIKE ?)
        ))`
      );
      const t = `%${q}%`;
      params.push(t, t, t, t, t, t, t);
    }

    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    const deals = await query(
      `SELECT d.*,
              (SELECT COUNT(*) FROM customer_bank_deal_customers dc WHERE dc.deal_id = d.id AND dc.is_archived = 0 AND dc.customer_type = 'Buyer') AS buyers_count,
              (SELECT COUNT(*) FROM customer_bank_deal_customers dc WHERE dc.deal_id = d.id AND dc.is_archived = 0 AND dc.customer_type = 'Seller') AS sellers_count,
              (SELECT GROUP_CONCAT(CONCAT(c.customer_name, ' (', dc.customer_type, ')') ORDER BY FIELD(dc.customer_type, 'Buyer', 'Seller'), dc.id SEPARATOR ', ')
               FROM customer_bank_deal_customers dc
               JOIN customer_bank_customers c ON c.id = dc.customer_id
               WHERE dc.deal_id = d.id AND dc.is_archived = 0) AS customer_names,
              (SELECT GROUP_CONCAT(CONCAT(sp.sales_person_code, ' · ', sp.name) ORDER BY dsp.sort_order ASC, dsp.id ASC SEPARATOR ', ')
               FROM customer_bank_deal_sales_persons dsp
               JOIN customer_bank_sales_persons sp ON sp.id = dsp.sales_person_id
               WHERE dsp.deal_id = d.id) AS sales_person_names
       FROM customer_bank_deals d
       ${where}
       ORDER BY d.created_at DESC, d.id DESC`,
      params
    );

    return NextResponse.json({ deals }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err, "Failed to fetch Customer Data Bank deals");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.create");
    await ensureCustomerBankSchema();
    const body = await req.json();

    const parsed = cbCreateOrAttachDealSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please check deal & customer fields" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const ip = getClientIp(req);

    const result = await withTransaction(async (conn) => {
      let dealId = d.existing_deal_id ? Number(d.existing_deal_id) : 0;
      let dealCode = "";

      if (dealId > 0) {
        const [dealRows] = await conn.execute(
          `SELECT id, deal_code FROM customer_bank_deals WHERE id = ? LIMIT 1`,
          [dealId]
        );
        const existingDeal = (dealRows as Array<{ id: number; deal_code: string }>)[0];
        if (!existingDeal) {
          throw new Error("NOT_FOUND:Selected Deal ID does not exist");
        }
        dealCode = existingDeal.deal_code;
      } else {
        // Resolve or create Project (prevent duplicates)
        let projectId = d.project_id ? Number(d.project_id) : 0;
        let projectName = (d.project_name || "").trim();

        if (!projectId && projectName) {
          const norm = normalizeProjectName(projectName);
          const [projRows] = await conn.execute(
            `SELECT id, project_name FROM customer_bank_projects WHERE normalized_name = ? LIMIT 1`,
            [norm]
          );
          const foundProj = (projRows as Array<{ id: number; project_name: string }>)[0];
          if (foundProj) {
            projectId = foundProj.id;
            projectName = foundProj.project_name;
          } else {
            const [insProj] = await conn.execute(
              `INSERT INTO customer_bank_projects (project_name, normalized_name, is_active, created_by)
               VALUES (?, ?, 1, ?)`,
              [projectName, norm, actor.id]
            );
            projectId = (insProj as { insertId: number }).insertId;
          }
        } else if (projectId) {
          const [projRows] = await conn.execute(
            `SELECT id, project_name FROM customer_bank_projects WHERE id = ? LIMIT 1`,
            [projectId]
          );
          const foundProj = (projRows as Array<{ id: number; project_name: string }>)[0];
          if (!foundProj) throw new Error("NOT_FOUND:Selected Project does not exist");
          projectName = foundProj.project_name;
        }

        if (!projectId || !projectName) {
          throw new Error("VALIDATION:Project Name is required for a new deal");
        }

        // Resolve or create Property/Unit under project (no duplicates)
        let propertyId = d.property_id ? Number(d.property_id) : 0;
        let unitNumber = (d.unit_number || "").trim();
        let propDetails = (d.complete_property_details || "").trim();
        let propType = (d.property_type || "").trim();
        const sizeParsed = parseSizeParts(d.property_size, d.property_size_unit || "Sq. Ft.");

        if (propertyId > 0) {
          const [propRows] = await conn.execute(
            `SELECT * FROM customer_bank_properties WHERE id = ? LIMIT 1`,
            [propertyId]
          );
          const foundProp = (propRows as Array<Record<string, unknown>>)[0];
          if (!foundProp) throw new Error("NOT_FOUND:Selected Unit does not exist");
          unitNumber = String(foundProp.unit_number);
          if (!propDetails) propDetails = String(foundProp.complete_property_details);
          if (!propType) propType = String(foundProp.property_type);
        } else {
          if (!unitNumber || !propDetails || !propType) {
            throw new Error(
              "VALIDATION:Unit Number, Property Type, and Complete Property Details are required"
            );
          }
          const [unitRows] = await conn.execute(
            `SELECT id FROM customer_bank_properties WHERE project_id = ? AND LOWER(unit_number) = LOWER(?) LIMIT 1`,
            [projectId, unitNumber]
          );
          const foundUnit = (unitRows as Array<{ id: number }>)[0];
          if (foundUnit) {
            propertyId = foundUnit.id;
          } else {
            const [insUnit] = await conn.execute(
              `INSERT INTO customer_bank_properties
               (project_id, unit_number, property_type, size_value, size_numeric, size_unit, complete_property_details, is_active, created_by)
               VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
              [
                projectId,
                unitNumber,
                propType,
                sizeParsed.display,
                sizeParsed.numeric,
                sizeParsed.unit,
                propDetails,
                actor.id,
              ]
            );
            propertyId = (insUnit as { insertId: number }).insertId;
          }
        }

        dealCode = await allocateSequenceCode(conn, "DEAL");
        const cleanDate = d.deal_date && /^\d{4}-\d{2}-\d{2}$/.test(d.deal_date) ? d.deal_date : null;
        const cleanPhotoUrls =
          Array.isArray(d.photo_urls) && d.photo_urls.length > 0
            ? JSON.stringify(d.photo_urls.filter(Boolean))
            : null;
        const cleanDocUrls =
          Array.isArray(d.document_urls) && d.document_urls.length > 0
            ? JSON.stringify(d.document_urls)
            : null;

        const [insDeal] = await conn.execute(
          `INSERT INTO customer_bank_deals
           (deal_code, property_id, project_id, project_name_snapshot, unit_number_snapshot,
            complete_property_details, property_type, property_size_display, property_size_numeric,
            property_size_unit, deal_type, deal_date, deal_status, remarks, photo_urls, document_urls, is_active, created_by, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          [
            dealCode,
            propertyId,
            projectId,
            projectName,
            unitNumber,
            propDetails,
            propType,
            sizeParsed.display,
            sizeParsed.numeric,
            sizeParsed.unit,
            d.deal_type || "Fresh",
            cleanDate,
            d.deal_status || "In Progress",
            d.remarks || null,
            cleanPhotoUrls,
            cleanDocUrls,
            actor.id,
            actor.id,
          ]
        );
        dealId = (insDeal as { insertId: number }).insertId;

        if (Array.isArray(d.sales_person_ids) && d.sales_person_ids.length > 0) {
          const uniqueSpIds = Array.from(new Set(d.sales_person_ids.map(Number).filter((n) => n > 0)));
          for (let spIdx = 0; spIdx < uniqueSpIds.length; spIdx++) {
            await conn.execute(
              `INSERT IGNORE INTO customer_bank_deal_sales_persons
               (deal_id, sales_person_id, sort_order, created_by)
               VALUES (?, ?, ?, ?)`,
              [dealId, uniqueSpIds[spIdx], spIdx + 1, actor.id]
            );
          }
        }
      }

      // Attach or create independent customer profiles (never auto-merge purely on phone/email)
      const createdCustomers: Array<{ id: number; customer_code: string; customer_name: string; customer_type: string }> = [];

      for (let idx = 0; idx < d.customers.length; idx++) {
        const cust = d.customers[idx];
        let customerId = cust.existing_customer_id ? Number(cust.existing_customer_id) : 0;
        let customerCode = "";

        if (customerId > 0) {
          const [cRows] = await conn.execute(
            `SELECT * FROM customer_bank_customers WHERE id = ? LIMIT 1`,
            [customerId]
          );
          const existingCust = (cRows as Array<Record<string, unknown>>)[0];
          if (!existingCust) {
            throw new Error(`NOT_FOUND:Existing customer #${customerId} not found`);
          }
          customerCode = String(existingCust.customer_code);
        } else {
          customerCode = await allocateSequenceCode(conn, "CUSTOMER");
          const packed = packSensitiveIds({
            pan: toUpperTrimmed(cust.pan_number),
            aadhaar: cust.aadhaar_number?.trim() || null,
          });
          const upperName = toUpperTrimmed(cust.customer_name) || "";
          const upperFather = toUpperTrimmed(cust.father_husband_name);
          const upperAddr1 = toUpperTrimmed(cust.address_line1);
          const upperAddr2 = toUpperTrimmed(cust.address_line2);
          const upperAddr3 = toUpperTrimmed(cust.address_line3);
          const upperCity = toUpperTrimmed(cust.city);
          const upperDistrict = toUpperTrimmed(cust.district);
          const upperState = toUpperTrimmed(cust.state);
          const upperPin = toUpperTrimmed(cust.pincode);
          const formattedAddr = formatCompleteAddress({
            address_line1: upperAddr1,
            address_line2: upperAddr2,
            address_line3: upperAddr3,
            city: upperCity,
            district: upperDistrict,
            state: upperState,
            pincode: upperPin,
            complete_address: cust.complete_address,
          });
          const cleanDob = toIsoDateString(cust.date_of_birth);
          const lowerEmail = normalizeEmailLower(cust.email_id);
          const [insCust] = await conn.execute(
            `INSERT INTO customer_bank_customers
             (customer_code, customer_name, father_husband_name, gender, date_of_birth,
              pan_masked, pan_encrypted, pan_hash,
              aadhaar_last4, aadhaar_masked, aadhaar_encrypted, aadhaar_hash, aadhaar_consent_note,
              address_line1, address_line2, address_line3, city, district, state, pincode,
              complete_address, phone_number, email_id, photo_url, is_active, created_by, updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
            [
              customerCode,
              upperName,
              upperFather,
              cust.gender?.trim() || null,
              cleanDob,
              packed.pan_masked,
              packed.pan_encrypted,
              packed.pan_hash,
              packed.aadhaar_last4,
              packed.aadhaar_masked,
              packed.aadhaar_encrypted,
              packed.aadhaar_hash,
              cust.aadhaar_consent_note || null,
              upperAddr1,
              upperAddr2,
              upperAddr3,
              upperCity,
              upperDistrict,
              upperState,
              upperPin,
              formattedAddr,
              cust.phone_number.trim(),
              lowerEmail,
              cust.photo_url?.trim() || null,
              actor.id,
              actor.id,
            ]
          );
          customerId = (insCust as { insertId: number }).insertId;
        }

        // Link to deal in junction table (restore if previously removed/archived for same deal/role)
        await conn.execute(
          `INSERT INTO customer_bank_deal_customers
           (deal_id, customer_id, customer_type, sort_order, is_archived, created_by)
           VALUES (?, ?, ?, ?, 0, ?)
           ON DUPLICATE KEY UPDATE is_archived = 0, sort_order = VALUES(sort_order)`,
          [dealId, customerId, cust.customer_type, idx + 1, actor.id]
        );

        createdCustomers.push({
          id: customerId,
          customer_code: customerCode,
          customer_name: cust.customer_name,
          customer_type: cust.customer_type,
        });
      }

      return { dealId, dealCode, createdCustomers };
    });

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: d.existing_deal_id ? "ADD_CUSTOMERS_TO_DEAL" : "CREATE_DEAL",
      entityType: "deal",
      entityId: result.dealCode,
      details: `${result.dealCode}: added ${result.createdCustomers.map((c) => `${c.customer_code} (${c.customer_type})`).join(", ")}`,
      ipAddress: ip,
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && (err.message.startsWith("VALIDATION:") || err.message.startsWith("NOT_FOUND:"))) {
      const msg = err.message.split(":").slice(1).join(":");
      return NextResponse.json({ error: msg }, { status: err.message.startsWith("NOT_FOUND:") ? 404 : 400 });
    }
    return apiError(err, "Failed to save deal and customers");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.edit");
    await ensureCustomerBankSchema();
    const body = await req.json();
    const ip = getClientIp(req);

    // 1. Remove a single customer from a deal (soft-archive link or unlink cleanly)
    if (body.removeDealCustomerId) {
      const dcId = Number(body.removeDealCustomerId);
      await execute(
        `UPDATE customer_bank_deal_customers SET is_archived = 1 WHERE id = ?`,
        [dcId]
      );
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "REMOVE_CUSTOMER_FROM_DEAL",
        entityType: "deal_customer",
        entityId: dcId,
        details: `Removed participant link #${dcId} from deal`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true });
    }

    // 2. Archive / Restore entire deal OR toggleActive
    if (body.toggleActive && body.id) {
      const id = Number(body.id);
      const nextActive = body.is_active ? 1 : 0;
      await execute(`UPDATE customer_bank_deals SET is_active = ?, updated_by = ? WHERE id = ?`, [
        nextActive,
        actor.id,
        id,
      ]);
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: nextActive ? "ACTIVATE_DEAL" : "DEACTIVATE_DEAL",
        entityType: "deal",
        entityId: id,
        details: `${nextActive ? "Activated" : "Marked Inactive"} deal #${id}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true, is_active: nextActive });
    }

    if (body.updateSalesPersons && body.id) {
      const id = Number(body.id);
      const spIds = Array.isArray(body.sales_person_ids)
        ? Array.from(new Set((body.sales_person_ids as unknown[]).map(Number).filter((n) => n > 0)))
        : [];
      await withTransaction(async (conn) => {
        await conn.execute(`DELETE FROM customer_bank_deal_sales_persons WHERE deal_id = ?`, [id]);
        for (let i = 0; i < spIds.length; i++) {
          await conn.execute(
            `INSERT INTO customer_bank_deal_sales_persons (deal_id, sales_person_id, sort_order, created_by)
             VALUES (?, ?, ?, ?)`,
            [id, spIds[i], i + 1, actor.id]
          );
        }
      });
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "UPDATE_DEAL_SALES_PERSONS",
        entityType: "deal",
        entityId: id,
        details: `Assigned ${spIds.length} Sales Person(s) to deal #${id}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true });
    }

    if (body.updateParticipantRole && body.dealCustomerId) {
      const dcId = Number(body.dealCustomerId);
      const nextType = body.customer_type === "Seller" ? "Seller" : "Buyer";
      await execute(`UPDATE customer_bank_deal_customers SET customer_type = ? WHERE id = ?`, [
        nextType,
        dcId,
      ]);
      return NextResponse.json({ success: true });
    }

    if (body.toggleArchive && body.id) {
      await requireCustomerBankUser("customer_bank.archive");
      const id = Number(body.id);
      const archived = body.is_archived ? 1 : 0;
      await execute(`UPDATE customer_bank_deals SET is_archived = ?, updated_by = ? WHERE id = ?`, [
        archived,
        actor.id,
        id,
      ]);
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: archived ? "ARCHIVE_DEAL" : "RESTORE_DEAL",
        entityType: "deal",
        entityId: id,
        details: `${archived ? "Archived" : "Restored"} deal #${id}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true });
    }

    // 2b. Quick-update property/deal photos from Deals Registry
    if (body.updateDealPhotos && body.id) {
      const id = Number(body.id);
      const urls = Array.isArray(body.photo_urls)
        ? body.photo_urls.map((u: unknown) => String(u || "").trim()).filter(Boolean)
        : [];
      await execute(
        `UPDATE customer_bank_deals SET photo_urls = ?, updated_by = ? WHERE id = ?`,
        [urls.length > 0 ? JSON.stringify(urls) : null, actor.id, id]
      );
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "UPDATE_DEAL_PHOTOS",
        entityType: "deal",
        entityId: id,
        details: `Updated ${urls.length} photo(s) on deal #${id}`,
        ipAddress: ip,
      });
      return NextResponse.json({ success: true, photo_urls: urls });
    }

    // 3. Explicit edit action for shared deal information (reflects consistently across all associated customers)
    const parsed = cbUpdateSharedDealSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid shared deal update fields" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const sizeParsed = parseSizeParts(d.property_size, d.property_size_unit || "Sq. Ft.");
    const cleanDate = d.deal_date && /^\d{4}-\d{2}-\d{2}$/.test(d.deal_date) ? d.deal_date : null;

    await withTransaction(async (conn) => {
      const [dealRows] = await conn.execute(
        `SELECT project_id, property_id, project_name_snapshot, unit_number_snapshot FROM customer_bank_deals WHERE id = ? LIMIT 1`,
        [d.id]
      );
      const existing = (dealRows as Array<Record<string, unknown>>)[0];
      if (!existing) throw new Error("NOT_FOUND:Deal not found");

      let projectId = d.project_id || Number(existing.project_id);
      let projectName = d.project_name || String(existing.project_name_snapshot);
      if (d.project_id) {
        const [pRows] = await conn.execute(
          `SELECT project_name FROM customer_bank_projects WHERE id = ? LIMIT 1`,
          [d.project_id]
        );
        if ((pRows as Array<{ project_name: string }>)[0]) {
          projectName = (pRows as Array<{ project_name: string }>)[0].project_name;
        }
      }

      let propertyId = d.property_id || Number(existing.property_id);
      let unitNumber = d.unit_number || String(existing.unit_number_snapshot);
      if (d.property_id) {
        const [uRows] = await conn.execute(
          `SELECT unit_number FROM customer_bank_properties WHERE id = ? LIMIT 1`,
          [d.property_id]
        );
        if ((uRows as Array<{ unit_number: string }>)[0]) {
          unitNumber = (uRows as Array<{ unit_number: string }>)[0].unit_number;
        }
      }

      const cleanPhotoUrls =
        d.photo_urls !== undefined
          ? Array.isArray(d.photo_urls) && d.photo_urls.length > 0
            ? JSON.stringify(d.photo_urls.filter(Boolean))
            : null
          : undefined;
      const cleanDocUrls =
        d.document_urls !== undefined
          ? Array.isArray(d.document_urls) && d.document_urls.length > 0
            ? JSON.stringify(d.document_urls)
            : null
          : undefined;

      await conn.execute(
        `UPDATE customer_bank_deals
         SET project_id = ?, property_id = ?, project_name_snapshot = ?, unit_number_snapshot = ?,
             complete_property_details = ?, property_type = ?, property_size_display = ?,
             property_size_numeric = ?, property_size_unit = ?, deal_type = ?, deal_date = ?,
             deal_status = ?, remarks = ?,
             photo_urls = CASE WHEN ? = 1 THEN ? ELSE photo_urls END,
             document_urls = CASE WHEN ? = 1 THEN ? ELSE document_urls END,
             updated_by = ?
         WHERE id = ?`,
        [
          projectId,
          propertyId,
          projectName,
          unitNumber,
          d.complete_property_details.trim(),
          d.property_type,
          sizeParsed.display,
          sizeParsed.numeric,
          sizeParsed.unit,
          d.deal_type,
          cleanDate,
          d.deal_status,
          d.remarks ?? null,
          cleanPhotoUrls !== undefined ? 1 : 0,
          cleanPhotoUrls ?? null,
          cleanDocUrls !== undefined ? 1 : 0,
          cleanDocUrls ?? null,
          actor.id,
          d.id,
        ]
      );

      if (Array.isArray(d.sales_person_ids)) {
        const uniqueSpIds = Array.from(
          new Set(d.sales_person_ids.map(Number).filter((n) => n > 0))
        );
        await conn.execute(`DELETE FROM customer_bank_deal_sales_persons WHERE deal_id = ?`, [d.id]);
        for (let i = 0; i < uniqueSpIds.length; i++) {
          await conn.execute(
            `INSERT INTO customer_bank_deal_sales_persons (deal_id, sales_person_id, sort_order, created_by)
             VALUES (?, ?, ?, ?)`,
            [d.id, uniqueSpIds[i], i + 1, actor.id]
          );
        }
      }
    });

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "UPDATE_SHARED_DEAL",
      entityType: "deal",
      entityId: d.id,
      details: `Updated shared property/deal details on Deal #${d.id} (status=${d.deal_status}, type=${d.deal_type})`,
      ipAddress: ip,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update shared deal details");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.archive");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "Deal ID is required" }, { status: 400 });
    }

    const existing = await queryOne<{ id: number; deal_code: string }>(
      `SELECT id, deal_code FROM customer_bank_deals WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!existing) {
      return NextResponse.json({ error: "Deal not found" }, { status: 404 });
    }

    await execute(`DELETE FROM customer_bank_deals WHERE id = ?`, [id]);

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "DELETE_DEAL",
      entityType: "deal",
      entityId: existing.deal_code,
      details: `Permanently deleted deal '${existing.deal_code}'`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to delete deal");
  }
}
