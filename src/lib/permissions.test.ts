/**
 * The permission catalogue and how a record resolves to a set of permissions.
 *
 * `permissions.ts` is pure, so this is a plain unit test: no Firestore, no
 * session, no Next.js. What reads it per request is `resolveStaffAccess` in
 * `staff-auth.ts`; that the server actions call the guard at all is
 * `guards.test.ts`, and the drift against the website's canonical copy is
 * `permissions-drift.test.ts`.
 *
 * The test that matters most is "phase 1 changes nothing": a superadmin and a
 * legacy staff account must come out of this exactly where the role table they
 * replaced left them.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUILT_IN_ROLES,
  BUILT_IN_ROLE_IDS,
  PERMISSIONS,
  PERMISSION_CATALOGUE,
  SUPERADMIN_ONLY_PERMISSIONS,
  UNASSIGNED_BUILT_IN_ROLE_IDS,
  customRoleIds,
  isBuiltInRoleId,
  isPermission,
  readRoleIds,
  readRolePermissions,
  resolvePermissions,
  rolesForLegacyRole,
  type Permission,
} from "./permissions";

/**
 * What `can(role, permission)` answered before the catalogue replaced it.
 *
 * Spelled out rather than derived, so that moving one of them has to be a
 * deliberate edit here as well as in the catalogue. These ten are the whole of
 * the access hotfix: every one is checked in a server action today.
 */
const WAS_SUPERADMIN_ONLY: Permission[] = [
  "applicants.delete",
  "applicants.purge",
  "scholars.delete",
  "scholars.archive",
  "beneficiaries.delete",
  "resources.delete",
  "records.bulk_delete",
  "settings.edit",
  "scoring.recompute",
  "team.manage",
];

const staffLegacy = new Set<Permission>(BUILT_IN_ROLES["staff-legacy"].permissions);

// ── The catalogue itself ──────────────────────────────────────────────────

test("every permission is named once", () => {
  assert.equal(new Set(PERMISSIONS).size, PERMISSIONS.length, "a name is listed twice");
  assert.equal(PERMISSIONS.length, PERMISSION_CATALOGUE.length);
});

test("every permission is spelled like a permission and says what it covers", () => {
  for (const entry of PERMISSION_CATALOGUE) {
    assert.match(entry.name, /^[a-z]+(\.[a-z_]+)+$/, `${entry.name} is oddly spelled`);
    assert.ok(entry.summary.length > 0, `${entry.name} has no summary`);
    assert.ok(
      entry.app === "website" || entry.app === "student-center" || entry.app === "both",
      `${entry.name} belongs to no app`
    );
    assert.ok(isPermission(entry.name));
  }
});

test("isPermission refuses anything that is not in the catalogue", () => {
  for (const value of ["", "applicants", "applicants.DELETE", "resources.manage", 7, null, undefined, {}]) {
    assert.equal(isPermission(value), false, `${String(value)} passed`);
  }
  // resources.manage was split in two; nothing should still answer to it.
  assert.ok(isPermission("resources.edit"));
  assert.ok(isPermission("resources.delete"));
});

// ── The two roles that exist ──────────────────────────────────────────────

test("a superadmin holds every permission", () => {
  const granted = resolvePermissions({ role: "superadmin" });
  assert.equal(granted.size, PERMISSIONS.length);
  for (const permission of PERMISSIONS) assert.ok(granted.has(permission));
});

test("staff-legacy is the catalogue minus the superadmin-only names", () => {
  const expected = PERMISSIONS.filter((name) => !SUPERADMIN_ONLY_PERMISSIONS.includes(name));
  assert.deepEqual([...staffLegacy].sort(), [...expected].sort());
  assert.equal(staffLegacy.size, PERMISSIONS.length - SUPERADMIN_ONLY_PERMISSIONS.length);
});

test("phase 1 changes nothing: staff keep none of the ten guarded actions", () => {
  const staff = resolvePermissions({ role: "staff" });
  const superadmin = resolvePermissions({ role: "superadmin" });
  for (const permission of WAS_SUPERADMIN_ONLY) {
    assert.equal(staff.has(permission), false, `staff regained ${permission}`);
    assert.equal(superadmin.has(permission), true, `superadmin lost ${permission}`);
  }
});

test("phase 1 changes nothing: staff keep everything else they had", () => {
  const staff = resolvePermissions({ role: "staff" });
  // The things the hotfix deliberately left with staff, named so a later edit
  // to the superadmin-only list cannot quietly take one away.
  for (const permission of [
    "applicants.view", "applicants.create", "applicants.edit", "applicants.status",
    "scholars.view", "scholars.create", "scholars.edit",
    "beneficiaries.view", "beneficiaries.create", "beneficiaries.edit",
    "documents.view", "documents.upload", "documents.delete",
    "resources.view", "resources.edit",
    "settings.view", "records.export", "records.bulk_edit", "team.view",
  ] as Permission[]) {
    assert.equal(staff.has(permission), true, `staff lost ${permission}`);
  }
});

test("migrating a staff account onto staff-legacy grants exactly the same thing", () => {
  const before = resolvePermissions({ role: "staff" });
  const after = resolvePermissions({ role: "staff", roles: ["staff-legacy"] });
  assert.deepEqual([...after].sort(), [...before].sort());
});

test("migrating a superadmin grants exactly the same thing", () => {
  const before = resolvePermissions({ role: "superadmin" });
  const after = resolvePermissions({ role: "superadmin", roles: ["superadmin"] });
  assert.deepEqual([...after].sort(), [...before].sort());
  // And by the role id alone, for an account with no legacy field left.
  assert.deepEqual([...resolvePermissions({ roles: ["superadmin"] })].sort(), [...before].sort());
});

// ── Resolution: everything that is not one of those two ───────────────────

test("an unknown role resolves to nothing", () => {
  for (const record of [
    {},
    { role: "viewer" },
    { role: "SUPERADMIN" },
    { role: "" },
    { role: null },
    { role: 7 },
    { roles: [] },
    { roles: ["no-such-role"] },
    { role: "staff", roles: ["no-such-role"] },
    { roles: "staff-legacy" },
    { roles: [7, null, {}] },
  ]) {
    assert.equal(resolvePermissions(record).size, 0, `${JSON.stringify(record)} granted something`);
  }
});

test("a role id that is a prototype key grants nothing and does not throw", () => {
  // The roles array comes from a document a person edits by hand, so these are
  // values it can really hold.
  for (const id of ["__proto__", "constructor", "prototype", "hasOwnProperty", "toString"]) {
    const granted = resolvePermissions({ roles: [id] });
    assert.equal(granted.size, 0, `${id} granted something`);
    assert.equal(isBuiltInRoleId(id), false, `${id} passed as a built-in role id`);
  }
});

test("role ids are unioned, and a built-in one is answered from code", () => {
  const granted = resolvePermissions({ roles: ["finance", "scholarship-officer"] });
  assert.ok(granted.has("donations.confirm"), "the finance half is missing");
  assert.ok(granted.has("applicants.create"), "the officer half is missing");
  assert.equal(granted.has("applicants.delete"), false, "the union invented a delete");
});

test("a built-in role cannot be widened by editing its Firestore document", () => {
  const tampered = new Map<string, readonly string[]>([
    ["scholarship-officer", ["applicants.purge", "team.manage"]],
  ]);
  const granted = resolvePermissions({ roles: ["scholarship-officer"] }, tampered);
  assert.equal(granted.has("applicants.purge"), false, "a seeded document widened a built-in role");
  assert.equal(granted.has("team.manage"), false);
  assert.ok(granted.has("applicants.create"), "the built-in definition was not used");
  // Which is also why it is never looked up.
  assert.deepEqual(customRoleIds({ roles: ["scholarship-officer"] }), []);
});

test("a custom role is read from Firestore, and only its real permissions count", () => {
  const custom = new Map<string, readonly string[]>([
    ["intern", ["applicants.view", "not.a.permission", "applicants.purge"]],
  ]);
  const granted = resolvePermissions({ roles: ["intern"] }, custom);
  assert.deepEqual([...granted].sort(), ["applicants.purge", "applicants.view"]);
  assert.deepEqual(customRoleIds({ roles: ["intern"] }), ["intern"]);
  // A custom role nobody has written yet contributes nothing rather than failing.
  assert.equal(resolvePermissions({ roles: ["intern"] }).size, 0);
});

test("a superadmin needs no role lookup at all", () => {
  assert.deepEqual(customRoleIds({ role: "superadmin", roles: ["intern"] }), []);
  assert.deepEqual(customRoleIds({ roles: ["superadmin", "intern"] }), []);
});

test("readRoleIds trims, dedupes and drops what it cannot use", () => {
  assert.deepEqual(readRoleIds({ roles: ["  finance  ", "finance", "", 7, null, "viewer"] }), [
    "finance",
    "viewer",
  ]);
  assert.deepEqual(readRoleIds({}), []);
  assert.deepEqual(readRoleIds({ roles: "finance" }), []);
});

test("readRolePermissions keeps only catalogue names, once each", () => {
  assert.deepEqual(
    readRolePermissions(["applicants.view", "applicants.view", "nope", 7, null, "resources.edit"]),
    ["applicants.view", "resources.edit"]
  );
  assert.deepEqual(readRolePermissions(undefined), []);
  assert.deepEqual(readRolePermissions("applicants.view"), []);
});

test("rolesForLegacyRole translates only the two roles that exist", () => {
  assert.deepEqual(rolesForLegacyRole("superadmin"), ["superadmin"]);
  assert.deepEqual(rolesForLegacyRole("staff"), ["staff-legacy"]);
  for (const role of ["viewer", "", null, undefined, 7]) {
    assert.deepEqual(rolesForLegacyRole(role), [], `${String(role)} was translated`);
  }
});

// ── The roles nobody holds yet ────────────────────────────────────────────

test("seeding a new role cannot widen anything: each is a subset of staff-legacy", () => {
  for (const id of UNASSIGNED_BUILT_IN_ROLE_IDS) {
    for (const permission of BUILT_IN_ROLES[id].permissions) {
      assert.ok(
        staffLegacy.has(permission),
        `${id} holds ${permission}, which a staff account does not`
      );
    }
  }
});

test("the scholarship officer may upload a template but not delete one", () => {
  const granted = resolvePermissions({ roles: ["scholarship-officer"] });
  assert.ok(granted.has("resources.view"));
  assert.ok(granted.has("resources.edit"), "the officer cannot upload a template");
  assert.equal(granted.has("resources.delete"), false, "the officer can delete a template");
});

test("the scholarship officer destroys nothing", () => {
  const granted = resolvePermissions({ roles: ["scholarship-officer"] });
  for (const permission of WAS_SUPERADMIN_ONLY) {
    assert.equal(granted.has(permission), false, `the officer holds ${permission}`);
  }
  // Nor anything on the website dashboard, nor anything the two apps share.
  for (const entry of PERMISSION_CATALOGUE) {
    if (entry.app === "student-center") continue;
    if (entry.name === "admins.self.view") continue;
    assert.equal(granted.has(entry.name), false, `the officer holds ${entry.name}`);
  }
});

test("every role is declared, described and carries only real permissions", () => {
  assert.deepEqual([...BUILT_IN_ROLE_IDS].sort(), Object.keys(BUILT_IN_ROLES).sort());
  for (const id of BUILT_IN_ROLE_IDS) {
    const role = BUILT_IN_ROLES[id];
    assert.ok(role.name.length > 0, `${id} has no name`);
    assert.ok(role.description.length > 0, `${id} has no description`);
    assert.equal(role.builtIn, true);
    assert.ok(role.permissions.length > 0, `${id} grants nothing`);
    for (const permission of role.permissions) {
      assert.ok(isPermission(permission), `${id} holds ${permission}, which is not a permission`);
    }
    assert.equal(
      new Set(role.permissions).size,
      role.permissions.length,
      `${id} lists a permission twice`
    );
    assert.ok(isBuiltInRoleId(id));
  }
});

test("every role but superadmin can finish loading the dashboard shell", () => {
  for (const id of BUILT_IN_ROLE_IDS) {
    assert.ok(
      new Set(BUILT_IN_ROLES[id].permissions).has("admins.self.view"),
      `${id} cannot read its own role`
    );
  }
});
