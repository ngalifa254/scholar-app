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
 * Checks the signature, the issuer, the audience and the expiry. Returns the
 * claims, or null for anything that does not verify — a forged cookie, one
 * signed with a rotated key, an expired one, or junk. Says nothing about
 * whether the person still has access: that is `resolveStaffAccess`.
 */
export async function verifyStaffSessionToken(token: string): Promise<StaffSessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, sessionSigningKey(), {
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
      return null;
    }

    return {
      uid: payload.sub,
      email: payload.email,
      auth_time: payload.auth_time,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}
