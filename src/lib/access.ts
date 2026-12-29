/**
 * Who may take which action.
 *
 * A stopgap, not the full permission model: the names below are the ones the
 * access-control audit proposed, so that the later, finer-grained model can
 * adopt them unchanged, but today every one of them is simply superadmin-only.
 * The point of the indirection is that each call site states *what* it is
 * guarding instead of repeating `role === "superadmin"`, and that there is one
 * table to change when a permission moves.
 *
 * Deliberately free of Firestore, Storage and `server-only` imports: the table
 * is a pure function of the role, so it can be unit-tested, used from the
 * proxy, and imported by client components to hide a control.
 *
 * Hiding a control is never the check. Every permission here is also enforced
 * in the server action or page that performs the action, because a server
 * action is a public endpoint.
 */

import type { StaffRole } from "./team-rules";

export const PERMISSIONS = [
  /** Delete one applicant record. */
  "applicants.delete",
  /** Delete every applicant record at once. */
  "applicants.purge",
  /** Delete one scholar record. */
  "scholars.delete",
  /** Archive a scholar: copies them into past beneficiaries and deletes the scholar. */
  "scholars.archive",
  /** Delete one past beneficiary record. */
  "beneficiaries.delete",
  /** Delete a form template or a managed file, and the Storage object behind it. */
  "resources.delete",
  /** Delete records in bulk from a list's action bar. */
  "records.bulk_delete",
  /** Change programme dates, the intake quota, org details and the scoring weights. */
  "settings.edit",
  /** Rewrite `total_score` on every applicant. */
  "scoring.recompute",
  /** Add and remove members of the shared `admins` collection. */
  "team.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * The whole model, for now: a superadmin may do all of it and a staff member
 * none of it. Staff keep everything not named here — reading every record,
 * creating, editing, uploading documents, changing a single status, bulk
 * status changes and exporting.
 */
const ROLE_PERMISSIONS: ReadonlyMap<StaffRole, ReadonlySet<Permission>> = new Map([
  ["staff", new Set<Permission>()],
  ["superadmin", new Set<Permission>(PERMISSIONS)],
]);

/**
 * Whether a role may take an action. Anything that is not one of the two known
 * roles is refused.
 *
 * A Map rather than an object, because `role` comes from a Firestore document
 * that a person edits by hand: on an object literal, a role of `"__proto__"`
 * or `"constructor"` reaches `Object.prototype` and throws on `.has` instead
 * of being refused. A `Map` has no such keys.
 */
export function can(role: StaffRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS.get(role)?.has(permission) ?? false;
}

/**
 * The message a refused action returns. Written for the person who hit it, so
 * it says who can do the thing rather than what the permission is called.
 */
export const PERMISSION_DENIED: Record<Permission, string> = {
  "applicants.delete": "Only a superadmin can delete an applicant.",
  "applicants.purge": "Only a superadmin can clear all applicants.",
  "scholars.delete": "Only a superadmin can delete a scholar.",
  "scholars.archive": "Only a superadmin can archive a scholar.",
  "beneficiaries.delete": "Only a superadmin can delete a past beneficiary.",
  "resources.delete": "Only a superadmin can delete a file.",
  "records.bulk_delete": "Only a superadmin can delete records in bulk.",
  "settings.edit": "Only a superadmin can change programme and scoring settings.",
  "scoring.recompute": "Only a superadmin can recompute every applicant's score.",
  "team.manage": "You do not have permission to manage the team.",
};
