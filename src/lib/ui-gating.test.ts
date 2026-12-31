/**
 * What the UI offers, and that nothing is offered without a check behind it.
 *
 * The components cannot be rendered here — they are client components with no
 * DOM in this test runner — so, like `guards.test.ts`, these read the source.
 * That makes them sensitive to how the code is written, which is the point:
 * they fail when a button goes back to asking about the role, when a page
 * stops checking its view permission, or when a gate is invented for a
 * permission the server never checks.
 *
 * Two invariants are worth more than the rest, and they meet in the middle:
 *
 * - every permission the UI hides a control on is checked on the server, in
 *   the action behind the button or the page behind the link, so a gate can
 *   never be decoration;
 * - every exported server action that changes data checks a permission, so no
 *   action is reachable just by knowing its name.
 *
 * On top of those, two roles are walked end to end -- `viewer` and
 * `scholarship-officer`, the two that exist in the catalogue and are assigned
 * to nobody -- from the catalogue through every action's guard to every gate
 * in the UI. They are the roles nothing has exercised in anger, so they are
 * exactly the ones a test has to.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isPermission, resolvePermissions, type Permission } from "./permissions";
import { BULK_DELETE_PERMISSIONS, type BulkDeleteCollection } from "./access";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(root + path, "utf8");

/** Every `.ts`/`.tsx` file under a directory, as repo-relative paths. */
function sources(dir: string): string[] {
  return readdirSync(root + dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const UI_FILES = [...sources("src/app"), ...sources("src/components")];

/** The permission names a file passes to one of the gating helpers. */
function gatedOn(source: string, helper: string): string[] {
  const names = source.matchAll(new RegExp(`${helper}\\("([^"]+)"\\)`, "g"));
  return [...names].map((match) => match[1]);
}

/**
 * What each section's pages must check: the view permission, except that a
 * /new page checks create and an /edit page checks edit, so nobody reaches a
 * form whose submit the action would refuse.
 */
const SECTIONS: Array<{ dir: string; view: Permission; create: Permission; edit: Permission }> = [
  {
    dir: "src/app/applicants",
    view: "applicants.view",
    create: "applicants.create",
    edit: "applicants.edit",
  },
  { dir: "src/app/scholars", view: "scholars.view", create: "scholars.create", edit: "scholars.edit" },
  {
    dir: "src/app/past-beneficiaries",
    view: "beneficiaries.view",
    create: "beneficiaries.create",
    edit: "beneficiaries.edit",
  },
  {
    dir: "src/app/resources",
    view: "resources.view",
    create: "resources.edit",
    edit: "resources.edit",
  },
];

/** The permission a page under a section has to check, by its path. */
function pageRule(path: string) {
  const section = SECTIONS.find((entry) => path.startsWith(entry.dir + "/"));
  if (!section) return null;
  if (path.endsWith("/new/page.tsx")) return section.create;
  if (path.endsWith("/edit/page.tsx")) return section.edit;
  return section.view;
}

const ACTIONS_SOURCE = read("src/lib/actions.ts");
const BULK_SOURCE = read("src/lib/bulk-actions.ts");

/** The source of one function, from its signature to the next top-level one. */
function body(source: string, name: string): string {
  const start = source.indexOf(`async function ${name}(`);
  assert.notEqual(start, -1, `${name} is not an async function any more`);
  const rest = source.slice(start);
  const end = rest.slice(1).search(/\n(export )?(async )?function /);
  return end === -1 ? rest : rest.slice(0, end + 1);
}

/** Every exported async function in a module, in source order. */
function exportedActions(source: string): string[] {
  return [...source.matchAll(/export async function (\w+)\(/g)].map((match) => match[1]);
}

/**
 * The permissions an action demands: those it checks itself, plus those of any
 * private helper it hands the work to. The two bulk wrappers are one-liners
 * that delegate, so reading only their own bodies would call them unguarded.
 */
const DELEGATES = ["bulkSetStatus", "bulkDelete"] as const;

/**
 * Guards that only apply on one branch, so holding them is not needed to use
 * the action at all. There are two: every status change needs
 * `scholars.edit`, and the one that copies the scholar across and deletes the
 * original needs `scholars.archive` on top; and every settings save needs
 * `settings.edit`, while one that moves a scoring weight needs
 * `scoring.edit` on top. Declared rather than inferred, and the test below
 * proves each really is nested inside a branch -- otherwise this list could be
 * used to excuse an unconditional guard.
 */
const CONDITIONAL_GUARDS: Array<[action: string, permission: Permission]> = [
  ["updateScholarProgramStatus", "scholars.archive"],
  ["saveSettings", "scoring.edit"],
];

function permissionsRequiredBy(source: string, name: string): Permission[] {
  let text = body(source, name);
  for (const helper of DELEGATES) {
    if (text.includes(`${helper}(`) && name !== helper) text += body(source, helper);
  }
  const named = [
    ...text.matchAll(/requirePermission\("([^"]+)"\)/g),
    ...text.matchAll(/permissions\.has\("([^"]+)"\)/g),
  ].map((match) => match[1] as Permission);

  /*
   * A bulk delete names no permission inline, because it needs two and which
   * second one it needs depends on the collection: `records.bulk_delete`
   * plus that collection's own delete, decided by `bulkDeleteRefusal` in
   * access.ts. Resolve the pair the way the action does -- the collection is
   * the first argument of the wrapper's own `bulkDelete("applicants", ids)`
   * -- so the walks below see a bulk delete as the two permissions it really
   * is rather than as an unguarded endpoint.
   */
  if (text.includes("bulkDeleteRefusal(")) {
    named.push("records.bulk_delete");
    const which = /bulkDelete\("(\w+)"/.exec(text)?.[1];
    if (which && which in BULK_DELETE_PERMISSIONS) {
      named.push(BULK_DELETE_PERMISSIONS[which as BulkDeleteCollection]);
    }
  }

  return [...new Set(named)];
}

/** What an action demands of everyone, ignoring its one-branch guards. */
function permissionsAlwaysRequiredBy(source: string, name: string): Permission[] {
  const conditional = CONDITIONAL_GUARDS.filter(([action]) => action === name).map(
    ([, permission]) => permission
  );
  return permissionsRequiredBy(source, name).filter(
    (permission) => !conditional.includes(permission)
  );
}

/** Pages outside the four sections, each with the reason it needs no view check. */
const UNSECTIONED_PAGES: Record<string, string> = {
  "src/app/page.tsx": "the dashboard, where requirePageAccess sends everyone else",
  "src/app/login/page.tsx": "signing in",
  "src/app/team/page.tsx": "guarded on team.manage, tested in guards.test.ts",
  "src/app/forms/page.tsx": "a redirect to /resources",
  "src/app/settings/page.tsx": "a redirect to /applicants",
};

// ── The role checks are gone ─────────────────────────────────────────────────

test("no page or component decides anything from the role", () => {
  for (const path of UI_FILES) {
    const source = read(path);
    assert.ok(
      !source.includes("isSuperadmin"),
      `${path} still passes or reads isSuperadmin; gate on the permission instead`
    );
    assert.ok(
      !/role\s*[=!]==\s*"superadmin"/.test(source),
      `${path} compares the role; ask the resolved permissions instead`
    );
  }
});

test("the resolved permissions reach the browser once, from the root layout", () => {
  const layout = read("src/app/layout.tsx");
  assert.ok(layout.includes("[...session.permissions]"), "the layout no longer sends them");
  const providers = UI_FILES.filter((path) => read(path).includes("<PermissionProvider"));
  assert.deepEqual(providers, ["src/components/layout/AppShell.tsx"]);
});

// ── Every gate names a real permission, and one the server checks ────────────

test("every permission the UI gates on is in the catalogue", () => {
  for (const path of UI_FILES) {
    const source = read(path);
    for (const helper of ["useCan", "requirePageAccess"]) {
      for (const permission of gatedOn(source, helper)) {
        assert.ok(isPermission(permission), `${path}: ${permission} is not in the catalogue`);
      }
    }
  }
});

function bulkDeleteGuardSource() {
  const access = read("src/lib/access.ts");
  const start = access.indexOf("export const BULK_DELETE_PERMISSIONS");
  assert.notEqual(start, -1, "access.ts no longer names the bulk-delete pair");
  // Spelled as the walk expects to find a check.
  return access.slice(start).replace(/"([\w.]+)",/g, 'permissions.has("$1")');
}

test("every permission the UI gates on is checked on the server", () => {
  // The whole point of the gate is to not offer what the server would refuse,
  // so a gate on a permission nothing enforces is decoration -- and worse,
  // it reads like a control to the next person.
  const serverGuards =
    read("src/lib/actions.ts") +
    read("src/lib/bulk-actions.ts") +
    /*
     * The two permissions a bulk delete checks are named in access.ts, in
     * the table `bulkDeleteRefusal` reads, so a control gated on
     * `records.bulk_delete` would read as unenforced without this. Only the
     * deciding half of that file counts; the rest is the refusal wording,
     * which names every guarded permission and so would vouch for all of
     * them.
     */
    bulkDeleteGuardSource() +
    // A page's own guard counts: it runs on the server and redirects.
    UI_FILES.filter((path) => path.endsWith("/page.tsx")).map(read).join("");

  for (const path of UI_FILES) {
    for (const permission of gatedOn(read(path), "useCan")) {
      const enforced =
        serverGuards.includes(`requirePermission("${permission}")`) ||
        serverGuards.includes(`permissions.has("${permission}")`) ||
        serverGuards.includes(`requirePageAccess("${permission}")`);
      assert.ok(enforced, `${path} hides a control on ${permission}, which nothing enforces`);
    }
  }
});

// ── The gates that have to be there ──────────────────────────────────────────

/** Each component, and the permissions it must ask about. */
const COMPONENT_GATES: Array<[path: string, permissions: string[]]> = [
  [
    "src/components/applicants/ApplicantsClient.tsx",
    ["applicants.delete", "applicants.purge", "records.bulk_delete", "settings.edit"],
  ],
  ["src/components/applicants/ProgrammeScoringSheet.tsx", ["scoring.edit", "scoring.recompute"]],
  ["src/components/scholars/ScholarsClient.tsx", ["scholars.delete", "scholars.archive", "records.bulk_delete"]],
  ["src/components/scholars/ScholarDetailClient.tsx", ["scholars.archive"]],
  ["src/components/past-beneficiaries/BeneficiariesClient.tsx", ["beneficiaries.delete", "records.bulk_delete"]],
  ["src/components/resources/ResourcesClient.tsx", ["resources.delete"]],
  ["src/components/resources/ManagedFiles.tsx", ["resources.delete"]],
  ["src/components/layout/UserMenu.tsx", ["team.manage"]],
];

for (const [path, permissions] of COMPONENT_GATES) {
  test(`${path.split("/").pop()} asks about ${permissions.join(", ")}`, () => {
    const source = read(path);
    for (const permission of permissions) {
      assert.ok(
        source.includes(`useCan("${permission}")`),
        `${path} does not gate anything on ${permission}`
      );
    }
  });
}

test("the Delete controls are all behind a permission", () => {
  // Narrower than the list above and harder to satisfy by accident: no list
  // may render a Delete without a `can…` flag in front of it.
  for (const path of [
    "src/components/applicants/ApplicantsClient.tsx",
    "src/components/scholars/ScholarsClient.tsx",
    "src/components/past-beneficiaries/BeneficiariesClient.tsx",
  ]) {
    const source = read(path);
    for (const match of source.matchAll(/\n(\s*)\{can([A-Za-z]*)Delete && \(/g)) {
      assert.ok(match[2] === "" || match[2] === "Bulk", `unexpected delete gate in ${path}`);
    }
    assert.match(source, /\{canDelete && \(/, `${path} renders Delete without a gate`);
    assert.match(source, /\{canBulkDelete && \(/, `${path} renders Delete selected without a gate`);
  }
});

// ── Sidebar and pages agree ──────────────────────────────────────────────────

test("every sidebar entry but the dashboard names a view permission", () => {
  const whole = read("src/components/layout/Sidebar.tsx");
  // The nav groups only: the footer links leave the app and are plain anchors.
  const sidebar = whole.slice(
    whole.indexOf("const NAV_GROUPS"),
    whole.indexOf("const FOOTER_LINKS")
  );
  const entries = [...sidebar.matchAll(/href: "([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(entries, ["/", "/applicants", "/scholars", "/past-beneficiaries", "/resources"]);

  for (const section of SECTIONS) {
    const href = section.dir.replace("src/app", "");
    const entry = sidebar.slice(sidebar.indexOf(`href: "${href}"`));
    assert.ok(
      entry.slice(0, entry.indexOf("}")).includes(`permission: "${section.view}"`),
      `the ${href} entry does not name ${section.view}`
    );
  }
  // Hidden entries are filtered out, not merely dimmed.
  assert.ok(whole.includes("permissions.has(item.permission)"), "the entries are not filtered");
});

test("every page in a section checks the permission its own controls need", () => {
  const pages = UI_FILES.filter((path) => path.endsWith("/page.tsx"));
  for (const path of pages) {
    const required = pageRule(path);
    if (!required) {
      assert.ok(
        path in UNSECTIONED_PAGES,
        `${path} is in no section and has no reason recorded for skipping the check`
      );
      continue;
    }
    assert.ok(
      read(path).includes(`requirePageAccess("${required}")`),
      `${path} does not check ${required}, so a hidden link or button is still reachable`
    );
  }
});

test("requirePageAccess redirects rather than rendering", () => {
  const staffAuth = read("src/lib/staff-auth.ts");
  const start = staffAuth.indexOf("export async function requirePageAccess");
  assert.notEqual(start, -1, "requirePageAccess is gone");
  const source = staffAuth.slice(start);
  assert.ok(source.includes("await requireStaffSession()"), "it no longer requires a session");
  assert.ok(/redirect\("\/"\)/.test(source), "it no longer redirects");
});

// ── Every action that changes data checks a permission ───────────────────────

/**
 * Read-only exports, each with the reason it needs no permission of its own.
 * Everything else exported from the two action modules has to check one.
 */
const UNGUARDED_EXPORTS: Record<string, string> = {};

test("every exported server action checks a permission", () => {
  for (const [module, source] of [
    ["src/lib/actions.ts", ACTIONS_SOURCE],
    ["src/lib/bulk-actions.ts", BULK_SOURCE],
  ] as const) {
    const exported = exportedActions(source);
    assert.ok(exported.length > 0, `${module} exports no actions, so this test proves nothing`);
    for (const name of exported) {
      if (name in UNGUARDED_EXPORTS) continue;
      const required = permissionsRequiredBy(source, name);
      assert.ok(
        required.length > 0,
        `${module}: ${name} is a public endpoint that checks no permission`
      );
      for (const permission of required) {
        assert.ok(isPermission(permission), `${module}: ${name} checks ${permission}, which is not a permission`);
      }
    }
  }
});

test("a guard runs before the action reaches Firestore or Storage", () => {
  // A check that happens after the write is not a check. Only `actions.ts` is
  // walked here: the bulk module guards inside two private helpers, which
  // guards.test.ts covers directly.
  const reaches = ["getStaffFirestore(", "uploadStaffFile(", "deleteStaffFile(", "deleteStaffPhoto("];
  for (const name of exportedActions(ACTIONS_SOURCE)) {
    if (name in UNGUARDED_EXPORTS) continue;
    const source = body(ACTIONS_SOURCE, name);
    const guard = source.indexOf("requirePermission(");
    assert.notEqual(guard, -1, `${name} has no guard`);
    for (const reach of reaches) {
      const first = source.indexOf(reach);
      if (first !== -1) assert.ok(guard < first, `${name} reaches ${reach} before checking anything`);
    }
  }
});

test("the exports that read also check one, because a CSV is the records", () => {
  // An export is a read, but it is every field of every row in one file, so it
  // is the one read this app guards.
  for (const name of ["exportApplicantsCSV", "exportScholarsCSV", "exportBeneficiariesCSV"]) {
    assert.deepEqual(permissionsRequiredBy(ACTIONS_SOURCE, name), ["records.export"]);
  }
});

// ── Two roles, end to end ────────────────────────────────────────────────────

/** Every action, with the permissions it demands, resolved from the source. */
const ACTION_REQUIREMENTS: Array<[module: string, name: string, required: Permission[]]> = [
  ...exportedActions(ACTIONS_SOURCE).map(
    (name) =>
      ["actions", name, permissionsAlwaysRequiredBy(ACTIONS_SOURCE, name)] as [
        string,
        string,
        Permission[],
      ]
  ),
  ...exportedActions(BULK_SOURCE).map(
    (name) =>
      ["bulk-actions", name, permissionsAlwaysRequiredBy(BULK_SOURCE, name)] as [
        string,
        string,
        Permission[],
      ]
  ),
];

/**
 * The same table with the one-branch guards put back, for asking "is there an
 * action this control leads to at all" rather than "could everyone use it".
 */
const ACTION_FULL_REQUIREMENTS: Array<[name: string, required: Permission[]]> = [
  ...exportedActions(ACTIONS_SOURCE).map(
    (name) => [name, permissionsRequiredBy(ACTIONS_SOURCE, name)] as [string, Permission[]]
  ),
  ...exportedActions(BULK_SOURCE).map(
    (name) => [name, permissionsRequiredBy(BULK_SOURCE, name)] as [string, Permission[]]
  ),
];

test("every guard declared conditional really sits inside a branch", () => {
  for (const [name, permission] of CONDITIONAL_GUARDS) {
    const source = body(ACTIONS_SOURCE, name);
    const line = source
      .split("\n")
      .find((text) => text.includes(`requirePermission("${permission}")`));
    assert.ok(line, `${name} no longer checks ${permission} at all`);
    const indent = line.length - line.trimStart().length;
    assert.ok(
      indent > 2,
      `${name}'s ${permission} guard is no longer nested, so it applies to every caller`
    );
    // And the action still demands something of everyone.
    assert.ok(
      permissionsAlwaysRequiredBy(ACTIONS_SOURCE, name).length > 0,
      `${name} only has a conditional guard, so one branch is unguarded`
    );
  }
});

/** Which actions a role could complete: it needs every permission the action asks for. */
function actionsAllowedFor(roleId: string): string[] {
  const held = resolvePermissions({ roles: [roleId] });
  return ACTION_REQUIREMENTS.filter(([, , required]) =>
    required.every((permission) => held.has(permission))
  ).map(([, name]) => name);
}

/** Every permission any component in the UI hides a control on. */
const UI_GATES: Array<[path: string, permission: Permission]> = UI_FILES.flatMap((path) =>
  gatedOn(read(path), "useCan").map((permission) => [path, permission as Permission] as [string, Permission])
);

test("a viewer can complete no action at all", () => {
  // The whole point of the role: it reads, and the moment it tries to write,
  // the action itself refuses it -- not the button being absent.
  assert.deepEqual(actionsAllowedFor("viewer"), []);
});

test("a viewer is offered no control anywhere in the UI", () => {
  const held = resolvePermissions({ roles: ["viewer"] });
  for (const [path, permission] of UI_GATES) {
    assert.equal(
      held.has(permission),
      false,
      `${path} would offer a viewer the ${permission} control`
    );
  }
  // And the pages it can open are exactly the four lists and their details:
  // every /new and /edit page checks a create or edit permission it lacks.
  const openable = UI_FILES.filter((path) => path.endsWith("/page.tsx")).filter((path) => {
    const required = pageRule(path);
    return required !== null && held.has(required);
  });
  assert.equal(
    openable.some((path) => path.includes("/new/") || path.includes("/edit/")),
    false,
    "a viewer can open a form it could not submit"
  );
  assert.ok(openable.length >= 4, "a viewer cannot open the lists it is supposed to read");
});

test("a scholarship officer runs the programme but destroys no record", () => {
  const allowed = new Set(actionsAllowedFor("scholarship-officer"));

  // The work the role exists for.
  for (const name of [
    "createApplicant",
    "updateApplicant",
    "updateApplicantStatus",
    "addSelectedApplicantToScholars",
    "uploadApplicantDocument",
    "addApplicantOtherDoc",
    "createScholar",
    "updateScholar",
    "updateScholarProgramStatus",
    "uploadScholarReportCard",
    "addScholarActivityNote",
    "createPastBeneficiary",
    "updatePastBeneficiary",
    "uploadManagedFormFile",
    "renameManagedFormFile",
    /*
     * Added when the website adopted them into the role. Detaching a
     * document is the one delete it holds: this role attaches the file in
     * the first place, and a wrong report card on a child's record is a
     * thing to take down now rather than a ticket for a superadmin. The
     * records behind the documents stay undeletable, which the next loop
     * is what proves.
     */
    "removeApplicantOtherDoc",
    "removeScholarOtherDocument",
    // Exports and multi-row status changes: triage, not destruction.
    "exportApplicantsCSV",
    "exportScholarsCSV",
    "exportBeneficiariesCSV",
    "bulkUpdateApplicantStatus",
    "bulkUpdateScholarStatus",
  ]) {
    assert.ok(allowed.has(name), `the officer cannot ${name}, which is the job`);
  }

  // Nothing that destroys, nothing that decides who wins, nothing to do with
  // the team. `updateScholarProgramStatus` is in both lists on purpose: the
  // officer may change a status but not the one that archives, which the
  // second permission on that action is for.
  for (const name of [
    "deleteApplicant",
    "clearApplicants",
    "deleteScholar",
    "deletePastBeneficiary",
    "deleteFormTemplate",
    "deleteManagedFormFile",
    "saveSettings",
    "recomputeAllScores",
    "bulkDeleteApplicants",
    "bulkDeleteScholars",
    "bulkDeletePastBeneficiaries",
  ]) {
    assert.ok(!allowed.has(name), `the officer can ${name}, which it must not`);
  }

  const held = resolvePermissions({ roles: ["scholarship-officer"] });
  assert.equal(held.has("scholars.archive"), false, "the officer can archive a scholar");
  assert.equal(held.has("team.manage"), false, "the officer can manage the team");
  assert.equal(held.has("resources.delete"), false, "the officer can empty the resource library");

  /*
   * The line the three added permissions have to stay the right side of.
   * A multi-row delete needs `records.bulk_delete`, which is
   * superadmin-only, so holding `records.bulk_edit` does not get the
   * officer near one -- and `documents.delete` detaches a file without
   * reaching the record it hangs off.
   */
  assert.equal(held.has("records.bulk_delete"), false, "the officer can bulk-delete");
  for (const name of ["applicants.delete", "scholars.delete", "beneficiaries.delete"] as const) {
    assert.equal(held.has(name), false, `the officer holds ${name}`);
  }
});

test("every control a role is offered is an action it could finish", () => {
  // The two halves of this file meeting: for each role, nothing the UI draws
  // leads to an action that would refuse it. Checked per permission rather
  // than per button, which is as fine-grained as the source can tell us.
  for (const roleId of ["viewer", "scholarship-officer", "staff-legacy", "superadmin"]) {
    const held = resolvePermissions({ roles: [roleId] });
    const offered = new Set(
      UI_GATES.filter(([, permission]) => held.has(permission)).map(([, permission]) => permission)
    );
    for (const permission of offered) {
      const satisfiable = ACTION_FULL_REQUIREMENTS.some(
        ([, required]) =>
          required.includes(permission) && required.every((needed) => held.has(needed))
      );
      const onAPage = UI_FILES.some(
        (path) => path.endsWith("/page.tsx") && read(path).includes(`requirePageAccess("${permission}")`)
      );
      assert.ok(
        satisfiable || onAPage,
        `${roleId} is offered a ${permission} control with no action or page it could reach`
      );
    }
  }
});
