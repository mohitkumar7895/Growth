import { NextRequest, NextResponse } from "next/server";
import { query, execute } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import {
  ensureCustomerBankSchema,
  invalidateServerCustomerBankCache,
  logCustomerBankAudit,
  parseSizeParts,
} from "@/lib/customerBankDb";
import { cbPropertySchema } from "@/lib/customerBankValidations";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");
    const activeOnly = searchParams.get("activeOnly") === "1";
    const q = searchParams.get("q")?.trim() || "";

    const conds: string[] = [];
    const params: unknown[] = [];
    if (projectId && projectId !== "All") {
      conds.push("pr.project_id = ?");
      params.push(Number(projectId));
    }
    if (activeOnly) {
      conds.push("pr.is_active = 1");
    }
    if (q) {
      conds.push("(pr.unit_number LIKE ? OR pr.complete_property_details LIKE ? OR p.project_name LIKE ?)");
      const t = `%${q}%`;
      params.push(t, t, t);
    }

    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    const properties = await query(
      `SELECT pr.*, p.project_name,
              (SELECT COUNT(*) FROM customer_bank_deals d WHERE d.property_id = pr.id) AS deals_count
       FROM customer_bank_properties pr
       JOIN customer_bank_projects p ON p.id = pr.project_id
       ${where}
       ORDER BY p.project_name ASC, pr.unit_number ASC`,
      params
    );

    return NextResponse.json({ properties }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err, "Failed to fetch properties/units");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.create");
    await ensureCustomerBankSchema();
    const body = await req.json();

    const parsed = cbPropertySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid unit/property data" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const sizeParsed = parseSizeParts(d.size_value, d.size_unit || "Sq. Ft.");

    const existing = await query<{ id: number }>(
      `SELECT id FROM customer_bank_properties WHERE project_id = ? AND LOWER(unit_number) = LOWER(?) LIMIT 1`,
      [d.project_id, d.unit_number.trim()]
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { error: `Unit '${d.unit_number.trim()}' already exists in this project` },
        { status: 409 }
      );
    }

    const res = await execute(
      `INSERT INTO customer_bank_properties
       (project_id, unit_number, tower_floor, property_type, size_value, size_numeric, size_unit, complete_property_details, is_active, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.project_id,
        d.unit_number.trim(),
        d.tower_floor || null,
        d.property_type,
        sizeParsed.display,
        sizeParsed.numeric,
        d.size_unit || sizeParsed.unit,
        d.complete_property_details.trim(),
        d.is_active,
        actor.id,
      ]
    );

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "CREATE_UNIT",
      entityType: "property",
      entityId: res.insertId,
      details: `Added unit '${d.unit_number.trim()}' to project #${d.project_id}`,
      ipAddress: getClientIp(req),
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true, id: res.insertId }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create property unit");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.edit");
    await ensureCustomerBankSchema();
    const body = await req.json();

    const parsed = cbPropertySchema.safeParse(body);
    if (!parsed.success || !parsed.data.id) {
      return NextResponse.json(
        { error: parsed.error?.issues[0]?.message || "Property ID and valid fields are required" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const sizeParsed = parseSizeParts(d.size_value, d.size_unit || "Sq. Ft.");

    await execute(
      `UPDATE customer_bank_properties
       SET project_id = ?, unit_number = ?, tower_floor = ?, property_type = ?,
           size_value = ?, size_numeric = ?, size_unit = ?, complete_property_details = ?, is_active = ?
       WHERE id = ?`,
      [
        d.project_id,
        d.unit_number.trim(),
        d.tower_floor || null,
        d.property_type,
        sizeParsed.display,
        sizeParsed.numeric,
        d.size_unit || sizeParsed.unit,
        d.complete_property_details.trim(),
        d.is_active,
        d.id,
      ]
    );

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "UPDATE_UNIT",
      entityType: "property",
      entityId: d.id,
      details: `Updated unit '${d.unit_number.trim()}'`,
      ipAddress: getClientIp(req),
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update property unit");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.edit");
    await ensureCustomerBankSchema();
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Valid unit ID is required" }, { status: 400 });
    }

    const [unitRows, dealRows] = await Promise.all([
      query<{ unit_number: string }>(
        `SELECT unit_number FROM customer_bank_properties WHERE id = ? LIMIT 1`,
        [id]
      ),
      query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM customer_bank_deals WHERE property_id = ?`,
        [id]
      ),
    ]);

    if (!unitRows[0]) {
      return NextResponse.json({ error: "Property unit not found" }, { status: 404 });
    }
    if (Number(dealRows[0]?.cnt || 0) > 0) {
      return NextResponse.json(
        { error: "Cannot delete unit: one or more deals are already saved on this unit number." },
        { status: 409 }
      );
    }

    await execute(`DELETE FROM customer_bank_properties WHERE id = ?`, [id]);

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "DELETE_UNIT",
      entityType: "property",
      entityId: id,
      details: `Deleted unused unit '${unitRows[0].unit_number}'`,
      ipAddress: getClientIp(req),
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to delete property unit");
  }
}
