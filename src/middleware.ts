import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME =
  process.env.SESSION_COOKIE_NAME || "gr_admin_session";
const CUSTOMER_BANK_SESSION_COOKIE_NAME =
  process.env.CUSTOMER_BANK_SESSION_COOKIE_NAME || "gr_customer_bank_session";

function getSecretString(): string {
  return (
    process.env.JWT_SECRET ||
    "growth-realtech-dev-fallback-secret-change-in-production-64chars"
  );
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function verifyHs256JwtEdge(
  token: string
): Promise<{ valid: boolean; role: string | null }> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return { valid: false, role: null };
    const [headerB64, payloadB64, sigB64] = parts;

    const headerJson = JSON.parse(
      new TextDecoder().decode(base64UrlToUint8Array(headerB64))
    ) as { alg?: string };
    if (headerJson.alg !== "HS256") return { valid: false, role: null };

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(getSecretString()),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const sig = base64UrlToUint8Array(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sig as BufferSource,
      data
    );
    if (!valid) return { valid: false, role: null };

    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlToUint8Array(payloadB64))
    ) as { exp?: number; sub?: string; role?: string };

    if (!payload.sub) return { valid: false, role: null };
    if (typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) {
      return { valid: false, role: null };
    }
    return { valid: true, role: payload.role || null };
  } catch {
    return { valid: false, role: null };
  }
}

function applyNoIndex(res: NextResponse, noStore = false) {
  res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  if (noStore) {
    res.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate");
  }
  return res;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const cbToken = request.cookies.get(CUSTOMER_BANK_SESSION_COOKIE_NAME)?.value;
  const reqHeaders = new Headers(request.headers);
  reqHeaders.set("x-cb-pathname", pathname);

  // 1. Public shared client submission form (/customer/data/bank/form/[token]) -> no admin login needed, but always noindex
  if (pathname.startsWith("/customer/data/bank/form/")) {
    return applyNoIndex(NextResponse.next({ request: { headers: reqHeaders } }), true);
  }

  // 2. Customer Data Bank protected routes (/customer/data/bank*) — uses its OWN dedicated session cookie
  if (pathname.startsWith("/customer/data/bank")) {
    if (pathname === "/customer/data/bank/login") {
      return applyNoIndex(NextResponse.next({ request: { headers: reqHeaders } }), true);
    }

    if (!cbToken) {
      const loginUrl = new URL("/customer/data/bank/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return applyNoIndex(NextResponse.redirect(loginUrl), true);
    }

    const verified = await verifyHs256JwtEdge(cbToken);
    if (verified.valid) {
      return applyNoIndex(NextResponse.next({ request: { headers: reqHeaders } }), true);
    }

    const loginUrl = new URL("/customer/data/bank/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    const res = NextResponse.redirect(loginUrl);
    res.cookies.delete(CUSTOMER_BANK_SESSION_COOKIE_NAME);
    return applyNoIndex(res, true);
  }

  // 3. Existing Admin CMS routes (/admin*)
  if (pathname.startsWith("/admin")) {
    if (pathname === "/admin/login") {
      if (token) {
        const verified = await verifyHs256JwtEdge(token);
        if (verified.valid) {
          const target =
            verified.role === "customer_data_bank_user"
              ? "/customer/data/bank"
              : "/admin";
          return applyNoIndex(NextResponse.redirect(new URL(target, request.url)));
        }
      }
      return applyNoIndex(NextResponse.next({ request: { headers: reqHeaders } }));
    }

    if (!token) {
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return applyNoIndex(NextResponse.redirect(loginUrl));
    }

    const verified = await verifyHs256JwtEdge(token);
    if (verified.valid) {
      // Dedicated CUSTOMER_DATA_BANK_USER must NEVER access unrelated website admin CMS
      if (verified.role === "customer_data_bank_user") {
        return applyNoIndex(
          NextResponse.redirect(new URL("/customer/data/bank", request.url))
        );
      }
      return applyNoIndex(NextResponse.next({ request: { headers: reqHeaders } }));
    }

    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    const res = NextResponse.redirect(loginUrl);
    res.cookies.delete(SESSION_COOKIE_NAME);
    return applyNoIndex(res);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/customer/data/bank/:path*", "/customer/data/bank"],
};
