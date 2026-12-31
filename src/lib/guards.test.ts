/**
 * Every guard, checked where it has to live: in the server action itself.
 *
 * A server action is a public HTTP endpoint, so a check that lives only in the
 * component that renders the button is not a check at all. The actions cannot
 * be imported here — they pull in `server-only`, the Firestore REST client and
 * a service account — so these tests read the source and assert that each
 * guarded export calls `requirePermission`, and does so *before* it opens a
 * Firestore client.
 *
 * That makes them sensitive to how the code is written, which is the point:
 * they fail loudly if a guard is deleted, renamed or moved below the first
 * write. How a permission resolves to a role is covered by
 * `permissions.test.ts`, and the refusal wording by `access.test.ts`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  BULK_DELETE_PERMISSIONS,
  GUARDED_PERMISSIONS,
  bulkDeleteRefusal,
  deniedMessage,
  type BulkDeleteCollection,
} from "./access";
import { resolvePermissions, type Permission } from "./permissions";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(root + path, "utf8");

const actions = read("src/lib/actions.ts");
const bulkActions = read("src/lib/bulk-actions.ts");
const staffAuth = read("src/lib/staff-auth.ts");

/*
 * The part of access.ts that decides, rather than words, a refusal:
 * `BULK_DELETE_PERMISSIONS` and `bulkDeleteRefusal`, which `bulkDelete` calls.
 * Only that part, because the rest of the file is MESSAGES, which names every
 * guarded permission by construction -- counting the whole file as an
 * enforcement site would make the walk at the bottom of this file pass for
 * all of them without anything being checked anywhere.
 */
const accessSource = read("src/lib/access.ts");
const bulkDeleteGuard = accessSource.slice(
  accessSource.indexOf("export const BULK_DELETE_PERMISSIONS")
);

/** The source of one function, from its signature to the next top-level one. */
function body(source: string, name: string): string {
  const start = source.indexOf(`async function ${name}(`);
  assert.notEqual(start, -1, `${name} is not an async function any more`);
  const rest = source.slice(start);
  // The next top-level declaration, skipping this function's own signature.
  const end = rest.slice(1).search(/\n(export )?(async )?function /);
  return end === -1 ? rest : rest.slice(0, end + 1);
}

/**
 * The permission each action must check, and nothing less. Named one by one
 * rather than derived, so that renaming a permission in the catalogue or
 * loosening a guard has to be done here too, in front of a reviewer.
 * `ui-gating.test.ts` holds the complementary rule -- that no exported action
 * is missing from a list like this one -- by walking the exports instead.
 */
const GUARDED_ACTIONS: Array<[name: string, permission: string]> = [
  // Applicants
  ["createApplicant", "applicants.create"],
  ["updateApplicant", "applicants.edit"],
  ["updateApplicantStatus", "applicants.status"],
  ["deleteApplicant", "applicants.delete"],
  ["clearApplicants", "applicants.purge"],
  ["addSelectedApplicantToScholars", "applicants.promote"],
  // Scholars. `scholars.edit` is the floor for every status change; archiving
  // needs `scholars.archive` as well, which the test below pins to its branch.
  ["createScholar", "scholars.create"],
  ["updateScholar", "scholars.edit"],
  ["updateScholarProgramStatus", "scholars.edit"],
  ["addScholarActivityNote", "scholars.edit"],
  ["deleteScholar", "scholars.delete"],
  // Past beneficiaries
  ["createPastBeneficiary", "beneficiaries.create"],
  ["updatePastBeneficiary", "beneficiaries.edit"],
  ["deletePastBeneficiary", "beneficiaries.delete"],
  // Documents
  ["uploadApplicantDocument", "documents.upload"],
  ["addApplicantOtherDoc", "documents.upload"],
  ["removeApplicantOtherDoc", "documents.delete"],
  ["uploadScholarReportCard", "documents.upload"],
  ["uploadScholarApplicationDocument", "documents.upload"],
  ["addScholarOtherDocument", "documents.upload"],
  ["removeScholarOtherDocument", "documents.delete"],
  // Resources
  ["uploadManagedFormFile", "resources.edit"],
  ["renameManagedFormFile", "resources.edit"],
  ["deleteFormTemplate", "resources.delete"],
  ["deleteManagedFormFile", "resources.delete"],
  // Settings, scoring and exports
  ["saveSettings", "settings.edit"],
  ["recomputeAllScores", "scoring.recompute"],
  ["exportApplicantsCSV", "records.export"],
  ["exportScholarsCSV", "records.export"],
  ["exportBeneficiariesCSV", "records.export"],
];

for (const [name, permission] of GUARDED_ACTIONS) {
  test(`${name} refuses anyone without ${permission}`, () => {
    const source = body(actions, name);
    assert.ok(
      source.includes(`requirePermission("${permission}")`),
      `${name} does not check ${permission}`
    );
    assert.ok(
      /if \(denied\) return/.test(source),
      `${name} checks ${permission} but does not return on refusal`
    );
  });

  test(`${name} checks before it touches Firestore or Storage`, () => {
    const source = body(actions, name);
    const guard = source.indexOf(`requirePermission("${permission}")`);
    for (const reach of ["getStaffFirestore(", "uploadStaffFile(", "deleteStaffFile(", "deleteStaffPhoto("]) {
      const first = source.indexOf(reach);
      if (first !== -1) {
        assert.ok(guard < first, `${name} reaches ${reach} before checking ${permission}`);
      }
    }
  });
}

test("archiving a scholar needs the second permission, the other statuses do not", () => {
  const source = body(actions, "updateScholarProgramStatus");
  // `scholars.edit` applies to every caller, and must come first.
  const base = source.indexOf(`requirePermission("scholars.edit")`);
  assert.notEqual(base, -1, "the status change no longer requires scholars.edit");
  // The archive guard has to be inside the `archived` branch: someone who may
  // edit a scholar can still mark one completed, deferred or withdrawn.
  const branch = source.indexOf(`status === "archived"`);
  const guard = source.indexOf(`requirePermission("scholars.archive")`);
  assert.ok(branch !== -1 && guard !== -1 && base < branch && branch < guard);
  assert.ok(source.indexOf("ref.delete()") > guard, "the record is deleted before the check");
});

test("updateApplicantStatus validates the status it is handed", () => {
  const source = body(actions, "updateApplicantStatus");
  assert.ok(source.includes("isApplicantStatus(status)"), "no status validation");
  // The permission comes before the validation: a caller who may not set a
  // status learns nothing about which strings are acceptable.
  assert.ok(
    source.indexOf(`requirePermission("applicants.status")`) < source.indexOf("isApplicantStatus(status)"),
    "the status is validated before the caller is checked"
  );
  assert.ok(
    source.indexOf("isApplicantStatus(status)") < source.indexOf("getStaffFirestore("),
    "the status is written before it is validated"
  );
});

test("recomputeAllScores reads the weights from settings/1, never from its caller", () => {
  const source = body(actions, "recomputeAllScores");
  assert.ok(
    /^async function recomputeAllScores\(\): Promise/.test(source),
    "recomputeAllScores takes an argument again; weights must come from settings/1"
  );
  assert.ok(source.includes("await getSettings()"), "the saved weights are not read");
  // The scores on screen must be explainable by the saved weights alone.
  assert.ok(!/weights:\s*Pick</.test(source), "the weights are a parameter again");
});

test("bulk delete stays superadmin-only", () => {
  // All three bulk deletes funnel through one private function.
  for (const name of ["bulkDeleteApplicants", "bulkDeleteScholars", "bulkDeletePastBeneficiaries"]) {
    assert.ok(body(bulkActions, name).includes("bulkDelete("), `${name} no longer goes through bulkDelete`);
  }
  const source = body(bulkActions, "bulkDelete");
  const guard = source.indexOf("bulkDeleteRefusal(session.permissions, which)");
  assert.notEqual(guard, -1, "bulkDelete does not ask bulkDeleteRefusal");
  assert.ok(
    /if \(refusal\) return \{[^}]*error: refusal/.test(source),
    "bulkDelete asks for the refusal and then ignores it"
  );
  for (const reach of ["getStaffFirestore(", "deleteStaffFile(", "deleteStaffPhoto(", "commitInBatches("]) {
    const first = source.indexOf(reach);
    if (first !== -1) assert.ok(guard < first, `bulkDelete reaches ${reach} before checking`);
  }
});

test("a bulk delete needs the collection's own delete as well as records.bulk_delete", () => {
  /*
   * The catalogue says `records.bulk_delete` is "required in addition to the
   * per-collection delete permission", and for a while this app asked only
   * the first half. No built-in role can tell the difference -- all four are
   * superadmin-only -- but a custom role can: `resolveStaffAccess` reads any
   * role id that is not built in from `roles/{roleId}`, so a document written
   * there may name `records.bulk_delete` and nothing else. That is the role
   * these two cases are about, and it is why the pair is checked rather than
   * assumed.
   */
  const custom = (names: Permission[]) =>
    resolvePermissions({ roles: ["bulk-only"] }, new Map([["bulk-only", names]]));

  for (const [which, perCollection] of Object.entries(BULK_DELETE_PERMISSIONS) as Array<
    [BulkDeleteCollection, Permission]
  >) {
    // Holds the bulk permission, not the collection's delete: refused, and
    // told which delete it is that they do not have.
    const bulkOnly = custom(["records.bulk_delete"]);
    assert.equal(bulkOnly.has("records.bulk_delete"), true, "the fixture lost records.bulk_delete");
    assert.equal(bulkOnly.has(perCollection), false, `the fixture holds ${perCollection}`);
    assert.equal(
      bulkDeleteRefusal(bulkOnly, which),
      deniedMessage(perCollection),
      `${which} can be emptied in bulk without ${perCollection}`
    );

    // Holds both: allowed.
    assert.equal(
      bulkDeleteRefusal(custom(["records.bulk_delete", perCollection]), which),
      null,
      `${which} is refused to a role holding both permissions`
    );

    // And the other way round, which is the check that was already there: the
    // per-collection delete on its own does not buy a multi-row one.
    assert.equal(
      bulkDeleteRefusal(custom([perCollection]), which),
      deniedMessage("records.bulk_delete"),
      `${which} can be emptied in bulk with only ${perCollection}`
    );
  }
});

test("a superadmin still clears both bulk-delete checks, and nobody else does", () => {
  // The pair must not have locked out the one role that is meant to hold it.
  const superadmin = resolvePermissions({ role: "superadmin" });
  const staff = resolvePermissions({ roles: ["staff-legacy"] });
  for (const which of Object.keys(BULK_DELETE_PERMISSIONS) as BulkDeleteCollection[]) {
    assert.equal(bulkDeleteRefusal(superadmin, which), null, `a superadmin cannot bulk-delete ${which}`);
    assert.equal(
      bulkDeleteRefusal(staff, which),
      deniedMessage("records.bulk_delete"),
      `staff-legacy can bulk-delete ${which}`
    );
  }
});

test("every collection a bulk action can touch has a delete permission named for it", () => {
  // Adding a fourth collection to BULK_COLLECTIONS without adding its delete
  // here would not fail to compile if the keys ever stopped having to match,
  // and a missing key would read as "no permission needed".
  const declared = [...bulkActions.matchAll(/^  (\w+): \{ collection:/gm)].map((match) => match[1]);
  assert.deepEqual(declared.sort(), Object.keys(BULK_DELETE_PERMISSIONS).sort());
});
test("a bulk status change needs records.bulk_edit, not the delete permission", () => {
  // The counterpart to the test above: narrowing this to superadmins would take
  // triage away from the people who do it, so the two bulk permissions are
  // deliberately different and staff-legacy holds only one of them.
  const source = body(bulkActions, "bulkSetStatus");
  const guard = source.indexOf(`permissions.has("records.bulk_edit")`);
  assert.notEqual(guard, -1, "a bulk status change checks nothing");
  assert.ok(
    !source.includes("records.bulk_delete"),
    "a status change now demands the delete permission"
  );
  for (const reach of ["getStaffFirestore(", "commitInBatches("]) {
    const first = source.indexOf(reach);
    if (first !== -1) assert.ok(guard < first, `bulkSetStatus reaches ${reach} before checking`);
  }
});

test("this app has no server action that writes to the team list", () => {
  // /team is a signpost to the website dashboard now, and the two actions that
  // used to write to `admins` are gone with it. The strongest guard on a
  // public endpoint is not having the endpoint: `removeTeamMember` deleted a
  // Firebase Auth account, which ended that person's access to the dashboard
  // too. Granting and revoking happens in one place, where it is logged.
  assert.ok(!existsSync(root + "src/lib/team-actions.ts"), "team-actions.ts is back");
  assert.ok(
    !existsSync(root + "src/components/team/TeamSettings.tsx"),
    "the duplicate team screen is back"
  );
  for (const path of ["src/lib/actions.ts", "src/lib/bulk-actions.ts"]) {
    assert.ok(
      !/collection\("admins"\)/.test(read(path)),
      `${path} writes to admins; team membership is the dashboard's to change`
    );
  }
});

test("canManageTeam is derived from the resolved permissions, not hardcoded", () => {
  assert.ok(
    staffAuth.includes(`canManageTeam: permissions.has("team.manage")`),
    "canManageTeam is no longer derived from the resolved permissions"
  );
  assert.ok(!/canManageTeam:\s*true/.test(staffAuth), "canManageTeam is hardcoded true again");
});

test("/team redirects anyone who may not manage the team", () => {
  // Still guarded even though it only holds a link: sending someone to a
  // screen that would refuse them is worse than not offering it.
  const page = read("src/app/team/page.tsx");
  assert.ok(
    page.includes(`await requirePageAccess("team.manage")`),
    "the /team guard is gone"
  );
});

test("the three new-record pages check the session on the server", () => {
  // They fetch nothing, so without this the proxy's cookie check would be the
  // whole of it. `requirePageAccess` is `requireStaffSession` plus one
  // permission, so it is still the session check it was -- and the permission
  // is the one the form's own action checks, so nobody reaches a form whose
  // submit would be refused.
  for (const [path, permission] of [
    ["src/app/applicants/new/page.tsx", "applicants.create"],
    ["src/app/scholars/new/page.tsx", "scholars.create"],
    ["src/app/past-beneficiaries/new/page.tsx", "beneficiaries.create"],
  ]) {
    const page = read(path);
    assert.ok(!page.startsWith(`"use client"`), `${path} is a client component, so it cannot check`);
    assert.ok(
      page.includes(`await requirePageAccess("${permission}")`),
      `${path} does not check the session`
    );
  }
});

test("the files route checks documents.view, not just that somebody is signed in", () => {
  /*
   * Every byte this route serves is a child's record: a profile photo, a
   * guardian's ID, a report card. It used to ask only "is this anybody at
   * all", which is the question `getStaffFirestore` answers and not the one
   * that matters -- two of the six built-in roles hold no record permission
   * whatsoever, and the Documents tab being hidden from someone meant
   * nothing while the URL still worked.
   *
   * It is an API route, not a server action, so `requirePermission` does not
   * fit: the check is written out and returns a 403. These assert the shape
   * of that, and that the session check still comes first.
   */
  const route = read("src/app/api/files/route.ts");
  const session = route.indexOf("requireStaffApiSession()");
  const permission = route.indexOf('permissions.has("documents.view")');
  const storage = route.indexOf("openStaffObject(");

  assert.notEqual(session, -1, "the files route no longer requires a session");
  assert.notEqual(permission, -1, "the files route does not check documents.view");
  assert.ok(session < permission, "the permission is checked before there is a session to check");
  assert.ok(permission < storage, "the files route opens storage before checking the permission");
  assert.ok(route.includes("403"), "a signed-in caller without the permission is not refused with 403");
});

test("documents.view is what the Documents tabs are gated on, so the route agrees with them", () => {
  // The route and the tab have to ask the same question, or hiding the tab
  // is theatre and showing it is a broken image.
  for (const path of [
    "src/components/applicants/ApplicantDetailClient.tsx",
    "src/components/applicants/DocumentsTab.tsx",
  ]) {
    if (!existsSync(root + path)) continue;
    const source = read(path);
    if (!source.includes("documents.")) continue;
    assert.ok(
      source.includes('"documents.view"') || source.includes('"documents.upload"'),
      `${path} shows documents but gates on neither documents permission`
    );
  }
});
test("every permission with wording of its own is enforced somewhere", () => {
  const enforced = actions + bulkActions + staffAuth + bulkDeleteGuard;
  for (const permission of GUARDED_PERMISSIONS) {
    assert.ok(
      enforced.includes(`"${permission}"`),
      `${permission} is declared but never checked in a server action`
    );
  }
});
