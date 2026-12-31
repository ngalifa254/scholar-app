/**
 * The KJSEA points arithmetic, and the one thing that matters most about it:
 * an applicant with no grades entered is still scored exactly as they were
 * before KJSEA existed.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KJSEA_LEVELS,
  KJSEA_MAX_POINTS,
  KJSEA_POINTS_PER_SUBJECT,
  KJSEA_SUBJECTS,
  hasKjseaGrades,
  isKjseaComplete,
  isKjseaLevel,
  isKjseaPartial,
  kjseaAcademicScore,
  kjseaGradedCount,
  kjseaPointsLabel,
  kjseaProgressLabel,
  kjseaGradedSubjects,
  kjseaLevelPoints,
  kjseaTotalPoints,
  parseKjseaGrades,
} from "./kjsea";
import { ACADEMIC_SCORES, academicScore, computeScore, scoredFromKjsea } from "./scoring";
import type { KjseaGrades } from "@/types";

/** Every learning area at one level. */
function allAt(level: string): KjseaGrades {
  return parseKjseaGrades(Object.fromEntries(KJSEA_SUBJECTS.map((s) => [s.id, level])));
}

// ── The levels and the learning areas ────────────────────────────────────────

test("there are eight levels, worth 8 down to 1", () => {
  assert.equal(KJSEA_LEVELS.length, 8);
  assert.deepEqual(
    KJSEA_LEVELS.map((entry) => entry.points),
    [8, 7, 6, 5, 4, 3, 2, 1]
  );
  assert.deepEqual(
    KJSEA_LEVELS.map((entry) => entry.level),
    ["EE1", "EE2", "ME1", "ME2", "AE1", "AE2", "BE1", "BE2"]
  );
  // Every level is named, and the two the brief fixed by name are those names.
  assert.ok(KJSEA_LEVELS.every((entry) => entry.label.length > 0));
  assert.equal(KJSEA_LEVELS[0].label, "Exceptional");
  assert.equal(KJSEA_LEVELS[7].label, "Minimal");
});

test("there are nine learning areas, so the maximum is 72 points", () => {
  assert.equal(KJSEA_SUBJECTS.length, 9);
  assert.equal(KJSEA_POINTS_PER_SUBJECT, 8);
  assert.equal(KJSEA_MAX_POINTS, 72);
  // Ids are what records are keyed by: a duplicate would silently merge two.
  assert.equal(new Set(KJSEA_SUBJECTS.map((s) => s.id)).size, 9);
});

test("a level is recognised only by its exact name", () => {
  assert.equal(isKjseaLevel("EE1"), true);
  assert.equal(isKjseaLevel("ee1"), false);
  assert.equal(isKjseaLevel("EE"), false);
  assert.equal(isKjseaLevel(8), false);
  assert.equal(isKjseaLevel(null), false);
  assert.equal(kjseaLevelPoints("ME2"), 5);
  assert.equal(kjseaLevelPoints("nonsense"), 0);
});

// ── Parsing what is stored ───────────────────────────────────────────────────

test("anything that is not a level is left out of the scoring", () => {
  assert.deepEqual(parseKjseaGrades(undefined), {});
  assert.deepEqual(parseKjseaGrades(null), {});
  assert.deepEqual(parseKjseaGrades("EE1"), {});
  assert.deepEqual(parseKjseaGrades(["EE1"]), {});
  assert.deepEqual(parseKjseaGrades({ english: "EE1", mathematics: "A", kiswahili: 7 }), {
    english: "EE1",
  });
});

test("a grade under an unknown learning area is kept but not counted", () => {
  // The stored map is somebody's data: a subject renamed in code does not get
  // to delete it. It simply stops contributing to a total.
  const grades = parseKjseaGrades({ english: "EE1", home_science: "ME1" });
  assert.deepEqual(grades, { english: "EE1", home_science: "ME1" });
  assert.equal(kjseaGradedCount(grades), 1);
  assert.equal(kjseaTotalPoints(grades), 8);
});

// ── Points and the 0–100 score ───────────────────────────────────────────────

test("no grades scores nothing at all, which is how the fallback is signalled", () => {
  for (const empty of [undefined, {} as KjseaGrades]) {
    assert.equal(kjseaGradedCount(empty), 0);
    assert.equal(kjseaTotalPoints(empty), 0);
    assert.equal(kjseaAcademicScore(empty), null);
    assert.equal(hasKjseaGrades(empty), false);
    assert.equal(isKjseaComplete(empty), false);
    assert.equal(isKjseaPartial(empty), false);
    assert.equal(kjseaPointsLabel(empty), null);
    assert.equal(kjseaProgressLabel(empty), null);
  }
});

test("every learning area at EE1 is 72 of 72 points and scores 100", () => {
  const grades = allAt("EE1");
  assert.equal(kjseaTotalPoints(grades), 72);
  assert.equal(kjseaAcademicScore(grades), 100);
  assert.equal(isKjseaComplete(grades), true);
  assert.equal(isKjseaPartial(grades), false);
  assert.equal(kjseaPointsLabel(grades), "72/72");
  assert.equal(kjseaProgressLabel(grades), null);
});

test("every learning area at BE2 is 9 of 72 points, the floor", () => {
  const grades = allAt("BE2");
  assert.equal(kjseaTotalPoints(grades), 9);
  // One point a subject, so the floor is 12.5 -- never 0. A real score of zero
  // is unreachable, which is what keeps `null` free to mean "no grades".
  assert.equal(kjseaAcademicScore(grades), 13);
});

test("eight of nine falls back: a part-entered sheet is not scored on points", () => {
  // The rule. One blank learning area and the sheet does not count, however
  // good the other eight are: a result is only comparable with another when
  // both are out of the same 72.
  const grades = parseKjseaGrades(
    Object.fromEntries(KJSEA_SUBJECTS.slice(0, 8).map((s) => [s.id, "EE1"]))
  );
  assert.equal(kjseaGradedCount(grades), 8);
  assert.equal(kjseaTotalPoints(grades), 64);
  assert.equal(isKjseaComplete(grades), false);
  assert.equal(isKjseaPartial(grades), true);
  assert.equal(kjseaAcademicScore(grades), null);
  // Shown as progress, never as points -- the points were not scored on.
  assert.equal(kjseaPointsLabel(grades), null);
  assert.equal(kjseaProgressLabel(grades), "8 of 9");
});

test("the ninth grade switches it over", () => {
  const eight = parseKjseaGrades(
    Object.fromEntries(KJSEA_SUBJECTS.slice(0, 8).map((s) => [s.id, "EE1"]))
  );
  const nine = { ...eight, [KJSEA_SUBJECTS[8].id]: "BE2" } as KjseaGrades;
  assert.equal(kjseaAcademicScore(eight), null);
  // 64 + 1 = 65 of 72.
  assert.equal(kjseaTotalPoints(nine), 65);
  assert.equal(kjseaAcademicScore(nine), 90);
  assert.equal(kjseaPointsLabel(nine), "65/72");
  assert.equal(kjseaProgressLabel(nine), null);
});

test("every count from one to eight falls back, and only nine does not", () => {
  for (let entered = 1; entered <= KJSEA_SUBJECTS.length; entered += 1) {
    const grades = parseKjseaGrades(
      Object.fromEntries(KJSEA_SUBJECTS.slice(0, entered).map((s) => [s.id, "ME1"]))
    );
    const complete = entered === KJSEA_SUBJECTS.length;
    assert.equal(isKjseaComplete(grades), complete, `${entered} entered`);
    assert.equal(isKjseaPartial(grades), !complete, `${entered} entered`);
    assert.equal(
      kjseaAcademicScore(grades) === null,
      !complete,
      `${entered} of 9 is scored on the wrong source`
    );
  }
});

test("a grade under an unknown area cannot complete a sheet", () => {
  // Eight real areas plus something that is not an area is still eight.
  const grades = parseKjseaGrades({
    ...Object.fromEntries(KJSEA_SUBJECTS.slice(0, 8).map((s) => [s.id, "EE1"])),
    home_science: "EE1",
  });
  assert.equal(kjseaGradedCount(grades), 8);
  assert.equal(isKjseaComplete(grades), false);
  assert.equal(kjseaAcademicScore(grades), null);
});
test("the graded areas come back in the order the areas are listed", () => {
  const grades = parseKjseaGrades({ mathematics: "EE1", english: "BE2" });
  assert.deepEqual(
    kjseaGradedSubjects(grades).map(({ subject }) => subject.id),
    ["english", "mathematics"]
  );
});

// ── The fallback to the old CBC level ────────────────────────────────────────

const BASE = {
  childStatus: "double_orphan" as const,
  characterLeadership: "excellent" as const,
  hardshipChronicallyIll: false,
  hardshipDistanceToSchool: false,
  hardshipHeavyChores: false,
  hardshipNoCleanWater: false,
};

test("with no grades, academic merit is still the EE/ME/AE/BE level", () => {
  for (const level of ["ee", "me", "ae", "be"] as const) {
    assert.equal(
      academicScore({ academicMerit: level, kjseaGrades: {} }),
      ACADEMIC_SCORES[level],
      `${level} no longer falls back to its old score`
    );
    assert.equal(academicScore({ academicMerit: level, kjseaGrades: undefined }), ACADEMIC_SCORES[level]);
  }
});

test("with grades, academic merit is the KJSEA score and the level is ignored", () => {
  const grades = allAt("EE1");
  // "be" would score 20; the grades say 100, and the grades win.
  assert.equal(academicScore({ academicMerit: "be", kjseaGrades: grades }), 100);
  assert.equal(scoredFromKjsea({ kjseaGrades: grades }), true);
  assert.equal(scoredFromKjsea({ kjseaGrades: {} }), false);
});

test("an unrecognised CBC level with no grades still scores nothing", () => {
  assert.equal(
    academicScore({ academicMerit: "x" as unknown as "ee", kjseaGrades: {} }),
    0
  );
});

// ── The weighted total ───────────────────────────────────────────────────────

test("an existing record's total does not move until grades are entered", () => {
  // The exact arithmetic main shipped: 100*0.4 + 70*0.3 + 100*0.2 + 0*0.1.
  const applicant = { ...BASE, academicMerit: "me" as const };
  assert.equal(computeScore(applicant), 81);
  assert.equal(computeScore({ ...applicant, kjseaGrades: {} }), 81);
  assert.equal(computeScore({ ...applicant, kjseaGrades: undefined }), 81);
});

test("eight of nine leaves the weighted total exactly where it was", () => {
  // The rule, end to end: the score an applicant carries does not move until
  // the ninth grade lands, however good the first eight are.
  const eightAtEe1 = parseKjseaGrades(
    Object.fromEntries(KJSEA_SUBJECTS.slice(0, 8).map((s) => [s.id, "EE1"]))
  );
  const applicant = { ...BASE, academicMerit: "me" as const };
  assert.equal(computeScore(applicant), 81);
  assert.equal(computeScore({ ...applicant, kjseaGrades: eightAtEe1 }), 81);
  assert.equal(scoredFromKjsea({ kjseaGrades: eightAtEe1 }), false);

  // The ninth grade is what changes it.
  const nineAtEe1 = { ...eightAtEe1, [KJSEA_SUBJECTS[8].id]: "EE1" } as KjseaGrades;
  assert.equal(computeScore({ ...applicant, kjseaGrades: nineAtEe1 }), 90);
  assert.equal(scoredFromKjsea({ kjseaGrades: nineAtEe1 }), true);
});

test("a part-entered sheet bands and scores as its CBC level, not as its points", () => {
  const threeAtEe1 = parseKjseaGrades(
    Object.fromEntries(KJSEA_SUBJECTS.slice(0, 3).map((s) => [s.id, "EE1"]))
  );
  for (const level of ["ee", "me", "ae", "be"] as const) {
    assert.equal(
      academicScore({ academicMerit: level, kjseaGrades: threeAtEe1 }),
      ACADEMIC_SCORES[level],
      `${level} with three areas entered is not scored from the level`
    );
  }
});
test("entering grades moves the academic dimension and nothing else", () => {
  const applicant = { ...BASE, academicMerit: "me" as const };
  // 100*0.4 + 100*0.3 + 100*0.2 + 0*0.1 = 90.
  assert.equal(computeScore({ ...applicant, kjseaGrades: allAt("EE1") }), 90);
});

test("the default weights are the 40/30/20/10 the app has always used", () => {
  const applicant = { ...BASE, academicMerit: "ee" as const, kjseaGrades: {} };
  assert.equal(
    computeScore(applicant),
    computeScore(applicant, { childStatus: 40, academic: 30, character: 20, hardship: 10 })
  );
});

test("the weights passed in are the weights applied", () => {
  const applicant = { ...BASE, academicMerit: "be" as const, kjseaGrades: {} };
  // All the weight on academic merit: 20.
  assert.equal(
    computeScore(applicant, { childStatus: 0, academic: 100, character: 0, hardship: 0 }),
    20
  );
  // All of it on family situation: 100.
  assert.equal(
    computeScore(applicant, { childStatus: 100, academic: 0, character: 0, hardship: 0 }),
    100
  );
});

test("hardship flags are 25 each and cap at 100", () => {
  const applicant = {
    ...BASE,
    academicMerit: "be" as const,
    kjseaGrades: {},
    hardshipChronicallyIll: true,
    hardshipDistanceToSchool: true,
    hardshipHeavyChores: true,
    hardshipNoCleanWater: true,
  };
  assert.equal(
    computeScore(applicant, { childStatus: 0, academic: 0, character: 0, hardship: 100 }),
    100
  );
});
