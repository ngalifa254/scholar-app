/**
 * KJSEA grading: the eight achievement levels KNEC awards per learning area at
 * the end of Grade 9, and the points behind them.
 *
 * This is the single source of truth for the levels, the learning areas and
 * the arithmetic. Nothing here reads Firestore or the session: it is pure, so
 * `scoring.ts`, the server actions and the forms all agree on what a set of
 * grades is worth.
 *
 * Grades are stored per applicant in the additive `kjsea_grades` map, keyed by
 * the subject ids below. The older `academic_merit` field (EE/ME/AE/BE) is
 * left exactly as it was: an applicant with no grades entered is still scored
 * from it, so no existing score moves until someone types grades in.
 */

import type { AcademicMerit, KjseaGrades, KjseaLevel } from "@/types";

/** The most points one learning area can be worth: EE1. */
export const KJSEA_POINTS_PER_SUBJECT = 8;

export interface KjseaLevelEntry {
  /** The level as KNEC writes it, and as it is stored. */
  readonly level: KjseaLevel;
  /** 8 down to 1. */
  readonly points: number;
  /** The one-word name shown beside the level in a dropdown. */
  readonly label: string;
  /** The band the level sits in, for the sentence under a read-only grade. */
  readonly band: string;
}

/**
 * The eight levels, best first. Two levels per band: EE, ME, AE and BE each
 * split into a 1 and a 2, which is what separates KJSEA from the four-level
 * CBC assessment the old `academic_merit` field records.
 */
export const KJSEA_LEVELS: readonly KjseaLevelEntry[] = [
  { level: "EE1", points: 8, label: "Exceptional", band: "Exceeds Expectation" },
  { level: "EE2", points: 7, label: "Outstanding", band: "Exceeds Expectation" },
  { level: "ME1", points: 6, label: "Proficient", band: "Meets Expectation" },
  { level: "ME2", points: 5, label: "Competent", band: "Meets Expectation" },
  { level: "AE1", points: 4, label: "Developing", band: "Approaches Expectation" },
  { level: "AE2", points: 3, label: "Emerging", band: "Approaches Expectation" },
  { level: "BE1", points: 2, label: "Basic", band: "Below Expectation" },
  { level: "BE2", points: 1, label: "Minimal", band: "Below Expectation" },
];

const LEVELS_BY_NAME: ReadonlyMap<string, KjseaLevelEntry> = new Map(
  KJSEA_LEVELS.map((entry) => [entry.level, entry])
);

export interface KjseaSubject {
  /** The key the grade is stored under. Never rename one: records use it. */
  readonly id: string;
  readonly name: string;
}

/**
 * The nine learning areas, in the order they are shown.
 *
 * **This list must be confirmed against the official KNEC learning areas for
 * Grade 9 before anyone relies on the totals.** It is written from the senior
 * school curriculum as published and has not been checked line by line against
 * a KNEC document. The ids are what records are keyed by, so adding or
 * reordering an entry is safe; renaming an id orphans the grades already
 * stored under the old one.
 */
export const KJSEA_SUBJECTS: readonly KjseaSubject[] = [
  { id: "english", name: "English" },
  { id: "kiswahili", name: "Kiswahili (or KSL)" },
  { id: "mathematics", name: "Mathematics" },
  { id: "integrated_science", name: "Integrated Science" },
  { id: "social_studies", name: "Social Studies" },
  { id: "pre_technical", name: "Pre-Technical Studies" },
  { id: "agriculture_nutrition", name: "Agriculture & Nutrition" },
  { id: "creative_arts_sports", name: "Creative Arts & Sports" },
  { id: "religious_education", name: "Religious Education (CRE/IRE/HRE)" },
];

/** Every learning area graded: 9 × 8 points. */
export const KJSEA_MAX_POINTS = KJSEA_SUBJECTS.length * KJSEA_POINTS_PER_SUBJECT;

export function isKjseaLevel(value: unknown): value is KjseaLevel {
  return typeof value === "string" && LEVELS_BY_NAME.has(value);
}

/** The points one level is worth, or 0 for anything that is not a level. */
export function kjseaLevelPoints(level: unknown): number {
  return isKjseaLevel(level) ? LEVELS_BY_NAME.get(level)!.points : 0;
}

export function kjseaLevelEntry(level: unknown): KjseaLevelEntry | null {
  return isKjseaLevel(level) ? LEVELS_BY_NAME.get(level)! : null;
}

/**
 * Keeps only what is really a grade.
 *
 * Used on the way in from Firestore and from a form, so a hand-edited record,
 * an older shape or a renamed subject cannot throw off a total. Keys that are
 * not current learning areas are dropped from the *scoring* view of the
 * grades; the stored map keeps them, because deleting somebody's data to tidy
 * a list is not this function's call.
 */
export function parseKjseaGrades(value: unknown): KjseaGrades {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const grades: Record<string, KjseaLevel> = {};
  for (const [id, level] of Object.entries(value as Record<string, unknown>)) {
    if (isKjseaLevel(level)) grades[id] = level;
  }
  return grades;
}

/** The learning areas that carry a grade, in the order the subjects are listed. */
export function kjseaGradedSubjects(
  grades: KjseaGrades | undefined
): Array<{ subject: KjseaSubject; entry: KjseaLevelEntry }> {
  if (!grades) return [];
  return KJSEA_SUBJECTS.flatMap((subject) => {
    const entry = kjseaLevelEntry(grades[subject.id]);
    return entry ? [{ subject, entry }] : [];
  });
}

/** How many learning areas have a grade. */
export function kjseaGradedCount(grades: KjseaGrades | undefined): number {
  return kjseaGradedSubjects(grades).length;
}

/** The points earned across every graded learning area. */
export function kjseaTotalPoints(grades: KjseaGrades | undefined): number {
  return kjseaGradedSubjects(grades).reduce((total, { entry }) => total + entry.points, 0);
}

/**
 * The most the graded learning areas could have been worth: 8 a subject.
 *
 * Counted over the subjects graded, not over all nine, so a record with three
 * subjects entered is scored out of 24 rather than being punished for the six
 * that are still blank.
 */
export function kjseaAvailablePoints(grades: KjseaGrades | undefined): number {
  return kjseaGradedCount(grades) * KJSEA_POINTS_PER_SUBJECT;
}

/**
 * Academic merit as a 0–100 score, or `null` when no learning area is graded.
 *
 * `null` is the signal the scoring falls back to the old EE/ME/AE/BE level on,
 * so it has to stay distinct from a real score of 0 — which BE2 across the
 * board cannot produce anyway, since the floor is 1 point a subject.
 */
export function kjseaAcademicScore(grades: KjseaGrades | undefined): number | null {
  const available = kjseaAvailablePoints(grades);
  if (available === 0) return null;
  return Math.round((kjseaTotalPoints(grades) / available) * 100);
}

/** Whether these grades are what academic merit should be scored from. */
export function hasKjseaGrades(grades: KjseaGrades | undefined): boolean {
  return kjseaGradedCount(grades) > 0;
}

/**
 * The four achievement bands, which is how a result is talked about when a
 * single level per learning area is too much detail — a filter, say.
 *
 * Banding is by the 0–100 academic score rather than by raw points, so that
 * one set of thresholds covers both kinds of applicant: the KJSEA score for
 * anyone with grades, and the old CBC level's score for anyone without. They
 * are not two scales being forced together. 75 of 100 is 54 of 72 points, and
 * the four CBC levels score 100, 70, 45 and 20 — so each one lands in its own
 * band, and a record that has never been graded keeps the band its level
 * always meant.
 *
 * The ids are the `AcademicMerit` values on purpose: the filter's value is the
 * same thing whichever kind of applicant it matches.
 */
export const KJSEA_BANDS: readonly {
  readonly id: AcademicMerit;
  readonly label: string;
  /** The lowest 0–100 academic score in the band. */
  readonly minScore: number;
  /** The lowest KJSEA points in the band for a fully graded result sheet. */
  readonly minPointsOfNine: number;
}[] = [
  { id: "ee", label: "Exceeds Expectation", minScore: 75, minPointsOfNine: 54 },
  { id: "me", label: "Meets Expectation", minScore: 50, minPointsOfNine: 36 },
  { id: "ae", label: "Approaches Expectation", minScore: 25, minPointsOfNine: 18 },
  { id: "be", label: "Below Expectation", minScore: 0, minPointsOfNine: 0 },
];

/**
 * The band a 0–100 academic score falls in.
 *
 * Takes the score rather than the applicant so that it cannot disagree with
 * the score the ranking uses: the caller passes what `academicScore` returned.
 */
export function academicBandForScore(score: number): AcademicMerit {
  return (KJSEA_BANDS.find((band) => score >= band.minScore) ?? KJSEA_BANDS[KJSEA_BANDS.length - 1])
    .id;
}

/** "54/72", the way a graded result sheet is shown in a list. */
export function kjseaPointsLabel(grades: KjseaGrades | undefined): string | null {
  if (!hasKjseaGrades(grades)) return null;
  return `${kjseaTotalPoints(grades)}/${KJSEA_MAX_POINTS}`;
}
