import { queryOne } from "./db";

export interface PdfPhoto {
  data: Buffer;
  width: number;
  height: number;
  colorSpace: "DeviceRGB" | "DeviceGray";
}

interface SharpLike {
  rotate(): SharpLike;
  resize(opts: Record<string, unknown>): SharpLike;
  flatten(opts: { background: string }): SharpLike;
  toColourspace(space: string): SharpLike;
  jpeg(opts: { quality: number }): SharpLike;
  toBuffer(opts: { resolveWithObject: true }): Promise<{
    data: Buffer;
    info: { width: number; height: number; channels: number };
  }>;
}
type SharpFactory = (input: Buffer) => SharpLike;

function parseJpeg(buf: Buffer): { width: number; height: number; components: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = buf[i + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    const len = buf.readUInt16BE(i + 2);
    const isSof =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      return {
        height: buf.readUInt16BE(i + 5),
        width: buf.readUInt16BE(i + 7),
        components: buf[i + 9],
      };
    }
    i += 2 + len;
  }
  return null;
}

/**
 * Loads a Customer Data Bank photograph (stored in MySQL customer_bank_files) and returns it as a
 * JPEG ready for PDF embedding. Uses `sharp` (when available) to normalise PNG/WebP/rotated images;
 * falls back to embedding the original bytes when they already are a baseline/progressive JPEG.
 */
export async function loadPdfPhoto(photoUrl?: string | null): Promise<PdfPhoto | null> {
  try {
    const m = String(photoUrl || "").match(/\/files\/([A-Za-z0-9_-]{8,})/);
    if (!m) return null;
    const row = await queryOne<{ file_data: Buffer }>(
      `SELECT file_data FROM customer_bank_files WHERE file_uuid = ? LIMIT 1`,
      [m[1]]
    );
    if (!row?.file_data) return null;
    const raw = Buffer.from(row.file_data);

    try {
      const moduleName = "sharp";
      const mod = await import(/* webpackIgnore: true */ moduleName);
      const sharp = (mod.default ?? mod) as SharpFactory;
      const out = await sharp(raw)
        .rotate()
        .resize({ width: 360, height: 360, fit: "cover", position: "centre" })
        .flatten({ background: "#ffffff" })
        .toColourspace("srgb")
        .jpeg({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
      return {
        data: out.data,
        width: out.info.width,
        height: out.info.height,
        colorSpace: out.info.channels === 1 ? "DeviceGray" : "DeviceRGB",
      };
    } catch {
      // sharp unavailable or unsupported input -> try raw JPEG passthrough
    }

    const jpeg = parseJpeg(raw);
    if (jpeg && (jpeg.components === 1 || jpeg.components === 3) && jpeg.width > 0 && jpeg.height > 0) {
      return {
        data: raw,
        width: jpeg.width,
        height: jpeg.height,
        colorSpace: jpeg.components === 1 ? "DeviceGray" : "DeviceRGB",
      };
    }
    return null;
  } catch (err) {
    console.error("[PdfPhoto] Unable to load photograph:", err);
    return null;
  }
}
