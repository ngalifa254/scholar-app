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
import { deniedMessage } from "./access";
import { isUsableRoleId } from "./role-ids";
import {
  customRoleIds,
  readRoleIds,
  readRolePermissions,
  resolvePermissions,
  type AdminPermissionRecord,
  type Permission,
} from "./permissions";

export {
  STAFF_SESSION_COOKIE,
  STAFF_SESSION_MAX_AGE_SECONDS,
  createStaffSessionToken,
};

export type StaffAccess = {
  /** The legacy single-role field, still the only role the UI shows. */
  role: StaffRole;
  /** The role ids on the record, empty before the migration runs. */
  roles: readonly string[];
  /** Everything this account may do, resolved from the roles above. */
  permissions: ReadonlySet<Permission>;
  canManageTeam: boolean;
  /** From the `admins` record. */
  displayName: string;
};

export type StaffSession = StaffSessionClaims & StaffAccess;

/**
 * Decides who may use the Student Center, and what they may do inside it.
 *
 * Admission is a record in the shared `admins` collection, which is also the
 * website dashboard's team list, and nothing else. Every admin may use the
 * Student Center; there is no per-person scholarships permission.
 *
 * There is no email allowlist any more. `FIREBASE_STAFF_EMAILS` used to let an
 * address in without an `admins` record, which meant access could be granted by
 * editing an environment variable, outside the team screen and its audit trail,
 * and that an address removed from the team was still let in until someone
 * remembered to edit the variable too.
 *
 * What they may *do* is resolved here too, by `resolvePermissions` in
 * `permissions.ts`, from the record's `roles` array and -- only for a role id
 * this app does not define in code -- the `roles` collection. The rules, in
 * the order they are applied:
 *
 * - a superadmin, by either the legacy `role` field or the `superadmin` role
 *   id, holds every permission in the catalogue;
 * - otherwise the role ids are unioned, a built-in id answering from code and
 *   any other from `roles/{roleId}`;
 * - a record with no usable `roles` array falls back to the legacy `role`,
 *   so an account works unchanged before the migration reaches it;
 * - anything else -- an unknown role id, a role document that is missing or
 *   empty -- resolves to no permissions at all, and is refused.
 *
 * Two reads at most, and one for every account this app has today: the
 * built-in roles are answered from code, so the `roles` collection is touched
 * only by a record naming an id that is not built in.
 */
export async function resolveStaffAccess(uid: string): Promise<StaffAccess | null> {
  const db = await getStaffFirestore();
  const record = await db.collection("admins").doc(uid).get();
  if (!record.exists) return null;
  const data = record.data() as AdminPermissionRecord & { displayName?: unknown };
  const role = data.role;
  if (!isStaffRole(role)) return null;

  /*
   * Only an id this app does not define in code needs a read, and only one
   * that could be a document id at all: these come from a field edited by
   * hand, and `firebase-rest.ts` builds a URL out of them. See `role-ids.ts`.
   */
  const pending = customRoleIds(data).filter(isUsableRoleId);
  let customRoles: Map<string, readonly string[]> | undefined;
  if (pending.length > 0) {
    customRoles = new Map<string, readonly string[]>();
    const roleDocs = await Promise.all(
      pending.map((roleId) => db.collection("roles").doc(roleId).get())
    );
    for (const roleDoc of roleDocs) {
      if (!roleDoc.exists) continue;
      customRoles.set(roleDoc.id, readRolePermissions(roleDoc.data()?.permissions));
    }
  }

  const permissions = resolvePermissions(data, customRoles);
  // A record whose roles resolve to nothing is not an admin as far as the
  // server is concerned, so it is not one here either. Refusing the session
  // outright beats admitting someone to a shell where every action fails.
  if (permissions.size === 0) return null;

  const name = typeof data.displayName === "string" ? data.displayName.trim() : "";
  // Derived, never a constant. It was hardcoded `true`, which made /team's
  // redirect unreachable and let any admin add and remove team members -- and
  // removing one deletes their Firebase Auth account, so it ended their access
  // to the website's dashboard as well.
  return {
    role,
    roles: readRoleIds(data),
    permissions,
    canManageTeam: permissions.has("team.manage"),
    displayName: name,
  };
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

/**
 * The guard a server action opens with. Returns `null` when the caller may go
 * ahead, and the `{ error }` for the action to return when they may not.
 *
 * Every `"use server"` export is a public endpoint, so this has to run inside
 * the action itself. A staff session is not enough and never was:
 * `getStaffFirestore()` answers "is this anybody at all", which is a different
 * question from "may this person delete a child's record".
 *
 * The permissions are resolved per request, not read off the session cookie.
 * The cookie says who someone is; what they may do is whatever the `admins`
 * record says right now, so that removing a role takes effect on the next
 * action rather than when the cookie expires. `getStaffSession` is cached for
 * the request, so several guards in one action cost one read between them.
 */
export async function requirePermission(
  permission: Permission
): Promise<{ error: string } | null> {
  const session = await getStaffSession();
  if (!session) return { error: "Sign in required." };
  if (!session.permissions.has(permission)) return { error: deniedMessage(permission) };
  return null;
}

/**
 * The guard a *page* opens with: a staff session that also holds `permission`,
 * or a redirect to the dashboard.
 *
 * The sidebar hides an entry a role cannot open, but that is not the control
 * any more than hiding a Delete button is -- the URL is still typeable, and
 * three of these pages render on the client and fetch nothing, so without this
 * they would have no check of their own at all. The dashboard is the landing
 * spot because every role that gets a session can read it.
 */
export async function requirePageAccess(permission: Permission): Promise<StaffSession> {
  const session = await requireStaffSession();
  if (!session.permissions.has(permission)) redirect("/");
  return session;
}
