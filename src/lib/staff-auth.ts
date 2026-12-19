import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { jwtVerify, SignJWT } from "jose";
import { getStaffFirestore } from "./firebase-rest";
import { isStaffRole, type StaffRole } from "./team-rules";

export const STAFF_SESSION_COOKIE = "__session";
export const STAFF_SESSION_MAX_AGE_SECONDS = 5 * 24 * 60 * 60;

export type StaffSession = {
  uid: string;
  email: string;
  auth_time: number;
  iat: number;
  exp: number;
  role: StaffRole;
  canManageTeam: boolean;
  /** From the `admins` record. Empty for allowlist-only accounts. */
  displayName: string;
};

export type StaffAccess = Pick<StaffSession, "role" | "canManageTeam" | "displayName">;

export function allowedStaffEmails() {
  return new Set(
    (process.env.FIREBASE_STAFF_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAllowedStaffEmail(email: string | undefined) {
  if (!email) return false;
  return allowedStaffEmails().has(email.toLowerCase());
}

/**
 * Decides who may use the Student Center. The shared `admins` collection (also
 * used by the website dashboard) comes first. FIREBASE_STAFF_EMAILS remains as
 * a fallback for accounts not added to the team yet; those cannot manage users.
 */
export async function resolveStaffAccess(uid: string, email: string | undefined): Promise<StaffAccess | null> {
  const db = await getStaffFirestore();
  const record = await db.collection("admins").doc(uid).get();
  const data = record.exists ? record.data() : undefined;
  const role = data?.role;
  if (isStaffRole(role)) {
    const name = typeof data?.displayName === "string" ? data.displayName.trim() : "";
    return { role, canManageTeam: true, displayName: name };
  }
  return isAllowedStaffEmail(email) ? { role: "staff", canManageTeam: false, displayName: "" } : null;
}

function sessionSigningKey() {
  const secret = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!secret) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not configured.");
  return new TextEncoder().encode(secret);
}

export async function createStaffSessionToken(claims: {
  uid: string;
  email: string;
  auth_time: number;
}) {
  return new SignJWT({ email: claims.email, auth_time: claims.auth_time })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer("wahome-foundation-student-center")
    .setAudience("wahome-foundation-staff")
    .setSubject(claims.uid)
    .setIssuedAt()
    .setExpirationTime(`${STAFF_SESSION_MAX_AGE_SECONDS}s`)
    .sign(sessionSigningKey());
}

// Cached per request, so one page load checks the team list once.
export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  const token = (await cookies()).get(STAFF_SESSION_COOKIE)?.value;
  if (!token) return null;

  let claims: Omit<StaffSession, keyof StaffAccess>;
  try {
    const { payload } = await jwtVerify(token, sessionSigningKey(), {
      algorithms: ["HS256"],
      issuer: "wahome-foundation-student-center",
      audience: "wahome-foundation-staff",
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

    claims = {
      uid: payload.sub,
      email: payload.email,
      auth_time: payload.auth_time,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }

  // Checked on every request so that removing someone ends their session.
  const access = await resolveStaffAccess(claims.uid, claims.email);
  return access ? { ...claims, ...access } : null;
});

export async function requireStaffSession(): Promise<StaffSession> {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  return session;
}

export async function requireStaffApiSession(): Promise<StaffSession | null> {
  return getStaffSession();
}
