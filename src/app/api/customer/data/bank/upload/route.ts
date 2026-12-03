import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db";
import { getCurrentCustomerBankUser, hasPermission } from "@/lib/auth";
import { sha256Token } from "@/lib/crypto";
import { ensureCustomerBankSchema, logCustomerBankAudit } from "@/lib/customerBankDb";
import { isCloudinaryConfigured, uploadMediaFile } from "@/lib/media";
import { apiError, checkRateLimit, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  gif: "image/gif",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
};

const IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/svg+xml",
  "image/gif",
]);

const DOC_MIMES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
]);

function resolveFileMeta(file: File, allowDocuments: boolean) {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  let mime = (file.type || "").toLowerCase();
  if (!mime || mime === "application/octet-stream") {
    mime = EXT_TO_MIME[ext] || "";
  }
  if (mime === "image/jpg") mime = "image/jpeg";

  const isImage = IMAGE_MIMES.has(mime);
  const isDoc = DOC_MIMES.has(mime);

  if (!isImage && !(allowDocuments && isDoc)) {
    throw new Error(
      allowDocuments
        ? "Unsupported file type. Allowed: JPG, PNG, WebP, AVIF, PDF, DOC, DOCX, XLS, XLSX."
        : "Only image files (JPG, PNG, WebP, AVIF, SVG) are allowed."
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds maximum allowed size of 15MB.");
  }

  return {
    mime,
    fileType: (isImage ? "image" : "document") as "image" | "document",
  };
}

export async function POST(req: NextRequest) {
  try {
    await ensureCustomerBankSchema();
    const formData = await req.formData();
    const file = formData.get("file");
    const scope = String(formData.get("scope") || "general").replace(/[^a-zA-Z0-9_-]/g, "");
    const formToken = String(formData.get("formToken") || "").trim();

    let actorId: number | null = null;
    let actorName = "Client Form Portal";
    let actorRole = "client";

    if (formToken) {
      // Allow uploads from valid active external client/sales-person form links (photo optional)
      const ip = getClientIp(req);
      const limit = checkRateLimit(`cb-form-upload:${ip}`, 15, 60_000);
      if (!limit.allowed) {
        return NextResponse.json({ error: "Too many upload requests. Please wait." }, { status: 429 });
      }
      const link = await queryOne<{ id: number; status: string; expires_at: string }>(
        `SELECT id, status, expires_at FROM customer_bank_form_links WHERE token_hash = ? LIMIT 1`,
        [sha256Token(formToken)]
      );
      if (
        !link ||
        link.status === "Revoked" ||
        link.status === "Expired" ||
        new Date(link.expires_at).getTime() < Date.now() ||
        ["Submitted", "Under Review", "Approved", "Rejected"].includes(link.status)
      ) {
        return NextResponse.json({ error: "Form link is not active for file upload" }, { status: 403 });
      }
    } else {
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
      if (!hasPermission(actor, "customer_bank.create") && !hasPermission(actor, "customer_bank.edit")) {
        return NextResponse.json(
          { error: "You do not have permission to upload files" },
          { status: 403 }
        );
      }
      actorId = actor.id;
      actorName = actor.name;
      actorRole = actor.roleSlug;
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const allowDocuments = scope === "document" || scope === "deal_document";
    const meta = resolveFileMeta(file, allowDocuments);

    let fileUrl = "";

    // Use Cloudinary when explicitly configured and supported; otherwise persist in MySQL `customer_bank_files`
    if (isCloudinaryConfigured() && (meta.fileType === "image" || meta.mime === "application/pdf")) {
      const normalizedFile =
        file.type === meta.mime ? file : new File([await file.arrayBuffer()], file.name, { type: meta.mime });
      const uploaded = await uploadMediaFile(normalizedFile, `customer-bank-${scope}`);
      fileUrl = uploaded.fileUrl;
    } else {
      const buffer = Buffer.from(await file.arrayBuffer());
      const fileUuid = crypto.randomUUID();
      await execute(
        `INSERT INTO customer_bank_files
         (file_uuid, scope, original_name, mime_type, file_type, file_size, file_data, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [fileUuid, scope, file.name.slice(0, 240), meta.mime, meta.fileType, file.size, buffer, actorId]
      );
      fileUrl = `/api/customer/data/bank/files/${fileUuid}`;
    }

    await logCustomerBankAudit({
      actorId,
      actorName,
      actorRole,
      action: meta.fileType === "document" ? "UPLOAD_DOCUMENT" : "UPLOAD_PHOTO",
      entityType: scope || "file",
      details: `Uploaded '${file.name}' (${fileUrl})`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(
      {
        success: true,
        fileUrl,
        originalName: file.name,
        fileType: meta.fileType,
      },
      { status: 201 }
    );
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes("Unsupported") ||
        err.message.includes("Only image") ||
        err.message.includes("exceeds"))
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiError(err, "Failed to upload file");
  }
}
