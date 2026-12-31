import { academicBandForScore, isKjseaComplete, kjseaAcademicScore } from "./kjsea";
import type { AcademicMerit, Applicant } from "@/types";

/**
 * What the screens call an applicant with neither source of academic merit.
 *
 * One constant so the list, the quick-look sheet and the profile cannot drift
 * into three different wordings for the same state.
 */
export const ACADEMIC_INCOMPLETE_LABEL = "Academic results incomplete";

export const CHILD_STATUS_LABELS: Record<string, string> = {
  double_orphan: "Double Orphan",
  single_orphan: "Single Orphan",
  child_of_disabled: "Child of Disabled Parent",
  guardian_only: "Raised by Guardian",
  both_parents: "Both Parents Present",
};

export const ACADEMIC_LABELS: Record<string, string> = {
  ee: "Exceeds Expectation (EE)",
  me: "Meets Expectation (ME)",
  ae: "Approaches Expectation (AE)",
  be: "Below Expectation (BE)",
};

export const CHARACTER_LABELS: Record<string, string> = {
  excellent: "Excellent",
  good: "Good",
  average: "Average",
  below_average: "Below Average",
};

export const RECOMMENDATION_LABELS: Record<string, string> = {
  strongly_recommend: "Strongly Recommend",
  recommend: "Recommend",
  neutral: "Neutral",
  not_recommend: "Do Not Recommend",
};

export const CHILD_STATUS_SCORES: Record<string, number> = {
  double_orphan: 100,
  single_orphan: 75,
  child_of_disabled: 60,
  guardian_only: 50,
  both_parents: 30,
};

export const ACADEMIC_SCORES: Record<string, number> = {
  ee: 100,
  me: 70,
  ae: 45,
  be: 20,
};

export const CHARACTER_SCORES: Record<string, number> = {
  excellent: 100,
  good: 75,
  average: 50,
  below_average: 25,
};

type ScoringInput = Pick<
  Applicant,
  | "childStatus"
  | "academicMerit"
  | "kjseaGrades"
  | "characterLeadership"
  | "hardshipChronicallyIll"
  | "hardshipDistanceToSchool"
  | "hardshipHeavyChores"
  | "hardshipNoCleanWater"
>;

/** The four weights as percentages. They are expected to add up to 100. */
export interface ScoreWeights {
  readonly childStatus: number;
  readonly academic: number;
  readonly character: number;
  readonly hardship: number;
}

/**
 * The weights `computeScore` uses when it is given none: what `settings/1`
 * starts out holding.
 */
export const DEFAULT_WEIGHTS: ScoreWeights = {
  childStatus: 40,
  academic: 30,
  character: 20,
  hardship: 10,
};

/**
 * Academic merit, 0–100.
 *
 * Three cases, in order:
 *
 * 1. All nine learning areas graded -- the KJSEA points.
 * 2. Otherwise a stored CBC level, if the record has one. **Read-only now**:
 *    nothing in the app sets this field any more, but a record entered before
 *    KJSEA grades existed keeps the score it always had, and only moves once
 *    somebody enters the ninth grade.
 * 3. Otherwise **0**, and `isAcademicIncomplete` says so. A new applicant
 *    starts here and stays here until their result sheet is finished. Zero is
 *    the honest number: it is not that they did badly, it is that nothing has
 *    been recorded, and the screens say which of the two it is rather than
 *    leaving the score to imply it.
 */
export function academicScore(applicant: Pick<ScoringInput, "academicMerit" | "kjseaGrades">): number {
  const fromGrades = kjseaAcademicScore(applicant.kjseaGrades);
  if (fromGrades !== null) return fromGrades;
  return ACADEMIC_SCORES[applicant.academicMerit] ?? 0;
}

/**
 * Whether there is nothing to score academic merit from: fewer than nine
 * learning areas graded, and no CBC level on the record either.
 *
 * The one place that question is asked. `academicScore` returns 0 for these
 * applicants, and 0 is also a legitimate answer for nobody -- so the screens
 * ask this rather than testing the score against zero.
 */
export function isAcademicIncomplete(
  applicant: Pick<ScoringInput, "academicMerit" | "kjseaGrades">
): boolean {
  if (isKjseaComplete(applicant.kjseaGrades)) return false;
  return !(applicant.academicMerit in ACADEMIC_SCORES);
}

/**
 * The achievement band academic merit falls in, for an applicant of either
 * kind.
 *
 * Derived from the same score the ranking uses, so the band a list filters on
 * can never disagree with the number the list sorts by. An applicant with no
 * grades bands from their CBC level's score, which puts each of the four
 * levels back in its own band.
 */
export function academicBand(
  applicant: Pick<ScoringInput, "academicMerit" | "kjseaGrades">
): AcademicMerit {
  return academicBandForScore(academicScore(applicant));
}

/**
 * Whether academic merit came from KJSEA points rather than the CBC level.
 *
 * True only for a finished result sheet. A part-entered one is scored from the
 * level, so it answers false -- the same as a sheet nobody has touched.
 */
export function scoredFromKjsea(applicant: Pick<ScoringInput, "kjseaGrades">): boolean {
  return isKjseaComplete(applicant.kjseaGrades);
}

/** How many hardship flags are set, and what they are worth: 25 each, capped at 100. */
export function hardshipScore(
  applicant: Pick<
    ScoringInput,
    | "hardshipChronicallyIll"
    | "hardshipDistanceToSchool"
    | "hardshipHeavyChores"
    | "hardshipNoCleanWater"
  >
): number {
  const count = [
    applicant.hardshipChronicallyIll,
    applicant.hardshipDistanceToSchool,
    applicant.hardshipHeavyChores,
    applicant.hardshipNoCleanWater,
  ].filter(Boolean).length;
  return Math.min(100, count * 25);
}

/** Each dimension on its own 0–100 scale, before the weights are applied. */
export function scoreDimensions(applicant: ScoringInput) {
  return {
    childStatus: CHILD_STATUS_SCORES[applicant.childStatus] ?? 0,
    academic: academicScore(applicant),
    character: CHARACTER_SCORES[applicant.characterLeadership] ?? 0,
    hardship: hardshipScore(applicant),
  };
}

/**
 * The weighted total, 0–100.
 *
 * One function for every caller: the forms score a single applicant with the
 * defaults, and `recomputeAllScores` passes the weights saved in
 * `settings/1`. It used to be two -- this and a copy inlined in the action --
 * which is how a change to the academic dimension could land in one and not
 * the other.
 */
export function computeScore(
  applicant: ScoringInput,
  weights: ScoreWeights = DEFAULT_WEIGHTS
): number {
  const dimensions = scoreDimensions(applicant);
  return Math.round(
    dimensions.childStatus * (weights.childStatus / 100) +
    dimensions.academic * (weights.academic / 100) +
    dimensions.character * (weights.character / 100) +
    dimensions.hardship * (weights.hardship / 100)
  );
}
