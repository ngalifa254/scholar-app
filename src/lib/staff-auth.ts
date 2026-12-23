import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getStaffFirestore } from "./firebase-rest";
import {
  STAFF_SESSION_COOKIE,
  STAFF_SESSION_MAX_AGE_SECONDS,
  createStaffSessionToken,
  verifyStaffSessionCookies,
  type StaffSessionClaims,
} from "./session-cookie";
import { isStaffRole, type StaffRole } from "./team-rules";

export {
  STAFF_SESSION_COOKIE,
  STAFF_SESSION_MAX_AGE_SECONDS,
  createStaffSessionToken,
};

export type StaffSession = StaffSessionClaims & {
  role: StaffRole;
  canManageTeam: boolean;
  /** From the `admins` record. */
  displayName: string;
};

export type StaffAccess = Pick<StaffSession, "role" | "canManageTeam" | "displayName">;

/**
 * Decides who may use the Student Center: a record in the shared `admins`
 * collection, which is also the website dashboard's team list, and nothing
 * else. Every admin may use the Student Center; there is no per-person
 * scholarships permission.
 *
 * There is no email allowlist any more. `FIREBASE_STAFF_EMAILS` used to let an
 * address in without an `admins` record, which meant access could be granted by
 * editing an environment variable, outside the team screen and its audit trail,
 * and that an address removed from the team was still let in until someone
 * remembered to edit the variable too.
 */
export async function resolveStaffAccess(uid: string): Promise<StaffAccess | null> {
  const db = await getStaffFirestore();
  const record = await db.collection("admins").doc(uid).get();
  const data = record.exists ? record.data() : undefined;
  const role = data?.role;
  if (!isStaffRole(role)) return null;
  const name = typeof data?.displayName === "string" ? data.displayName.trim() : "";
  return { role, canManageTeam: true, displayName: name };
}

// Cached per request, so one page load checks the team list once.
export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  // From the raw header, because `cookies()` collapses a repeated name to the
  // last value in it and the browser sends the stale, shorter-path cookie last.
  // See `verifyStaffSessionCookies`.
  const result = await verifyStaffSessionCookies((await headers()).get("cookie"));
  if (!result.ok) return null;
  const claims = result.claims;

  // Checked on every request so that removing someone ends their session.
  const access = await resolveStaffAccess(claims.uid);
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
