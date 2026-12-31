/**
 * What a refused action says to the person who hit it.
 *
 * This file used to hold the model as well: a table mapping each of the two
 * roles to a set of permissions, read by a `can(role, permission)` function.
 * The model now lives in `permissions.ts`, the catalogue shared with the
 * website's dashboard, and is resolved per request from `admins/{uid}.roles`
 * and the `roles` collection by `requirePermission` in `staff-auth.ts`. A role
 * is no longer one of two names with a hardcoded answer, so a table keyed by
 * the role name can no longer express one.
 *
 * What is left is the wording, which is a different concern from the rule and
 * the reason this module still exists: a refusal is read by a member of staff
 * who was trying to do something, so it names who can do the thing rather than
 * which permission they lack.
 *
 * Pure, like `permissions.ts`: no Firestore, no Storage, no `server-only`.
 *
 * Hiding a control is never the check. Every permission below is enforced in
 * the server action that performs the work, because a server action is a
 * public endpoint.
 */

import type { Permission } from "./permissions";

export type { Permission };

/**
 * The permissions this app guards at a named call site today, each with the
 * sentence that call site returns.
 *
 * The catalogue is longer than this list. A permission missing from here is
 * not unguarded -- most of the catalogue describes reads and edits that any
 * admin may make, and `applicants.purge` and `records.bulk_delete` are checked
 * through their own wording below -- it simply has no action that refuses it
 * yet. `deniedMessage` falls back to a general sentence, so adding a guard
 * cannot produce an empty error.
 *
 * `team.manage` and `team.manage_superadmins` were here until /team became a
 * signpost to the website dashboard's Team & roles screen. This app has no
 * action that writes to `admins` any more, so it has nothing to say when one
 * is refused; the page redirects instead, and the dashboard does the refusing
 * with wording of its own.
 */
const MESSAGES: Partial<Record<Permission, string>> = {
  "applicants.delete": "Only a superadmin can delete an applicant.",
  "applicants.purge": "Only a superadmin can clear all applicants.",
  "scholars.delete": "Only a superadmin can delete a scholar.",
  "scholars.archive": "Only a superadmin can archive a scholar.",
  "beneficiaries.delete": "Only a superadmin can delete a past beneficiary.",
  "resources.delete": "Only a superadmin can delete a file.",
  "records.bulk_delete": "Only a superadmin can delete records in bulk.",
  "settings.edit": "Only a superadmin can change programme and scoring settings.",
  "scoring.recompute": "Only a superadmin can recompute every applicant's score.",
};

/** The permissions with wording of their own, for the tests to walk. */
export const GUARDED_PERMISSIONS = Object.keys(MESSAGES) as Permission[];

/**
 * Said to someone whose role does not carry the permission they needed.
 *
 * Deliberately vague where there is no bespoke sentence: the caller already
 * knows what they clicked, and the permission's name is of no use to them.
 */
export function deniedMessage(permission: Permission): string {
  return MESSAGES[permission] ?? "You do not have permission to do that.";
}

/**
 * The single-record delete each bulk delete also is.
 *
 * A bulk delete is not a different kind of action from deleting one record; it
 * is the same deletion, repeated. So it asks for both permissions: the one
 * that says this person may delete in bulk, and the one that says they may
 * delete from this collection at all. The catalogue has said so since the
 * website adopted `records.bulk_delete` -- "required in addition to the
 * per-collection delete permission" -- and the code used to ask only the first
 * half of it.
 *
 * No built-in role can tell the difference today, because the three
 * per-collection deletes and `records.bulk_delete` are all superadmin-only, so
 * anyone who clears the first check clears the second. The gap it closes is a
 * custom role: `resolveStaffAccess` reads any role id that is not built in
 * from `roles/{roleId}`, and a document written there may name
 * `records.bulk_delete` on its own. That role would have been able to empty a
 * collection it was never given a delete on, one selection at a time.
 */
export const BULK_DELETE_PERMISSIONS = {
  applicants: "applicants.delete",
  scholars: "scholars.delete",
  past_beneficiaries: "beneficiaries.delete",
} as const satisfies Record<string, Permission>;

/** The collections a bulk delete may empty, named as Firestore names them. */
export type BulkDeleteCollection = keyof typeof BULK_DELETE_PERMISSIONS;

/**
 * Whether a caller may bulk-delete from one collection: `null` to go ahead, or
 * the sentence to refuse them with.
 *
 * Pure and exported so the decision can be tested with a real resolved
 * permission set rather than by reading the action's source. The action is the
 * only caller; it is still the action that refuses.
 *
 * `records.bulk_delete` is asked first, because it is the one a role is most
 * likely to be missing and its wording is the more useful of the two.
 */
export function bulkDeleteRefusal(
  permissions: ReadonlySet<Permission>,
  which: BulkDeleteCollection
): string | null {
  if (!permissions.has("records.bulk_delete")) return deniedMessage("records.bulk_delete");

  const perCollection = BULK_DELETE_PERMISSIONS[which];
  if (!permissions.has(perCollection)) return deniedMessage(perCollection);

  return null;
}
