import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { ensureCustomerBankSchema } from "@/lib/customerBankDb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ uuid: string }> }
) {
  try {
    await ensureCustomerBankSchema();
    const { uuid } = await context.params;
    const cleanUuid = (uuid || "").replace(/[^a-zA-Z0-9_-]/g, "");
    if (!cleanUuid || cleanUuid.length < 8) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const row = await queryOne<{
      original_name: string;
      mime_type: string;
      file_data: Buffer;
    }>(
      `SELECT original_name, mime_type, file_data
       FROM customer_bank_files
       WHERE file_uuid = ?
       LIMIT 1`,
      [cleanUuid]
    );

    if (!row || !row.file_data) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const body = new Uint8Array(row.file_data);
    const safeName = row.original_name.replace(/["\r\n]/g, "_");

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": row.mime_type || "application/octet-stream",
        "Content-Disposition": `inline; filename="${safeName}"`,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[CustomerBankFiles] Read error:", err);
    return NextResponse.json({ error: "Unable to read file" }, { status: 500 });
  }
}
