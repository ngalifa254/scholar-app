/**
 * The team-removal rules, shared with the Wahome Foundation website's
 * `adminTeam.ts`. `removalBlocker` is pure, so it is tested directly; who may
 * call it at all is `team.manage`, covered in `access.test.ts` and
 * `guards.test.ts`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { isStaffRole, removalBlocker, toTeamMember } from "./team-rules";

const base = {
  callerUid: "caller",
  callerRole: "superadmin" as const,
  targetUid: "target",
  targetRole: "staff" as const,
  superadminCount: 2,
};

test("a superadmin may remove a staff member", () => {
  assert.equal(removalBlocker(base), null);
});

test("nobody removes their own account", () => {
  const blocker = removalBlocker({ ...base, targetUid: "caller" });
  assert.equal(blocker, "You cannot remove your own account.");
  // Even a superadmin removing themselves.
  assert.equal(
    removalBlocker({ ...base, targetUid: "caller", targetRole: "superadmin" }),
    "You cannot remove your own account."
  );
});

test("only a superadmin may remove another superadmin", () => {
  assert.equal(
    removalBlocker({ ...base, callerRole: "staff", targetRole: "superadmin" }),
    "Only a superadmin can remove another superadmin."
  );
  assert.equal(removalBlocker({ ...base, targetRole: "superadmin" }), null);
});

test("the last superadmin cannot be removed", () => {
  assert.equal(
    removalBlocker({ ...base, targetRole: "superadmin", superadminCount: 1 }),
    "The last superadmin cannot be removed."
  );
  assert.equal(
    removalBlocker({ ...base, targetRole: "superadmin", superadminCount: 0 }),
    "The last superadmin cannot be removed."
  );
});

test("only the two known roles are roles", () => {
  assert.equal(isStaffRole("staff"), true);
  assert.equal(isStaffRole("superadmin"), true);
  for (const value of ["admin", "Staff", "", null, undefined, 1, {}]) {
    assert.equal(isStaffRole(value), false, `${JSON.stringify(value)} should not be a role`);
  }
});

test("a record without a valid role is not a team member", () => {
  assert.equal(toTeamMember("uid", { role: "owner", email: "a@b.c" }), null);
  assert.equal(toTeamMember("uid", undefined), null);
  // No email anywhere: the website writes some records by hand.
  assert.equal(toTeamMember("uid", { role: "staff" }), null);
  assert.deepEqual(toTeamMember("uid", { role: "staff" }, "fallback@b.c"), {
    id: "uid",
    displayName: "fallback@b.c",
    email: "fallback@b.c",
    role: "staff",
  });
});
