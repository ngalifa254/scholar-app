import { NextRequest, NextResponse } from "next/server";
import { checkIdTokenNotRevoked, verifyFirebaseIdToken } from "@/lib/firebase-token";
import { isAllowedOrigin } from "@/lib/request-origin";
import { BASE_PATH } from "@/lib/base-path";
import {
  createStaffSessionToken,
  resolveStaffAccess,
  STAFF_SESSION_COOKIE,
  STAFF_SESSION_MAX_AGE_SECONDS,
} from "@/lib/staff-auth";

export const runtime = "nodejs";

/**
 * Scoped to the app's own mount point, so the cookie is not sent with every
 * request to the rest of wahomefoundation.com. Every route that needs it --
 * the pages, the server actions, `/api/files` and this route -- lives under
 * the base path. The name stays `__session`: Firebase Hosting forwards no
 * other cookie to a backend.
 */
const SESSION_COOKIE_PATH = BASE_PATH || "/";

/**
 * How long after someone actually authenticated this route will still mint a
 * session from their ID token.
 *
 * It was five minutes, which assumed the only way here was the sign-in form a
 * moment earlier. The Student Center now shares the origin
 * `wahomefoundation.com` and therefore the Firebase Auth browser session with
 * the website's admin dashboard, so staff arrive already signed in, having
 * authenticated whenever they started their shift. At five minutes every one of
 * those arrivals was refused with AUTHENTICATION_TOO_OLD.
 *
 * Twelve hours covers a working day without making the window open-ended. The
 * freshness check was never the access check: `verifyFirebaseIdToken` proves
 * Google signed the token, `checkIdTokenNotRevoked` proves the account is not
 * disabled and its sessions were not revoked, and `resolveStaffAccess` proves
 * the person is still on the team. All three still run, on every call.
 */
const MAX_AUTH_AGE_SECONDS = 12 * 60 * 60;

/** Clock skew allowed on a token that claims to have been minted in the future. */
const MAX_AUTH_SKEW_SECONDS = 60;

/**
 * Refuses with a code, and logs the code.
 *
 * Codes only: never the token, the uid, the email or the claims. Without the
 * log a refusal is invisible on the server, and every one of them looks the
 * same to the browser, which is deliberate — the caller is told to sign in,
 * not which of the checks it failed.
 */
function refuse(code: string, error: string, status: number) {
  console.warn(`[api/auth/session] refused (${code})`);
  return NextResponse.json({ code, error }, { status });
}

export async function POST(request: NextRequest) {
  try {
    if (!isAllowedOrigin(request)) {
      return refuse("INVALID_REQUEST_ORIGIN", "Invalid request origin.", 403);
    }

    const body = await request.json();
    if (typeof body?.idToken !== "string" || body.idToken.length > 10_000) {
      return refuse("MISSING_SIGN_IN_TOKEN", "Sign-in token is missing.", 400);
    }

    const { payload, uid } = await verifyFirebaseIdToken(body.idToken);
    const now = Date.now() / 1000;
    const authTime = Number(payload.auth_time ?? 0);
    if (
      !Number.isFinite(authTime) ||
      now - authTime > MAX_AUTH_AGE_SECONDS ||
      authTime > now + MAX_AUTH_SKEW_SECONDS
    ) {
      return refuse("AUTHENTICATION_TOO_OLD", "Please sign in again.", 401);
    }

    // Disabled accounts and revoked sessions, which a valid signature cannot
    // rule out. It matters more now the window above is twelve hours: this is
    // what stops a token minted before a revocation from still being spent.
    const revoked = await checkIdTokenNotRevoked(uid, authTime);
    if (revoked) {
      return refuse(revoked, "Please sign in again.", 401);
    }

    const email = typeof payload.email === "string" ? payload.email : undefined;
    if (!email || !(await resolveStaffAccess(uid))) {
      return refuse("STAFF_ACCESS_DENIED", "This account is not authorized for Student Center.", 403);
    }

    const sessionCookie = await createStaffSessionToken({
      uid,
      email,
      auth_time: authTime,
    });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(STAFF_SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: SESSION_COOKIE_PATH,
      maxAge: STAFF_SESSION_MAX_AGE_SECONDS,
    });
    return response;
  } catch (error) {
    // Details stay in the server log; the browser gets nothing specific, since
    // the cause can be a misconfigured service account or an upstream failure.
    console.error("[api/auth/session] Could not create the staff session:", error);
    return NextResponse.json({
      code: "SESSION_CREATE_FAILED",
      error: "Could not complete sign-in. Please try again.",
    }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!isAllowedOrigin(request)) {
      return refuse("INVALID_REQUEST_ORIGIN", "Invalid request origin.", 403);
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(STAFF_SESSION_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: SESSION_COOKIE_PATH,
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error("[api/auth/session] Could not clear the staff session:", error);
    return NextResponse.json({
      code: "SESSION_CLEAR_FAILED",
      error: "Could not complete sign-out. Please try again.",
    }, { status: 500 });
  }
}
