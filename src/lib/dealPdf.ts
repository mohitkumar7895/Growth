import type { PdfPhoto } from "./pdfPhoto";

/**
 * Zero-dependency A4 PDF generator for Growth Realtech Deal Summary & Profile 360 downloads.
 * Pure PDF 1.4 Type1 Helvetica fonts, automatic wrapping, multi-page pagination and
 * optional JPEG photograph (DCTDecode) in the header banner.
 */

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN_X = 44;
const VALUE_X = MARGIN_X + 145;
// Uppercase Helvetica is ~6.8pt/char at 9.5pt; 50 chars keeps every line inside the page.
const WRAP_CHARS = 50;

function sanitizePdfText(raw: string): string {
  return String(raw || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u00B7\u2022]/g, "|")
    .replace(/\u20B9/g, "Rs.")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .trim();
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return ["-"];
  const words = clean.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars) {
      if (line) lines.push(line.trim());
      if (w.length > maxChars) {
        let rest = w;
        while (rest.length > maxChars) {
          lines.push(rest.slice(0, maxChars));
          rest = rest.slice(maxChars);
        }
        line = rest;
      } else {
        line = w;
      }
    } else {
      line = line ? `${line} ${w}` : w;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines.length > 0 ? lines : ["-"];
}

function assemblePdf(pages: string[][], photo: PdfPhoto | null): Buffer {
  const parts: Buffer[] = [];
  const offsets: Record<number, number> = {};
  let pos = 0;
  const push = (b: Buffer | string) => {
    const buf = typeof b === "string" ? Buffer.from(b, "latin1") : b;
    parts.push(buf);
    pos += buf.length;
  };
  const writeObj = (num: number, body: string) => {
    offsets[num] = pos;
    push(`${num} 0 obj\n${body}\nendobj\n`);
  };

  push("%PDF-1.4\n");

  const imageObjNum = photo ? 5 : 0;
  const firstPageObj = photo ? 6 : 5;
  const pageObjNums = pages.map((_, i) => firstPageObj + i * 2);

  writeObj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  writeObj(
    2,
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`
  );
  writeObj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  writeObj(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  if (photo) {
    offsets[imageObjNum] = pos;
    push(
      `${imageObjNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${photo.width} /Height ${photo.height} /ColorSpace /${photo.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${photo.data.length} >>\nstream\n`
    );
    push(photo.data);
    push("\nendstream\nendobj\n");
  }

  const xobj = photo ? ` /XObject << /Im1 ${imageObjNum} 0 R >>` : "";
  pages.forEach((ops, idx) => {
    const pageObjId = firstPageObj + idx * 2;
    const contentObjId = pageObjId + 1;
    const stream = ops.join("\n");
    writeObj(
      pageObjId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobj} >> /Contents ${contentObjId} 0 R >>`
    );
    writeObj(
      contentObjId,
      `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`
    );
  });

  const totalObjs = firstPageObj + pages.length * 2;
  const xrefOffset = pos;
  push(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
  for (let n = 1; n < totalObjs; n++) {
    push(`${String(offsets[n] ?? 0).padStart(10, "0")} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return Buffer.concat(parts);
}

class PdfBuilder {
  private pages: string[][] = [];
  private ops: string[] = [];
  private y = 730;

  constructor(
    private readonly titleText: string,
    private readonly subtitleText: string,
    private readonly photo: PdfPhoto | null
  ) {
    this.header(false);
  }

  private header(continued: boolean) {
    this.ops = [];
    this.ops.push("0.047 0.200 0.137 rg");
    this.ops.push(`0 760 ${PAGE_W} 82 re f`);
    this.ops.push("0.776 0.651 0.424 rg");
    this.ops.push(`0 756 ${PAGE_W} 4 re f`);
    this.ops.push(
      `BT /F2 16 Tf 0.878 0.780 0.588 rg 1 0 0 1 ${MARGIN_X} 804 Tm (${sanitizePdfText(
        `GROWTH REALTECH - ${this.titleText}${continued ? " (CONT.)" : ""}`
      )}) Tj ET`
    );
    this.ops.push(
      `BT /F1 10 Tf 1 1 1 rg 1 0 0 1 ${MARGIN_X} 782 Tm (${sanitizePdfText(this.subtitleText)}) Tj ET`
    );
    if (this.photo && !continued) {
      const box = 66;
      const x = PAGE_W - MARGIN_X - box;
      const yy = 767;
      const ratio = this.photo.width / this.photo.height;
      const w = ratio >= 1 ? box : box * ratio;
      const h = ratio >= 1 ? box / ratio : box;
      const dx = x + (box - w) / 2;
      const dy = yy + (box - h) / 2;
      this.ops.push("1 1 1 rg");
      this.ops.push(`${x - 2} ${yy - 2} ${box + 4} ${box + 4} re f`);
      this.ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${dx.toFixed(2)} ${dy.toFixed(2)} cm /Im1 Do Q`);
      this.ops.push("0.776 0.651 0.424 RG 1.5 w");
      this.ops.push(`${x - 2} ${yy - 2} ${box + 4} ${box + 4} re S`);
    }
    this.y = 730;
  }

  private flush() {
    this.ops.push("0.85 0.85 0.85 RG 0.5 w");
    this.ops.push(`${MARGIN_X} 42 m ${PAGE_W - MARGIN_X} 42 l S`);
    this.ops.push(
      `BT /F1 8 Tf 0.45 0.45 0.45 rg 1 0 0 1 ${MARGIN_X} 28 Tm (${sanitizePdfText(
        `Generated by Growth Realtech Customer Data Bank | Strictly Confidential | Page ${this.pages.length + 1}`
      )}) Tj ET`
    );
    this.pages.push(this.ops);
  }

  ensureSpace(needed: number) {
    if (this.y - needed < 65) {
      this.flush();
      this.header(true);
    }
  }

  section(title: string) {
    this.ensureSpace(34);
    this.y -= 6;
    this.ops.push("0.965 0.969 0.949 rg");
    this.ops.push(`${MARGIN_X} ${this.y - 6} ${PAGE_W - MARGIN_X * 2} 22 re f`);
    this.ops.push("0.086 0.294 0.204 RG 1 w");
    this.ops.push(`${MARGIN_X} ${this.y - 6} m ${MARGIN_X} ${this.y + 16} l S`);
    this.ops.push(
      `BT /F2 11 Tf 0.047 0.200 0.137 rg 1 0 0 1 ${MARGIN_X + 10} ${this.y + 1} Tm (${sanitizePdfText(title)}) Tj ET`
    );
    this.y -= 24;
  }

  kv(label: string, value: string) {
    const lines = wrapText(value, WRAP_CHARS);
    this.ensureSpace(lines.length * 13 + 8);
    this.ops.push(
      `BT /F2 9.5 Tf 0.25 0.25 0.25 rg 1 0 0 1 ${MARGIN_X} ${this.y} Tm (${sanitizePdfText(label + ":")}) Tj ET`
    );
    // Every wrapped line needs its own BT ... ET block, otherwise viewers drop lines 2+.
    lines.forEach((ln, idx) => {
      this.ops.push(
        `BT /F1 9.5 Tf 0.1 0.1 0.1 rg 1 0 0 1 ${VALUE_X} ${this.y - idx * 13} Tm (${sanitizePdfText(ln)}) Tj ET`
      );
    });
    this.y -= lines.length * 13 + 6;
  }

  build(): Buffer {
    this.flush();
    return assemblePdf(this.pages, this.photo);
  }
}

export interface DealPdfPayload {
  dealCode: string;
  projectName: string;
  unitNumber: string;
  completePropertyDetails: string;
  propertyType: string;
  propertySize: string;
  dealType: string;
  dealDate: string;
  dealStatus: string;
  createdAt: string;
  remarks: string;
  salesPersons: Array<{
    code: string;
    name: string;
    phone?: string | null;
    email?: string | null;
    fatherHusbandName?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    panNumber?: string | null;
    aadhaarNumber?: string | null;
    address?: string | null;
  }>;
  participants: Array<{
    role: string;
    code: string;
    name: string;
    phone: string;
    email?: string | null;
    fatherHusbandName?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    panMasked?: string | null;
    aadhaarMasked?: string | null;
    address?: string | null;
  }>;
  photosCount: number;
  documents: Array<{ name: string; url: string }>;
}

export function generateDealSummaryPdf(payload: DealPdfPayload): Buffer {
  const pdf = new PdfBuilder(
    "DEAL SUMMARY",
    `Deal ID: ${payload.dealCode}   |   Status: ${payload.dealStatus}   |   Created: ${payload.createdAt}`,
    null
  );

  pdf.section("1. DEAL & PROPERTY INFORMATION");
  pdf.kv("Deal Code", payload.dealCode);
  pdf.kv("Project Name", payload.projectName);
  pdf.kv("Unit Number", payload.unitNumber);
  pdf.kv("Property Type", payload.propertyType);
  pdf.kv("Property Size", payload.propertySize || "-");
  pdf.kv("Deal Type", payload.dealType);
  pdf.kv("ATS Date", payload.dealDate || "Pending");
  pdf.kv("Deal Status", payload.dealStatus);
  pdf.kv("Deal Created At", payload.createdAt || "-");
  pdf.kv("Property Details", payload.completePropertyDetails || "-");
  pdf.kv("Attached Photos", `${payload.photosCount} photo(s) uploaded`);

  pdf.section("2. SALES PERSON DETAILS");
  if (payload.salesPersons.length === 0) {
    pdf.kv("Sales Person(s)", "None assigned");
  } else {
    payload.salesPersons.forEach((sp, idx) => {
      pdf.ensureSpace(150);
      pdf.kv(`Sales Person ${idx + 1}`, `${sp.code} - ${sp.name}`);
      pdf.kv("   Father / Husband", sp.fatherHusbandName || "-");
      pdf.kv("   Phone Number", sp.phone || "-");
      pdf.kv("   Email ID", sp.email || "-");
      pdf.kv("   Gender / DOB", `${sp.gender || "-"} / ${sp.dateOfBirth || "-"}`);
      pdf.kv("   PAN Number", sp.panNumber || "-");
      pdf.kv("   Aadhaar Number", sp.aadhaarNumber || "-");
      pdf.kv("   Address", sp.address || "-");
    });
  }

  pdf.section("3. BUYER & SELLER PARTICIPANTS");
  if (payload.participants.length === 0) {
    pdf.kv("Participants", "No buyers/sellers linked yet");
  } else {
    payload.participants.forEach((p, idx) => {
      pdf.ensureSpace(150);
      pdf.kv(`${idx + 1}. ${p.role}`, `${p.name} (${p.code})`);
      pdf.kv("   Father / Husband", p.fatherHusbandName || "-");
      pdf.kv("   Phone Number", p.phone || "-");
      pdf.kv("   Email ID", p.email || "-");
      pdf.kv("   Gender / DOB", `${p.gender || "-"} / ${p.dateOfBirth || "-"}`);
      pdf.kv("   PAN Number", p.panMasked || "-");
      pdf.kv("   Aadhaar Number", p.aadhaarMasked || "-");
      pdf.kv("   Address", p.address || "-");
    });
  }

  pdf.section("4. REMARKS & DOCUMENTS");
  pdf.kv("Remarks", payload.remarks || "No remarks entered.");
  if (payload.documents.length === 0) {
    pdf.kv("Documents", "No documents attached.");
  } else {
    payload.documents.forEach((doc, idx) => {
      pdf.kv(`Document ${idx + 1}`, doc.name);
    });
  }

  return pdf.build();
}

export interface Profile360PdfPayload {
  kind: "CLIENT 360" | "SALES PERSON 360";
  profileCode: string;
  name: string;
  fatherHusbandName?: string | null;
  phoneNumber: string;
  emailId?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  panNumber?: string | null;
  aadhaarNumber?: string | null;
  completeAddress?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
  hasPhoto?: boolean;
  photo?: PdfPhoto | null;
  statusText: string;
  createdAt?: string | null;
  kpis: {
    noOfDeals: number;
    lastDealDate?: string | null;
    daysSinceLastDeal?: number | null;
  };
  deals: Array<{
    dealCode: string;
    role?: string | null;
    projectName: string;
    unitNumber: string;
    propertyType: string;
    propertySize?: string | null;
    dealType: string;
    dealStatus: string;
    dealDate?: string | null;
    propertyDetails?: string | null;
    createdAt?: string | null;
    salesPersons?: string | null;
    otherParticipants?: string | null;
  }>;
}

export function generateProfile360Pdf(payload: Profile360PdfPayload): Buffer {
  const pdf = new PdfBuilder(
    `${payload.kind} PROFILE`,
    `Code: ${payload.profileCode}   |   Status: ${payload.statusText}   |   No. of Deals: ${payload.kpis.noOfDeals}`,
    payload.photo || null
  );

  pdf.section("1. PROFILE & KYC DETAILS");
  pdf.kv("Profile Code", payload.profileCode);
  pdf.kv("Full Name", payload.name);
  pdf.kv("Father / Husband Name", payload.fatherHusbandName || "-");
  pdf.kv("Phone Number", payload.phoneNumber || "-");
  pdf.kv("Email ID", payload.emailId || "-");
  pdf.kv("Gender", payload.gender || "-");
  pdf.kv("Date of Birth", payload.dateOfBirth || "-");
  pdf.kv("PAN Number", payload.panNumber || "-");
  pdf.kv("Aadhaar Number", payload.aadhaarNumber || "-");
  pdf.kv("Complete Address", payload.completeAddress || "-");
  pdf.kv("City", payload.city || "-");
  pdf.kv("District", payload.district || "-");
  pdf.kv("State", payload.state || "-");
  pdf.kv("Pincode", payload.pincode || "-");
  pdf.kv("Photo Uploaded", payload.hasPhoto ? "YES" : "NO");
  if (payload.createdAt) {
    pdf.kv("Created At", payload.createdAt);
  }

  pdf.section("2. DEAL ANALYTICS SUMMARY");
  pdf.kv("No. of Deals", String(payload.kpis.noOfDeals));
  pdf.kv("Last Deal Date", payload.kpis.lastDealDate || "No deals yet");
  pdf.kv(
    "Days Since Last Deal",
    payload.kpis.daysSinceLastDeal !== null && payload.kpis.daysSinceLastDeal !== undefined
      ? `${payload.kpis.daysSinceLastDeal} days`
      : "N/A"
  );

  pdf.section(`3. ASSOCIATED DEALS (${payload.deals.length})`);
  if (payload.deals.length === 0) {
    pdf.kv("Deals", "No deals associated yet.");
  } else {
    payload.deals.forEach((d, idx) => {
      pdf.ensureSpace(130);
      pdf.kv(
        `${idx + 1}. ${d.dealCode}`,
        `${d.projectName} - Unit ${d.unitNumber} | ${d.propertyType}${d.propertySize ? ` (${d.propertySize})` : ""}`
      );
      pdf.kv(
        "   Deal Info",
        `${d.role ? `Role: ${d.role} | ` : ""}Type: ${d.dealType} | Status: ${d.dealStatus} | ATS Date: ${d.dealDate || "-"}`
      );
      pdf.kv("   Property Details", d.propertyDetails || "-");
      pdf.kv("   Created At", d.createdAt || "-");
      pdf.kv("   Sales Person(s)", d.salesPersons || "-");
      pdf.kv("   Other Buyer/Seller", d.otherParticipants || "-");
    });
  }

  return pdf.build();
}
