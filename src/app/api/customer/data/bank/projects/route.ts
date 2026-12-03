import { NextRequest, NextResponse } from "next/server";
import { query, execute } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import {
  ensureCustomerBankSchema,
  invalidateServerCustomerBankCache,
  logCustomerBankAudit,
  normalizeProjectName,
} from "@/lib/customerBankDb";
import { cbProjectSchema } from "@/lib/customerBankValidations";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const { searchParams } = new URL(req.url);
    const activeOnly = searchParams.get("activeOnly") === "1";
    const q = searchParams.get("q")?.trim() || "";

    const conds: string[] = [];
    const params: unknown[] = [];
    if (activeOnly) conds.push("p.is_active = 1");
    if (q) {
      conds.push("(p.project_name LIKE ? OR p.location LIKE ? OR p.developer_name LIKE ?)");
      const t = `%${q}%`;
      params.push(t, t, t);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

    const projects = await query(
      `SELECT p.*,
              (SELECT COUNT(*) FROM customer_bank_properties pr WHERE pr.project_id = p.id) AS units_count,
              (SELECT COUNT(*) FROM customer_bank_deals d WHERE d.project_id = p.id AND d.is_archived = 0) AS deals_count
       FROM customer_bank_projects p
       ${where}
       ORDER BY p.project_name ASC`,
      params
    );

    return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err, "Failed to fetch Customer Data Bank projects");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.create");
    await ensureCustomerBankSchema();
    const body = await req.json();

    const parsed = cbProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid project data" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const norm = normalizeProjectName(d.project_name);

    const existing = await query<{ id: number; project_name: string }>(
      `SELECT id, project_name FROM customer_bank_projects WHERE normalized_name = ? LIMIT 1`,
      [norm]
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { error: `Project '${existing[0].project_name}' already exists`, project: existing[0] },
        { status: 409 }
      );
    }

    const res = await execute(
      `INSERT INTO customer_bank_projects
       (project_name, normalized_name, developer_name, location, sector, full_address, is_active, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.project_name.trim(),
        norm,
        d.developer_name || null,
        d.location || null,
        d.sector || null,
        d.full_address || null,
        d.is_active,
        actor.id,
      ]
    );

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "CREATE_PROJECT",
      entityType: "project",
      entityId: res.insertId,
      details: `Created project '${d.project_name.trim()}'`,
      ipAddress: getClientIp(req),
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true, id: res.insertId }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create project");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.edit");
    await ensureCustomerBankSchema();
    const body = await req.json();

    const parsed = cbProjectSchema.safeParse(body);
    if (!parsed.success || !parsed.data.id) {
      return NextResponse.json(
        { error: parsed.error?.issues[0]?.message || "Project ID and valid fields are required" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const norm = normalizeProjectName(d.project_name);

    await execute(
      `UPDATE customer_bank_projects
       SET project_name = ?, normalized_name = ?, developer_name = ?, location = ?, sector = ?, full_address = ?, is_active = ?
       WHERE id = ?`,
      [
        d.project_name.trim(),
        norm,
        d.developer_name || null,
        d.location || null,
        d.sector || null,
        d.full_address || null,
        d.is_active,
        d.id,
      ]
    );

    // Keep project name snapshot synced on non-archived deals if edited explicitly
    await execute(
      `UPDATE customer_bank_deals SET project_name_snapshot = ? WHERE project_id = ?`,
      [d.project_name.trim(), d.id]
    );

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "UPDATE_PROJECT",
      entityType: "project",
      entityId: d.id,
      details: `Updated project '${d.project_name.trim()}'`,
      ipAddress: getClientIp(req),
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update project");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.edit");
    await ensureCustomerBankSchema();
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Valid project ID is required" }, { status: 400 });
    }

    const [projRows, unitRows, dealRows] = await Promise.all([
      query<{ project_name: string }>(
        `SELECT project_name FROM customer_bank_projects WHERE id = ? LIMIT 1`,
        [id]
      ),
      query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM customer_bank_properties WHERE project_id = ?`,
        [id]
      ),
      query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM customer_bank_deals WHERE project_id = ?`,
        [id]
      ),
    ]);

    if (!projRows[0]) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    if (Number(dealRows[0]?.cnt || 0) > 0) {
      return NextResponse.json(
        { error: "Cannot delete this project because deals are already saved under it." },
        { status: 409 }
      );
    }
    if (Number(unitRows[0]?.cnt || 0) > 0) {
      return NextResponse.json(
        { error: "Delete all saved units under this project first before deleting the project." },
        { status: 409 }
      );
    }

    await execute(`DELETE FROM customer_bank_projects WHERE id = ?`, [id]);

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "DELETE_PROJECT",
      entityType: "project",
      entityId: id,
      details: `Deleted unused project '${projRows[0].project_name}'`,
      ipAddress: getClientIp(req),
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to delete project");
  }
}
