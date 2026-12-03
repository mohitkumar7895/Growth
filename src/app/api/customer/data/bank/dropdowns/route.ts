import { NextRequest, NextResponse } from "next/server";
import { query, execute } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import {
  ensureCustomerBankSchema,
  getCustomerBankDropdowns,
  invalidateServerCustomerBankCache,
  logCustomerBankAudit,
} from "@/lib/customerBankDb";
import { cbDropdownOptionSchema } from "@/lib/customerBankValidations";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    await requireCustomerBankUser("customer_bank.view");
    const includeInactive =
      new URL(req.url).searchParams.get("includeInactive") === "1";

    const [{ options, grouped }, settingsRows] = await Promise.all([
      getCustomerBankDropdowns(!includeInactive),
      query<{ setting_key: string; setting_value: string | null }>(
        `SELECT setting_key, setting_value FROM website_settings WHERE setting_group = 'customer_bank'`
      ),
    ]);

    const settings: Record<string, string> = {};
    for (const r of settingsRows) {
      if (r.setting_value !== null) settings[r.setting_key] = r.setting_value;
    }

    return NextResponse.json(
      { options, grouped, settings },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return apiError(err, "Failed to load dropdowns");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.dropdowns.manage");
    await ensureCustomerBankSchema();
    const body = await req.json();

    const parsed = cbDropdownOptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid dropdown option" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const res = await execute(
      `INSERT INTO customer_bank_dropdown_options (category, option_label, option_value, sort_order, is_active, is_system)
       VALUES (?, ?, ?, ?, ?, 0)`,
      [d.category, d.option_label, d.option_value, d.sort_order, d.is_active]
    );

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "CREATE_DROPDOWN_OPTION",
      entityType: "dropdown",
      entityId: res.insertId,
      details: `Added ${d.category} option '${d.option_label}'`,
      ipAddress: getClientIp(req),
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true, id: res.insertId }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to add dropdown option");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const actor = await requireCustomerBankUser("customer_bank.dropdowns.manage");
    await ensureCustomerBankSchema();
    const body = await req.json();
    const ip = getClientIp(req);

    // Module settings save
    if (body.settings && typeof body.settings === "object") {
      const allowedKeys = new Set([
        "cb_default_size_unit",
        "cb_default_link_expiry_hours",
        "cb_default_require_otp",
        "cb_aadhaar_collection_mode",
        "cb_data_retention_days",
      ]);
      for (const [k, v] of Object.entries(body.settings as Record<string, unknown>)) {
        if (!allowedKeys.has(k)) continue;
        await execute(
          `INSERT INTO website_settings (setting_key, setting_group, setting_value, value_type, updated_by)
           VALUES (?, 'customer_bank', ?, 'string', ?)
           ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
          [k, String(v ?? ""), actor.id]
        );
      }
      await logCustomerBankAudit({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.roleSlug,
        action: "UPDATE_MODULE_SETTINGS",
        entityType: "settings",
        details: "Updated Customer Data Bank module settings & privacy policies",
        ipAddress: ip,
      });
      return NextResponse.json({ success: true });
    }

    // Reorder options array
    if (Array.isArray(body.reorder)) {
      for (const item of body.reorder as Array<{ id: number; sort_order: number }>) {
        await execute(
          `UPDATE customer_bank_dropdown_options SET sort_order = ? WHERE id = ?`,
          [Number(item.sort_order), Number(item.id)]
        );
      }
      invalidateServerCustomerBankCache();
      return NextResponse.json({ success: true });
    }

    const parsed = cbDropdownOptionSchema.safeParse(body);
    if (!parsed.success || !parsed.data.id) {
      return NextResponse.json(
        { error: parsed.error?.issues[0]?.message || "Option ID and valid fields are required" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    await execute(
      `UPDATE customer_bank_dropdown_options
       SET option_label = ?, option_value = ?, sort_order = ?, is_active = ?
       WHERE id = ?`,
      [d.option_label, d.option_value, d.sort_order, d.is_active, d.id]
    );

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "UPDATE_DROPDOWN_OPTION",
      entityType: "dropdown",
      entityId: d.id,
      details: `Updated option #${d.id} (${d.option_label}, active=${d.is_active})`,
      ipAddress: ip,
    });

    invalidateServerCustomerBankCache();
    return NextResponse.json({ success: true });
  } catch (err) {
    return apiError(err, "Failed to update dropdowns/settings");
  }
}
