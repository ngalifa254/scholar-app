/**
 * The permission table. Run with `pnpm test`.
 *
 * `access.ts` is pure on purpose, so this is a plain unit test: no Firestore,
 * no session, no Next.js. The source-level test in `guards.test.ts` is what
 * checks that the server actions actually consult the table.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { PERMISSIONS, PERMISSION_DENIED, can, type Permission } from "./access";
import type { StaffRole } from "./team-rules";

test("a superadmin holds every permission", () => {
  for (const permission of PERMISSIONS) {
    assert.equal(can("superadmin", permission), true, `superadmin should hold ${permission}`);
  }
});

test("a staff member holds none of them", () => {
  for (const permission of PERMISSIONS) {
    assert.equal(can("staff", permission), false, `staff should not hold ${permission}`);
  }
});

test("the destructive actions are named, one by one", () => {
  // Spelled out rather than looped, so that moving a permission to staff has to
  // be a deliberate edit here as well as in the table.
  const superadminOnly: Permission[] = [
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
  for (const permission of superadminOnly) {
    assert.equal(can("staff", permission), false);
    assert.equal(can("superadmin", permission), true);
  }
  assert.deepEqual([...PERMISSIONS].sort(), [...superadminOnly].sort(), "a permission was added or removed without updating this test");
});

test("no session, no role, nonsense role: refused", () => {
  for (const permission of PERMISSIONS) {
    assert.equal(can(null, permission), false);
    assert.equal(can(undefined, permission), false);
    // What a tampered or hand-edited `admins` record could carry.
    assert.equal(can("SUPERADMIN" as StaffRole, permission), false);
    assert.equal(can("admin" as StaffRole, permission), false);
    assert.equal(can("" as StaffRole, permission), false);
    assert.equal(can("__proto__" as StaffRole, permission), false);
    assert.equal(can("constructor" as StaffRole, permission), false);
  }
});

test("every permission has a refusal message for the person who hit it", () => {
  for (const permission of PERMISSIONS) {
    const message = PERMISSION_DENIED[permission];
    assert.ok(message && message.length > 0, `${permission} has no message`);
    assert.ok(message.endsWith("."), `${permission}'s message should be a sentence`);
    // The message is shown in the UI, so it should not leak the permission name.
    assert.ok(!message.includes(permission), `${permission}'s message quotes the permission name`);
  }
});
