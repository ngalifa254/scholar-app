/**
 * Which rows the Applicants list shows, and in what order, across a mix of
 * graded and ungraded applicants.
 *
 * The list is the screen selection decisions are made from, and "Export"
 * writes exactly the rows left on it, so these are behaviour tests against
 * real applicants rather than a read of the source. The case that matters is
 * the mixed one: half the records carry KJSEA grades and half still carry only
 * a CBC level, and both have to sort and filter on one scale.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  filterApplicants,
  sortApplicants,
  visibleApplicants,
  type ApplicantFilters,
} from "./applicant-list";
import { academicBand, academicScore, isAcademicIncomplete } from "./scoring";
import {
  KJSEA_BANDS,
  KJSEA_SUBJECTS,
  academicBandForScore,
  kjseaPointsLabel,
  kjseaProgressLabel,
} from "./kjsea";
import type { AcademicMerit, Applicant, KjseaGrades, KjseaLevel } from "@/types";

const NO_FILTERS: ApplicantFilters = { search: "", status: "all", academic: "all" };

/** Grades `count` learning areas at one level; the rest stay blank. */
function graded(level: KjseaLevel, count = KJSEA_SUBJECTS.length): KjseaGrades {
  return Object.fromEntries(
    KJSEA_SUBJECTS.slice(0, count).map((subject) => [subject.id, level])
  ) as KjseaGrades;
}

function applicant(partial: Partial<Applicant> & { id: string }): Applicant {
  return {
    firstName: "Test",
    lastName: partial.id,
    email: "",
    dateOfBirth: "",
    nationality: "Kenyan",
    institution: "",
    program: "",
    yearOfStudy: 9,
    location: "",
    age: 14,
    childStatus: "both_parents",
    academicMerit: "me",
    characterLeadership: "good",
    guardianName: "",
    guardianContact: "",
    hardshipChronicallyIll: false,
    hardshipDistanceToSchool: false,
    hardshipHeavyChores: false,
    hardshipNoCleanWater: false,
    notes: "",
    status: "pending",
    totalScore: 0,
    appliedDate: "2026-01-01",
    ...partial,
  };
}

/**
 * The mixed roster these tests work from: one graded and one ungraded
 * applicant per band, the two kinds deliberately interleaved so an ordering
 * that ignored one of them could not pass by accident.
 *
 * Every graded applicant is graded at one level across all nine learning
 * areas, and the band follows the *rate*, not the level's name -- nine ME1s is
 * 54 of 72 points, which is 75 of 100 and so the top band. The levels here are
 * picked for the band they land in:
 *
 * | id        | level | points | score | band |
 * | --------- | ----- | ------ | ----- | ---- |
 * | graded-ee | EE1   | 72/72  |   100 | ee   |
 * | graded-me | ME2   | 45/72  |    63 | me   |
 * | graded-ae | AE2   | 27/72  |    38 | ae   |
 * | graded-be | BE2   |  9/72  |    13 | be   |
 *
 * The ungraded four score from their CBC level: ee 100, me 70, ae 45, be 20.
 * Each graded applicant also carries a CBC level that contradicts their own
 * grades, so anything still reading the old field gives a different answer.
 */
const ROSTER: Applicant[] = [
  applicant({ id: "graded-ee", kjseaGrades: graded("EE1"), academicMerit: "be" }),
  applicant({ id: "plain-ae", academicMerit: "ae" }),
  applicant({ id: "graded-be", kjseaGrades: graded("BE2"), academicMerit: "ee" }),
  applicant({ id: "plain-ee", academicMerit: "ee" }),
  applicant({ id: "graded-me", kjseaGrades: graded("ME2"), academicMerit: "ee" }),
  applicant({ id: "plain-be", academicMerit: "be" }),
  applicant({ id: "graded-ae", kjseaGrades: graded("AE2"), academicMerit: "ee" }),
  applicant({ id: "plain-me", academicMerit: "me" }),
];

const ids = (list: readonly Applicant[]) => list.map((a) => a.id);

// ── The roster is what the comment says it is ────────────────────────────────

test("the mixed roster scores as expected, and the stored level is ignored when graded", () => {
  const scores = Object.fromEntries(ROSTER.map((a) => [a.id, academicScore(a)]));
  assert.deepEqual(scores, {
    "graded-ee": 100,
    "graded-me": 63,
    "graded-ae": 38,
    "graded-be": 13,
    "plain-ee": 100,
    "plain-me": 70,
    "plain-ae": 45,
    "plain-be": 20,
  });
  // Every graded applicant carries a *contradictory* CBC level on purpose, so
  // anything reading the old field would give a different answer.
  for (const id of ["graded-ee", "graded-me", "graded-ae", "graded-be"]) {
    const found = ROSTER.find((a) => a.id === id)!;
    assert.notEqual(
      academicBand(found),
      found.academicMerit,
      `${id}'s grades and stored level agree, so this roster proves nothing`
    );
  }
});

// ── Sorting ──────────────────────────────────────────────────────────────────

test("sorting by Academic orders both kinds on one scale", () => {
  assert.deepEqual(ids(sortApplicants(ROSTER, { key: "academic", dir: "desc" })), [
    "graded-ee", // 100
    "plain-ee", //  100
    "plain-me", //   70
    "graded-me", //  63
    "plain-ae", //   45
    "graded-ae", //  38
    "plain-be", //   20
    "graded-be", //  13
  ]);
});

test("ascending runs the scores the other way", () => {
  // Compared by score rather than by id: two applicants tie on 100, and a
  // stable sort keeps a tie in roster order whichever way it is pointed, so
  // the id lists are deliberately *not* exact mirrors of each other.
  const scoresOf = (dir: "asc" | "desc") =>
    sortApplicants(ROSTER, { key: "academic", dir }).map(academicScore);
  assert.deepEqual(scoresOf("desc"), [100, 100, 70, 63, 45, 38, 20, 13]);
  assert.deepEqual(scoresOf("asc"), [...scoresOf("desc")].reverse());
  // The tie keeps its roster order both ways, which is what makes the list
  // stop jumping around when a column is toggled.
  const tiedDesc = ids(sortApplicants(ROSTER, { key: "academic", dir: "desc" })).slice(0, 2);
  const tiedAsc = ids(sortApplicants(ROSTER, { key: "academic", dir: "asc" })).slice(-2);
  assert.deepEqual(tiedDesc, ["graded-ee", "plain-ee"]);
  assert.deepEqual(tiedAsc, ["graded-ee", "plain-ee"]);
});

test("sorting by Academic is not sorting by the stored CBC level", () => {
  // The regression this column exists to prevent: ordering on `academicMerit`
  // puts graded-be (stored "ee", really 25) at the top.
  const byScore = ids(sortApplicants(ROSTER, { key: "academic", dir: "desc" }));
  assert.equal(byScore[0], "graded-ee");
  assert.equal(byScore.at(-1), "graded-be");
  assert.ok(
    byScore.indexOf("graded-be") > byScore.indexOf("graded-me"),
    "a BE2 result sheet is ranked above an ME2 one"
  );
});

test("a part-entered sheet sorts on its CBC level, not on its points", () => {
  // Three EE1s is a quarter of a result sheet, not a perfect one. It sorts
  // where its CBC level puts it -- here "be", at the very bottom -- so a
  // mostly blank sheet can never outrank a finished one.
  const partial = applicant({ id: "partial-ee", kjseaGrades: graded("EE1", 3), academicMerit: "be" });
  assert.equal(kjseaPointsLabel(partial.kjseaGrades), null);
  assert.equal(kjseaProgressLabel(partial.kjseaGrades), "3 of 9");
  assert.equal(academicScore(partial), 20);
  assert.equal(academicBand(partial), "be");

  const order = ids(sortApplicants([...ROSTER, partial], { key: "academic", dir: "desc" }));
  assert.ok(order.indexOf("partial-ee") > order.indexOf("graded-me"));
  assert.ok(order.indexOf("partial-ee") > order.indexOf("plain-ae"));

  // And it filters into the band its level says, not into Exceeds.
  const ee = ids(filterApplicants([...ROSTER, partial], { ...NO_FILTERS, academic: "ee" }));
  assert.ok(!ee.includes("partial-ee"), "a 3-of-9 sheet shows under Exceeds Expectation");
  const be = ids(filterApplicants([...ROSTER, partial], { ...NO_FILTERS, academic: "be" }));
  assert.ok(be.includes("partial-ee"));
});

test("the ninth grade is what moves an applicant up the list", () => {
  // Eight EE1s and a CBC level of "be" sits at the bottom; the ninth grade
  // sends the same applicant to the top. Nothing else about the record moves.
  const eight = applicant({ id: "nearly", kjseaGrades: graded("EE1", 8), academicMerit: "be" });
  const nine = applicant({
    id: "nearly",
    kjseaGrades: graded("EE1", 9),
    academicMerit: "be",
  });
  assert.equal(academicScore(eight), 20);
  assert.equal(academicScore(nine), 100);

  const withEight = ids(sortApplicants([...ROSTER, eight], { key: "academic", dir: "desc" }));
  const withNine = ids(sortApplicants([...ROSTER, nine], { key: "academic", dir: "desc" }));
  // With eight, it is scored on "be" and ranks below everyone the level
  // puts it below -- only the applicant whose finished sheet is nine BE2s
  // (13) comes lower.
  assert.ok(withEight.indexOf("nearly") > withEight.indexOf("plain-ae"));
  assert.ok(withEight.indexOf("nearly") > withEight.indexOf("graded-me"));
  assert.equal(withEight.indexOf("nearly"), withEight.length - 2);
  // With nine, the very same record is at the top. Stated tie-safely:
  // nobody ranked above it scores less than it does. Three applicants reach
  // 100 here, and a stable sort leaves a tie in roster order, so asserting
  // an exact index would be asserting the roster, not the ranking.
  const rankedAbove = withNine.slice(0, withNine.indexOf("nearly"));
  const sortedRoster = sortApplicants([...ROSTER, nine], { key: "academic", dir: "desc" });
  for (const id of rankedAbove) {
    const other = sortedRoster.find((a) => a.id === id)!;
    assert.equal(academicScore(other), 100, `${id} outranks a finished EE1 sheet`);
  }
  assert.ok(withNine.indexOf("nearly") < withNine.indexOf("plain-me"));
  assert.ok(withNine.indexOf("nearly") < withNine.indexOf("graded-me"));
});
test("sorting does not mutate the list it is given", () => {
  const original = ids(ROSTER);
  sortApplicants(ROSTER, { key: "academic", dir: "asc" });
  assert.deepEqual(ids(ROSTER), original);
});

test("the other columns still sort as they did", () => {
  const rows = [
    applicant({ id: "a", totalScore: 10, institution: "Zeta", appliedDate: "2026-03-01" }),
    applicant({ id: "b", totalScore: 90, institution: "Alpha", appliedDate: "2026-01-01" }),
  ];
  assert.deepEqual(ids(sortApplicants(rows, { key: "totalScore", dir: "desc" })), ["b", "a"]);
  assert.deepEqual(ids(sortApplicants(rows, { key: "institution", dir: "asc" })), ["b", "a"]);
  assert.deepEqual(ids(sortApplicants(rows, { key: "appliedDate", dir: "asc" })), ["b", "a"]);
});

// ── Filtering ────────────────────────────────────────────────────────────────

test("each band holds one graded and one ungraded applicant", () => {
  // The point of banding on the score: "Exceeds Expectation" means the same
  // thing whether it was earned in points or recorded as a level.
  const expected: Record<AcademicMerit, string[]> = {
    ee: ["graded-ee", "plain-ee"],
    me: ["graded-me", "plain-me"],
    ae: ["graded-ae", "plain-ae"],
    be: ["graded-be", "plain-be"],
  };
  for (const band of KJSEA_BANDS) {
    assert.deepEqual(
      ids(filterApplicants(ROSTER, { ...NO_FILTERS, academic: band.id })).sort(),
      [...expected[band.id]].sort(),
      `the ${band.id} band holds the wrong applicants`
    );
  }
});

test("the four bands between them hold everybody, once", () => {
  const counted = KJSEA_BANDS.flatMap((band) =>
    ids(filterApplicants(ROSTER, { ...NO_FILTERS, academic: band.id }))
  );
  assert.equal(counted.length, ROSTER.length);
  assert.equal(new Set(counted).size, ROSTER.length);
});

test("filtering by a band is not filtering by the stored CBC level", () => {
  // graded-be stores "ee" and would show under Exceeds Expectation if the
  // filter still matched the field.
  const ee = ids(filterApplicants(ROSTER, { ...NO_FILTERS, academic: "ee" }));
  assert.ok(!ee.includes("graded-be"), "a BE1 result sheet shows under Exceeds Expectation");
  assert.ok(ee.includes("graded-ee"), "an EE1 result sheet does not show under Exceeds Expectation");
});

test("the band boundaries are where they are documented to be", () => {
  // 54 of 72 points is 75 of 100, which is where EE starts.
  assert.equal(academicBandForScore(75), "ee");
  assert.equal(academicBandForScore(74), "me");
  assert.equal(academicBandForScore(50), "me");
  assert.equal(academicBandForScore(49), "ae");
  assert.equal(academicBandForScore(25), "ae");
  assert.equal(academicBandForScore(24), "be");
  assert.equal(academicBandForScore(0), "be");

  const nineAt = (level: KjseaLevel) => academicBand(applicant({ id: "x", kjseaGrades: graded(level) }));
  assert.equal(nineAt("ME1"), "ee", "54 of 72 points does not reach the EE band");
  assert.equal(nineAt("ME2"), "me");
});

test("every CBC level still bands as itself", () => {
  // Nothing moves for a record that has never been graded.
  for (const level of ["ee", "me", "ae", "be"] as const) {
    assert.equal(
      academicBand(applicant({ id: level, academicMerit: level })),
      level,
      `${level} no longer bands as itself`
    );
  }
});

test("all means all", () => {
  assert.equal(filterApplicants(ROSTER, NO_FILTERS).length, ROSTER.length);
});

test("the status and search filters still work, and stack with the band", () => {
  const roster = [
    applicant({ id: "a", status: "selected", kjseaGrades: graded("EE1"), institution: "Kamiti" }),
    applicant({ id: "b", status: "pending", kjseaGrades: graded("EE1"), institution: "Kamiti" }),
    applicant({ id: "c", status: "selected", academicMerit: "be", institution: "Nyeri" }),
  ];
  assert.deepEqual(ids(filterApplicants(roster, { ...NO_FILTERS, status: "selected" })), ["a", "c"]);
  assert.deepEqual(ids(filterApplicants(roster, { ...NO_FILTERS, search: "kamiti" })), ["a", "b"]);
  assert.deepEqual(
    ids(filterApplicants(roster, { search: "kamiti", status: "selected", academic: "ee" })),
    ["a"]
  );
  // A filter that nothing satisfies returns nothing, rather than everything.
  assert.deepEqual(ids(filterApplicants(roster, { ...NO_FILTERS, search: "nobody" })), []);
});

// ── The two together ─────────────────────────────────────────────────────────

test("the list filters first and orders what is left", () => {
  const shown = visibleApplicants(
    ROSTER,
    { ...NO_FILTERS, academic: "ee" },
    { key: "academic", dir: "desc" }
  );
  // Both EE applicants score 100, so only the filtering is observable here;
  // what matters is that the band narrowed it before the sort ran.
  assert.deepEqual(ids(shown).sort(), ["graded-ee", "plain-ee"]);
  assert.equal(shown.length, 2);
});

test("an empty roster is empty rather than an error", () => {
  assert.deepEqual(visibleApplicants([], NO_FILTERS, { key: "academic", dir: "desc" }), []);
});

/*
 * ── Applicants with nothing to score academic merit from ──────────────────
 *
 * The CBC dropdown is gone from both forms, so every applicant created from
 * now on arrives with no level at all and an empty result sheet. They score 0
 * on academic merit -- and 0 bands as "be", which is why they must not answer
 * the Below Expectation filter: a blank result sheet is not a child who scored
 * badly, and a list that files one under the other is worse than useless to
 * the person choosing who gets a place.
 */

/** No CBC level, and `count` of the nine learning areas graded. */
function unscored(id: string, count = 0): Applicant {
  return applicant({
    id,
    academicMerit: "",
    kjseaGrades: count ? graded("EE1", count) : {},
  });
}

test("no level and an unfinished sheet is incomplete, and scores zero", () => {
  for (const count of [0, 1, 5, 8]) {
    const a = unscored(`none-${count}`, count);
    assert.equal(isAcademicIncomplete(a), true, `${count} graded should be incomplete`);
    assert.equal(academicScore(a), 0, `${count} graded should score 0`);
  }
});

test("the ninth grade completes it, level or no level", () => {
  const a = unscored("none-9", KJSEA_SUBJECTS.length);
  assert.equal(isAcademicIncomplete(a), false);
  assert.equal(academicScore(a), 100);
});

test("a stored CBC level still answers for an unfinished sheet", () => {
  for (const count of [0, 8]) {
    const a = applicant({
      id: `legacy-${count}`,
      academicMerit: "me",
      kjseaGrades: count ? graded("EE1", count) : {},
    });
    assert.equal(isAcademicIncomplete(a), false, "a level is something to score on");
    assert.equal(academicScore(a), 70, "scored from the level, not from the points");
  }
});

test("an incomplete applicant is not filed under Below Expectation", () => {
  const roster = [...ROSTER, unscored("nothing"), unscored("nothing-partial", 3)];

  const be = filterApplicants(roster, { ...NO_FILTERS, academic: "be" }).map((a) => a.id);
  assert.deepEqual(be, ["graded-be", "plain-be"]);
  assert.equal(be.includes("nothing"), false);
  assert.equal(be.includes("nothing-partial"), false);

  for (const band of KJSEA_BANDS) {
    const ids = filterApplicants(roster, { ...NO_FILTERS, academic: band.id }).map((a) => a.id);
    assert.equal(ids.includes("nothing"), false, `${band.id} must not hold an unscored applicant`);
  }
});

test("the Incomplete filter holds exactly those applicants", () => {
  const roster = [...ROSTER, unscored("nothing"), unscored("nothing-partial", 3)];
  const ids = filterApplicants(roster, { ...NO_FILTERS, academic: "incomplete" }).map((a) => a.id);
  assert.deepEqual(ids, ["nothing", "nothing-partial"]);
});

test("they still sort, at the bottom, and are still exported", () => {
  const roster = [...ROSTER, unscored("nothing")];
  const byAcademic = visibleApplicants(roster, NO_FILTERS, { key: "academic", dir: "desc" });
  assert.equal(byAcademic.length, roster.length, "no filter is on, so nobody is dropped");
  assert.equal(byAcademic.at(-1)!.id, "nothing");
});
