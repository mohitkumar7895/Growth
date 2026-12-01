import crypto from "crypto";

const AES_ALGO = "aes-256-gcm";
const IV_LENGTH = 12;

function getEncryptionKey(): Buffer {
  const configured = process.env.CUSTOMER_DATA_ENCRYPTION_KEY?.trim();
  if (configured) {
    // Support 64-char hex or base64 or arbitrary passphrase
    if (/^[0-9a-fA-F]{64}$/.test(configured)) {
      return Buffer.from(configured, "hex");
    }
    const b64 = Buffer.from(configured, "base64");
    if (b64.length === 32) {
      return b64;
    }
    return crypto.createHash("sha256").update(configured).digest();
  }

  // Fallback derived deterministically from JWT_SECRET only if explicit key is absent
  const fallbackSecret =
    process.env.JWT_SECRET ||
    "growth-realtech-dev-fallback-secret-change-in-production-64chars";
  if (process.env.NODE_ENV === "production") {
    console.warn(
      "[Security] CUSTOMER_DATA_ENCRYPTION_KEY is not explicitly set; using derived key fallback."
    );
  }
  return crypto.scryptSync(fallbackSecret, "growth-realtech-cb-salt-v1", 32);
}

function getHmacKey(): Buffer {
  const secret =
    process.env.CUSTOMER_DATA_HASH_KEY ||
    process.env.CUSTOMER_DATA_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    "growth-realtech-hash-fallback";
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptSensitiveText(plainText: string | null | undefined): string | null {
  const cleaned = plainText?.trim();
  if (!cleaned) return null;

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(AES_ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(cleaned, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Format: v1:<iv_b64>:<tag_b64>:<cipher_b64>
  return `v1:${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSensitiveText(cipherPayload: string | null | undefined): string | null {
  if (!cipherPayload) return null;
  if (!cipherPayload.startsWith("v1:")) return null;

  const parts = cipherPayload.split(":");
  if (parts.length !== 4) return null;

  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const iv = Buffer.from(ivB64, "base64");
    const tag = Buffer.from(tagB64, "base64");
    const data = Buffer.from(dataB64, "base64");

    const decipher = crypto.createDecipheriv(AES_ALGO, key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export function blindIndexHash(value: string | null | undefined): string | null {
  const normalized = value?.replace(/\s+/g, "").toUpperCase().trim();
  if (!normalized) return null;
  return crypto.createHmac("sha256", getHmacKey()).update(normalized).digest("hex");
}

export function sha256Token(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateSecureToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

export function normalizePan(input: string | null | undefined): string | null {
  const cleaned = input?.replace(/\s+/g, "").toUpperCase().trim();
  return cleaned ? cleaned : null;
}

export function isValidPan(pan: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan);
}

export function maskPan(input: string | null | undefined): string | null {
  const pan = normalizePan(input);
  if (!pan) return null;
  if (pan.length <= 4) return "X".repeat(pan.length);
  // Mask first 5 letters or middle letters cleanly -> e.g. XXXXX3231E
  if (pan.length === 10) {
    return `XXXXX${pan.slice(5)}`;
  }
  return `${"X".repeat(Math.max(1, pan.length - 4))}${pan.slice(-4)}`;
}

export function normalizeAadhaar(input: string | null | undefined): {
  rawDigits: string | null;
  last4: string | null;
  isMaskedOnly: boolean;
} {
  const str = (input || "").trim();
  if (!str) return { rawDigits: null, last4: null, isMaskedOnly: false };

  // Support already-masked last-4 inputs like "XXXX XXXX 1234" or "1234"
  const upper = str.toUpperCase();
  const digits = str.replace(/\D/g, "");

  if (digits.length === 12 && !upper.includes("X") && !str.includes("*")) {
    return {
      rawDigits: digits,
      last4: digits.slice(-4),
      isMaskedOnly: false,
    };
  }

  if (digits.length === 4 && (str.length === 4 || upper.includes("X") || str.includes("*"))) {
    return {
      rawDigits: null,
      last4: digits,
      isMaskedOnly: true,
    };
  }

  // Fallback for legacy non-standard length during tolerant import preview
  if (digits.length > 0) {
    return {
      rawDigits: digits,
      last4: digits.slice(-4),
      isMaskedOnly: false,
    };
  }

  return { rawDigits: null, last4: null, isMaskedOnly: false };
}

export function maskAadhaar(last4OrFull: string | null | undefined): string | null {
  const digits = (last4OrFull || "").replace(/\D/g, "");
  if (!digits) return null;
  const last4 = digits.slice(-4).padStart(4, "X");
  return `XXXX XXXX ${last4}`;
}

export function isMaskedPlaceholder(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim().toUpperCase();
  return /^X{4,}/.test(trimmed) || trimmed.includes("XXXX ") || /^\*{4,}/.test(trimmed);
}
