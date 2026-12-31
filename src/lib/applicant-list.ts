/**
 * What the Applicants list shows: which rows survive the filters, and in what
 * order.
 *
 * Pulled out of the component so it can be tested against real applicants
 * rather than by reading the source. The list is the screen selection
 * decisions are made from, and "Export" writes exactly the rows left on it, so
 * the answer to "which rows, in what order" is worth more than a render test.
 */

import { academicBand, academicScore, isAcademicIncomplete } from "./scoring";
import type { AcademicMerit, Applicant, ApplicantStatus } from "@/types";

/** The columns the list can be ordered by. */
export type SortKey = "firstName" | "institution" | "academic" | "totalScore" | "appliedDate" | "status";

export interface ApplicantSort {
  readonly key: SortKey;
  readonly dir: "asc" | "desc";
}

export interface ApplicantFilters {
  readonly search: string;
  readonly status: ApplicantStatus | "all";
  /**
   * An achievement band, matched against `academicBand` rather than against
   * the stored CBC level: a graded applicant is banded from their KJSEA
   * points, one with only a level is banded from the level, and "ee" means
   * the same thing in both cases.
   *
   * "incomplete" is not a band. An applicant with nothing to score academic
   * merit from scores 0, and 0 bands as "be" -- which would quietly file every
   * un-entered result sheet under Below Expectation, next to the children who
   * really did score there. They answer to this filter and to no other.
   */
  readonly academic: AcademicMerit | "all" | "incomplete";
}

/** The fields a search matches on. */
function matchesSearch(applicant: Applicant, query: string): boolean {
  const q = query.toLowerCase();
  return (
    `${applicant.firstName} ${applicant.lastName}`.toLowerCase().includes(q) ||
    applicant.institution.toLowerCase().includes(q) ||
    applicant.program.toLowerCase().includes(q) ||
    applicant.email.toLowerCase().includes(q) ||
    applicant.location.toLowerCase().includes(q)
  );
}

export function filterApplicants(
  applicants: readonly Applicant[],
  filters: ApplicantFilters
): Applicant[] {
  return applicants.filter((applicant) => {
    if (filters.search && !matchesSearch(applicant, filters.search)) return false;
    if (filters.status !== "all" && applicant.status !== filters.status) return false;
    if (filters.academic === "incomplete") return isAcademicIncomplete(applicant);
    if (filters.academic !== "all") {
      if (isAcademicIncomplete(applicant)) return false;
      if (academicBand(applicant) !== filters.academic) return false;
    }
    return true;
  });
}

/**
 * What a column is ordered by.
 *
 * Academic merit sorts on the 0–100 score, the same number the ranking is
 * built from — not on the stored CBC level, which for a graded applicant is a
 * leftover, and not on raw points, which are out of a different maximum for
 * anyone whose result sheet is part-entered.
 */
function sortValue(applicant: Applicant, key: SortKey): string | number {
  if (key === "academic") return academicScore(applicant);
  return applicant[key];
}

/** Orders a list. Does not mutate the array it is given. */
export function sortApplicants(
  applicants: readonly Applicant[],
  sort: ApplicantSort
): Applicant[] {
  return [...applicants].sort((a, b) => {
    const av = sortValue(a, sort.key);
    const bv = sortValue(b, sort.key);
    if (typeof av === "number" && typeof bv === "number") {
      return sort.dir === "asc" ? av - bv : bv - av;
    }
    return sort.dir === "asc"
      ? String(av).localeCompare(String(bv))
      : String(bv).localeCompare(String(av));
  });
}

/** Filter, then order: exactly what the list renders. */
export function visibleApplicants(
  applicants: readonly Applicant[],
  filters: ApplicantFilters,
  sort: ApplicantSort
): Applicant[] {
  return sortApplicants(filterApplicants(applicants, filters), sort);
}
