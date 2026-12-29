/**
 * The status values each record type accepts, and the guards that check them.
 *
 * Pure and free of server imports, so both a server action and the browser can
 * use the same list. They were inline arrays in two places before, which is how
 * `updateApplicantStatus` came to accept any string at all while its bulk
 * counterpart checked.
 */

import type { ApplicantStatus, ScholarStatus } from "@/types";

export const APPLICANT_STATUSES = ["pending", "reviewed", "selected", "rejected"] as const;

/** Every scholar status, including the two that are not a plain field update. */
export const SCHOLAR_STATUSES = ["active", "completed", "deferred", "archived", "withdrawn"] as const;

/**
 * The scholar statuses a bulk change may set. `archived` is excluded on
 * purpose: archiving copies the scholar into past beneficiaries and deletes the
 * original, which is not a batched write. `withdrawn` is not offered in the
 * action bar.
 */
export const BULK_SCHOLAR_STATUSES = ["active", "completed", "deferred"] as const;

export function isApplicantStatus(value: unknown): value is ApplicantStatus {
  return (APPLICANT_STATUSES as readonly unknown[]).includes(value);
}

export function isScholarStatus(value: unknown): value is ScholarStatus {
  return (SCHOLAR_STATUSES as readonly unknown[]).includes(value);
}

export function isBulkScholarStatus(value: unknown): value is ScholarStatus {
  return (BULK_SCHOLAR_STATUSES as readonly unknown[]).includes(value);
}
