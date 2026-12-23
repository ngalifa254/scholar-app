/**
 * The `__session` cookie: its name, its signing key, and the two operations on
 * it — mint one, and verify one.
 *
 * Deliberately free of Firestore and Storage imports so that `src/proxy.ts` can
 * verify a cookie on every request without pulling the REST client, the service
 * account or `server-only` into the proxy bundle. `staff-auth.ts` builds the
 * full session on top of this by adding the `admins/{uid}` lookup.
 *
 * The cookie must stay named `__session`: Firebase Hosting forwards no other
 * cookie to a backend, and the app is served through the website's Hosting
 * rewrite at `/admin/scholarships`.
 */

import { jwtVerify, SignJWT } from "jose";

export const STAFF_SESSION_COOKIE = "__session";
export const STAFF_SESSION_MAX_AGE_SECONDS = 5 * 24 * 60 * 60;

const SESSION_ISSUER = "wahome-foundation-student-center";
const SESSION_AUDIENCE = "wahome-foundation-staff";

/** The claims carried in the cookie, before the team list is consulted. */
export type StaffSessionClaims = {
  uid: string;
  email: string;
  auth_time: number;
  iat: number;
  exp: number;
};

/**
 * The HMAC key. A dedicated secret, not the service-account JSON: a signing key
 * and a Google credential have different lifetimes, and rotating the credential
 * should not sign every member of staff out. Set `SESSION_SECRET` to at least
 * 32 random bytes; there is no default, because a guessable key here would let
 * anyone mint a staff session.
 */
function sessionSigningKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "SESSION_SECRET is not configured, or is shorter than 32 characters. It signs the __session cookie; see .env.example."
    );
  }
  return new TextEncoder().encode(secret);
}

export async function createStaffSessionToken(claims: {
  uid: string;
  email: string;
  auth_time: number;
}) {
  return new SignJWT({ email: claims.email, auth_time: claims.auth_time })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(SESSION_ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setSubject(claims.uid)
    .setIssuedAt()
    .setExpirationTime(`${STAFF_SESSION_MAX_AGE_SECONDS}s`)
    .sign(sessionSigningKey());
}

/**
 * Why a cookie did not verify. A short code, safe to log: it names the kind of
 * failure and never the token, the claims or the key. `jose`'s own error codes
 * are passed through (`ERR_JWS_SIGNATURE_VERIFICATION_FAILED`, `ERR_JWT_EXPIRED`,
 * `ERR_JWT_CLAIM_VALIDATION_FAILED`, `ERR_JWS_INVALID` and so on), because they
 * distinguish a wrong key from an expired cookie from junk.
 */
export type SessionVerifyFailure =
  | "NO_COOKIE"
  | "NO_SIGNING_KEY"
  | "MALFORMED_PAYLOAD"
  | `ERR_${string}`
  | "UNKNOWN";

export type SessionVerifyResult =
  | { ok: true; claims: StaffSessionClaims }
  | { ok: false; reason: SessionVerifyFailure };

/**
 * Checks the signature, the issuer, the audience and the expiry, and reports
 * why when it fails — a forged cookie, one signed with a rotated key, an
 * expired one, or junk. Says nothing about whether the person still has
 * access: that is `resolveStaffAccess`.
 */
export async function verifyStaffSessionCookie(token: string): Promise<SessionVerifyResult> {
  let key: Uint8Array;
  try {
    key = sessionSigningKey();
  } catch {
    // Distinguished from a bad signature: the cookie may be perfectly good and
    // the server simply has no SESSION_SECRET to check it against.
    return { ok: false, reason: "NO_SIGNING_KEY" };
  }

  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE,
      requiredClaims: ["sub", "email", "auth_time", "iat", "exp"],
    });

    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.auth_time !== "number" ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number"
    ) {
      return { ok: false, reason: "MALFORMED_PAYLOAD" };
    }

    return {
      ok: true,
      claims: {
        uid: payload.sub,
        email: payload.email,
        auth_time: payload.auth_time,
        iat: payload.iat,
        exp: payload.exp,
      },
    };
  } catch (cause) {
    const code = (cause as { code?: unknown } | null)?.code;
    return { ok: false, reason: typeof code === "string" ? (code as SessionVerifyFailure) : "UNKNOWN" };
  }
}

/**
 * Every value sent for the session cookie, in the order the browser sent them.
 *
 * A browser sends one `Cookie` header holding one entry per stored cookie, and
 * two cookies may share a name when they differ by path or domain. That happens
 * here whenever a cookie set before the move to `/admin/scholarships` (path `/`)
 * is still stored alongside a fresh one (path `/admin/scholarships`).
 *
 * This has to parse the header itself. Both `request.cookies.get` and
 * `cookies()` from `next/headers` key their store by name, so a repeated name
 * collapses to **one** value -- the last one in the header. RFC 6265 has the
 * browser send the longer, more specific path *first*, so the value those APIs
 * return is the stale one, and the fresh cookie is never seen.
 */
export function sessionCookieValues(cookieHeader: string | null | undefined): string[] {
  if (!cookieHeader) return [];
  const prefix = `${STAFF_SESSION_COOKIE}=`;
  return cookieHeader
    .split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith(prefix))
    .map((entry) => entry.slice(prefix.length))
    .filter(Boolean);
}

/**
 * Verifies whichever of the sent session cookies is genuine, so that a stale
 * duplicate cannot mask a good one and the header's order never decides the
 * outcome. Trying each in turn concedes nothing: a candidate is accepted only
 * if it carries a valid signature, which a forger could not produce for one
 * cookie or for ten. On failure it reports the first reason seen, which is the
 * one for the most specific cookie.
 */
export async function verifyStaffSessionCookies(
  cookieHeader: string | null | undefined
): Promise<SessionVerifyResult> {
  const values = sessionCookieValues(cookieHeader);
  if (values.length === 0) return { ok: false, reason: "NO_COOKIE" };

  let firstFailure: SessionVerifyFailure | null = null;
  for (const value of values) {
    const result = await verifyStaffSessionCookie(value);
    if (result.ok) return result;
    firstFailure ??= result.reason;
  }
  return { ok: false, reason: firstFailure ?? "UNKNOWN" };
}
