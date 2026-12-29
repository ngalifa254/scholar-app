/** Status validation, the guard `updateApplicantStatus` was missing. */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APPLICANT_STATUSES,
  BULK_SCHOLAR_STATUSES,
  SCHOLAR_STATUSES,
  isApplicantStatus,
  isBulkScholarStatus,
  isScholarStatus,
} from "./statuses";

test("the four applicant statuses are accepted", () => {
  assert.deepEqual([...APPLICANT_STATUSES], ["pending", "reviewed", "selected", "rejected"]);
  for (const status of APPLICANT_STATUSES) assert.equal(isApplicantStatus(status), true);
});

test("anything else is not an applicant status", () => {
  for (const value of [
    "", " pending", "Pending", "PENDING", "approved", "archived", "deleted",
    null, undefined, 0, 1, {}, [], ["pending"], true,
  ]) {
    assert.equal(isApplicantStatus(value), false, `${JSON.stringify(value)} should be refused`);
  }
});

test("scholar statuses: all five, and the three a bulk change may set", () => {
  for (const status of SCHOLAR_STATUSES) assert.equal(isScholarStatus(status), true);
  for (const status of BULK_SCHOLAR_STATUSES) assert.equal(isBulkScholarStatus(status), true);
  assert.equal(isScholarStatus("retired"), false);
});

test("a bulk change can never archive", () => {
  // Archiving copies the scholar into past beneficiaries and deletes the
  // original, which is neither a batched write nor a staff-level action.
  assert.equal(isBulkScholarStatus("archived"), false);
  assert.equal(isScholarStatus("archived"), true);
  assert.equal(isBulkScholarStatus("withdrawn"), false);
});
