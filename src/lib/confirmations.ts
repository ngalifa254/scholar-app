/**
 * Phrases a dialog makes someone type out before an irreversible action runs.
 *
 * Shared by the server action and the dialog, so the two can never drift apart.
 * It lives here rather than beside the action because `src/lib/actions.ts` is a
 * `"use server"` module, and those may export only async functions.
 *
 * A typed phrase is not a permission check: anyone calling a server action
 * directly can type it too. It exists to stop a destructive action firing by
 * accident. The permission check is the `superadmin` test inside the action.
 */

/** Clearing every applicant record and the files only they own. */
export const CLEAR_APPLICANTS_CONFIRMATION = "DELETE ALL";
