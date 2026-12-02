import { NextRequest, NextResponse } from "next/server";
import {
  getCurrentCustomerBankUser,
  hasPermission,
} from "@/lib/auth";
import { logCustomerBankAudit } from "@/lib/customerBankDb";
import { uploadMediaFile } from "@/lib/media";
import { apiError, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const actor = await getCurrentCustomerBankUser();
    if (!actor) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (actor.mustChangePassword) {
      return NextResponse.json(
        { error: "Password update required", code: "MUST_CHANGE_PASSWORD" },
        { status: 403 }
      );
    }
    if (
      !hasPermission(actor, "customer_bank.create") &&
      !hasPermission(actor, "customer_bank.edit")
    ) {
      return NextResponse.json(
        { error: "You do not have permission to upload photos" },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const scope = String(formData.get("scope") || "general").replace(/[^a-zA-Z0-9_-]/g, "");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided" }, { status: 400 });
    }
    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only image files (JPG, PNG, WebP, AVIF, SVG) are allowed" },
        { status: 400 }
      );
    }

    const uploaded = await uploadMediaFile(file, `customer-bank-${scope}`);

    await logCustomerBankAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.roleSlug,
      action: "UPLOAD_PHOTO",
      entityType: scope || "photo",
      details: `Uploaded '${uploaded.originalName}' (${uploaded.fileUrl})`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(
      {
        success: true,
        fileUrl: uploaded.fileUrl,
        originalName: uploaded.originalName,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && (err.message.includes("Unsupported") || err.message.includes("exceeds"))) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, "Failed to upload photo");
  }
}
