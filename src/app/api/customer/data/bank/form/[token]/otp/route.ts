import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { queryOne, execute } from "@/lib/db";
import { sha256Token } from "@/lib/crypto";
import { ensureCustomerBankSchema } from "@/lib/customerBankDb";
import { sendOtpEmail } from "@/lib/mailer";
import { checkRateLimit, getClientIp, apiError } from "@/lib/security";

export const runtime = "nodejs";

function hashOtp(target: string, otp: string): string {
  const secret = process.env.JWT_SECRET || "growth-realtech-otp-secret";
  return crypto.createHmac("sha256", secret).update(`${target}:${otp}`).digest("hex");
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    await ensureCustomerBankSchema();
    const { token } = await context.params;
    if (!token || token.length < 16) {
      return NextResponse.json({ error: "Invalid link" }, { status: 404 });
    }

    const tokenHash = sha256Token(token);
    const link = await queryOne<{ id: number; status: string; expires_at: string }>(
      `SELECT id, status, expires_at FROM customer_bank_form_links WHERE token_hash = ? LIMIT 1`,
      [tokenHash]
    );
    if (
      !link ||
      !["Link Generated", "Opened"].includes(link.status) ||
      new Date(link.expires_at).getTime() < Date.now()
    ) {
      return NextResponse.json({ error: "Form link is no longer active." }, { status: 410 });
    }

    const ip = getClientIp(req);
    const body = await req.json();
    const action = String(body?.action || "send");
    const phone = String(body?.phone || "").replace(/[^\d+]/g, "");
    const email = String(body?.email || "").trim().toLowerCase();
    const target = email || phone;

    if (!target || target.length < 6) {
      return NextResponse.json(
        { error: "Please enter a valid mobile number or email for OTP verification." },
        { status: 400 }
      );
    }

    if (action === "send") {
      const limit = checkRateLimit(`cb-otp-send:${ip}:${target}`, 6, 5 * 60_000);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "Too many OTP requests. Please wait a few minutes." },
          { status: 429 }
        );
      }
      const otp = String(crypto.randomInt(100000, 999999));
      const otpHash = hashOtp(target, otp);
      const isEmail = Boolean(email);

      await execute(
        `INSERT INTO otp_verifications (channel, email, phone, otp_hash, expires_at)
         VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 5 MINUTE))`,
        [isEmail ? "email" : "phone", isEmail ? email : null, !isEmail ? phone : null, otpHash]
      );

      let delivered = false;
      if (isEmail) {
        const mailRes = await sendOtpEmail({ to: email, otp });
        delivered = mailRes.delivered;
      }

      return NextResponse.json({
        success: true,
        delivered,
        message: delivered
          ? `Verification OTP sent to ${target}.`
          : `Verification OTP generated. Use code: ${otp}`,
        ...(delivered ? {} : { demoOtp: otp }),
      });
    }

    if (action === "verify") {
      const otp = String(body?.otp || "").trim();
      if (!/^\d{6}$/.test(otp)) {
        return NextResponse.json({ error: "Enter valid 6-digit OTP" }, { status: 400 });
      }
      const col = email ? "email" : "phone";
      const rec = await queryOne<{ id: number; otp_hash: string; attempts: number }>(
        `SELECT id, otp_hash, attempts
         FROM otp_verifications
         WHERE ${col} = ? AND expires_at >= NOW()
         ORDER BY id DESC LIMIT 1`,
        [target]
      );
      if (!rec) {
        return NextResponse.json({ error: "OTP expired or not requested." }, { status: 400 });
      }
      if (rec.attempts >= 5) {
        return NextResponse.json({ error: "Maximum OTP attempts reached." }, { status: 400 });
      }

      const expected = hashOtp(target, otp);
      const a = Buffer.from(rec.otp_hash, "hex");
      const b = Buffer.from(expected, "hex");
      const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!ok) {
        await execute(`UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?`, [
          rec.id,
        ]);
        return NextResponse.json({ error: "Incorrect OTP." }, { status: 400 });
      }

      const verificationToken = crypto.randomBytes(24).toString("hex");
      await execute(
        `UPDATE otp_verifications SET is_verified = 1, verification_token = ? WHERE id = ?`,
        [verificationToken, rec.id]
      );
      return NextResponse.json({
        success: true,
        verificationToken,
        message: "Verified successfully.",
      });
    }

    return NextResponse.json({ error: "Unsupported OTP action" }, { status: 400 });
  } catch (err) {
    return apiError(err, "OTP request failed");
  }
}
