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
