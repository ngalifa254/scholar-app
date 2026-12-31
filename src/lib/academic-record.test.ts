/**
 * The academic record follows the learner.
 *
 * A KJSEA result sheet is the reason a child was chosen, and both promotions
 * in this app **delete** what they copy from: adding a selected applicant to
 * the scholars leaves the applicant record to be cleared later, and archiving
 * a scholar deletes the scholar document outright. Anything a copy block
 * forgets is gone for good, and nothing on screen would say it had ever been
 * there.
 *
 * These read the source, like `ui-gating.test.ts` and `delete-flows.test.ts`,
 * because the actions reach Firestore and the profiles are client components:
 * neither can be run here. What the source says is still the thing that
 * decides it.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");

const ACTIONS = read("src/lib/actions.ts");
const DB = read("src/lib/db.ts");

/** The three fields an academic record is made of, in Firestore's spelling. */
const CARRIED = ["kjsea_grades", "academic_merit", "total_score"] as const;

/** The body of a named exported action, up to the next export. */
function actionBody(name: string): string {
  const start = ACTIONS.indexOf(`export async function ${name}(`);
  assert.notEqual(start, -1, `${name} is not an exported action any more`);
  const next = ACTIONS.indexOf("\nexport ", start + 1);
  return ACTIONS.slice(start, next === -1 ? undefined : next);
}

test("promoting an applicant to scholar carries the academic record", () => {
  const body = actionBody("addSelectedApplicantToScholars");
  for (const field of CARRIED) {
    assert.ok(
      body.includes(`${field}: applicant.${field}`) || body.includes(`${field}: Number(applicant.${field})`),
      `the new scholar document does not copy ${field} from the applicant`
    );
  }
});

test("archiving a scholar carries the academic record to the beneficiary", () => {
  const body = actionBody("updateScholarProgramStatus");
  assert.ok(body.includes("past_beneficiaries"), "this is the action that archives");
  for (const field of CARRIED) {
    assert.ok(
      body.includes(`${field}: scholar.${field}`) || body.includes(`${field}: Number(scholar.${field})`),
      `the new beneficiary document does not copy ${field} from the scholar`
    );
  }
});

test("neither scholar nor beneficiary form writes over the carried fields", () => {
  // Both parse only their own fields and `update()` rather than `set()`, so a
  // save leaves anything they do not name alone. If either ever starts
  // naming one of these, it is editing a record it does not own.
  for (const parser of ["parseScholarFormData", "parseBeneficiaryFormData"]) {
    const start = ACTIONS.indexOf(`function ${parser}(`);
    assert.notEqual(start, -1, `${parser} has gone`);
    const body = ACTIONS.slice(start, ACTIONS.indexOf("\n}", start));
    for (const field of CARRIED) {
      assert.equal(body.includes(field), false, `${parser} must not write ${field}`);
    }
  }
});

test("both records read the carried fields back out of Firestore", () => {
  for (const mapper of ["rowToScholar", "rowToBeneficiary"]) {
    const start = DB.indexOf(`function ${mapper}(`);
    assert.notEqual(start, -1, `${mapper} has gone`);
    const body = DB.slice(start, DB.indexOf("\n}", start));
    assert.ok(body.includes("kjseaGrades: parseKjseaGrades(row.kjsea_grades)"), `${mapper} drops the grades`);
    assert.ok(body.includes("academicMerit: row.academic_merit"), `${mapper} drops the level`);
    assert.ok(body.includes("totalScore:"), `${mapper} drops the score`);
  }
});

test("both profiles show the carried results, read-only", () => {
  for (const [file, source] of [
    ["ScholarDetailClient", read("src/components/scholars/ScholarDetailClient.tsx")],
    ["BeneficiaryDetailClient", read("src/components/past-beneficiaries/BeneficiaryDetailClient.tsx")],
  ] as const) {
    assert.ok(source.includes("<KjseaRecordCard"), `${file} has no KJSEA results card`);
    assert.equal(
      source.includes("KjseaResultsEditor"),
      false,
      `${file} must show the results, not offer to edit them`
    );
  }
});

test("nothing outside the applicant forms sets a CBC level", () => {
  // The dropdown is gone from both. If one comes back, the level could
  // override a finished result sheet, which is the thing that change was for.
  for (const [file, source] of [
    ["EditApplicantClient", read("src/components/applicants/EditApplicantClient.tsx")],
    ["NewApplicantWizard", read("src/components/applicants/NewApplicantWizard.tsx")],
  ] as const) {
    assert.equal(
      /SelectItem value="(ee|me|ae|be)"/.test(source),
      false,
      `${file} offers a CBC level again`
    );
  }
});
