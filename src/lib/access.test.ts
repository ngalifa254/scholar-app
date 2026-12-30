/**
 * The wording a refusal carries.
 *
 * `access.ts` is all that is left of the old role table: the model moved to
 * `permissions.ts` and is tested there. What is tested here is that every
 * permission a server action refuses has a sentence written for the person who
 * hit it, and that the sentence does not read like a stack trace.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { GUARDED_PERMISSIONS, deniedMessage } from "./access";
import { isPermission, resolvePermissions, type Permission } from "./permissions";

test("every guarded permission is a real permission", () => {
  for (const permission of GUARDED_PERMISSIONS) {
    assert.ok(isPermission(permission), `${permission} is not in the catalogue`);
  }
});

test("every guarded permission is one a staff account does not hold", () => {
  // A guard with wording like "only a superadmin can ..." in front of an action
  // that staff can reach anyway would be a lie in the UI and dead code here.
  const staff = resolvePermissions({ role: "staff" });
  for (const permission of GUARDED_PERMISSIONS) {
    assert.equal(staff.has(permission), false, `staff hold ${permission}, which is guarded`);
  }
});

test("every guarded permission has a sentence of its own", () => {
  for (const permission of GUARDED_PERMISSIONS) {
    const message = deniedMessage(permission);
    assert.ok(message.length > 0, `${permission} has no message`);
    assert.ok(message.endsWith("."), `${permission}'s message is not a sentence`);
    assert.ok(/^[A-Z]/.test(message), `${permission}'s message does not start a sentence`);
    // It is shown in the UI, so it should not leak the permission name.
    assert.ok(!message.includes(permission), `${permission}'s message quotes the permission name`);
    assert.notEqual(
      message,
      deniedMessage("applicants.view"),
      `${permission} falls through to the general message`
    );
  }
});

test("every action guarded in a server action has wording", () => {
  // Named rather than derived: dropping one from access.ts should fail here,
  // not silently fall back to the general sentence.
  assert.deepEqual([...GUARDED_PERMISSIONS].sort(), [
    "applicants.delete",
    "applicants.purge",
    "beneficiaries.delete",
    "records.bulk_delete",
    "resources.delete",
    "scholars.archive",
    "scholars.delete",
    "scoring.recompute",
    "settings.edit",
    "team.manage",
    "team.manage_superadmins",
  ] as Permission[]);
});

test("a permission with no wording of its own still refuses in a sentence", () => {
  // Adding a guard must never produce an empty error, whatever is in the table.
  const message = deniedMessage("documents.delete");
  assert.ok(message.endsWith("."));
  assert.ok(!message.includes("documents.delete"));
});
