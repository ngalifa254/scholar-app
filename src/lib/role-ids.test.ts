/**
 * The guard on a `roles/{roleId}` document id.
 *
 * A role id comes out of an `admins/{uid}` document and goes into a Firestore
 * REST URL, so these are the values a hand-edited record can carry and the
 * ones that must not reach a fetch. See `role-ids.ts`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { isUsableRoleId } from "./role-ids";
import { BUILT_IN_ROLE_IDS } from "./permissions";

test("the role ids this app actually uses are usable", () => {
  for (const id of BUILT_IN_ROLE_IDS) {
    assert.ok(isUsableRoleId(id), `${id} was refused`);
  }
  for (const id of ["intern", "a", "role_1", "Role.One", "rôle"]) {
    assert.ok(isUsableRoleId(id), `${id} was refused`);
  }
});

test("a path is refused, so a role id cannot read another document", () => {
  // `firebase-rest.ts` splits a document path on "/" and encodes each segment,
  // which leaves ".." intact for fetch to normalise away.
  for (const id of [
    "..",
    ".",
    "../admins/abc123",
    "roles/x",
    "/",
    "a/b",
  ]) {
    assert.equal(isUsableRoleId(id), false, `${id} was accepted`);
  }
});

test("Firestore's own reserved and impossible ids are refused", () => {
  for (const id of ["", "__proto__", "__name__", "__id__"]) {
    assert.equal(isUsableRoleId(id), false, `${id} was accepted`);
  }
  // A double underscore that is not a wrapper is fine.
  assert.ok(isUsableRoleId("__proto"));
  assert.ok(isUsableRoleId("staff__legacy"));
});

test("an id that only looks like a path is a plain id", () => {
  // encodeURIComponent escapes the % as well, so this stays one segment and
  // reads a role that does not exist rather than escaping the collection. It
  // is here so that tightening the rule above is a deliberate decision, not a
  // reaction to a value that was never dangerous.
  assert.ok(isUsableRoleId("..%2Fadmins"));
  assert.ok(isUsableRoleId("..admins"));
});

test("a control character is refused", () => {
  for (const id of ["a\u0000b", "a\nb", "a\tb", "a\u007fb"]) {
    assert.equal(isUsableRoleId(id), false, `${JSON.stringify(id)} was accepted`);
  }
});

test("the length limit is on bytes, not characters", () => {
  assert.ok(isUsableRoleId("a".repeat(1500)));
  assert.equal(isUsableRoleId("a".repeat(1501)), false);
  // Four bytes each, so 376 of them is over the limit.
  assert.equal(isUsableRoleId("\u{1F600}".repeat(376)), false);
  assert.ok(isUsableRoleId("\u{1F600}".repeat(375)));
});

test("anything that is not a string is refused", () => {
  for (const value of [undefined, null, 7, {}, [], true, Symbol("x")]) {
    assert.equal(isUsableRoleId(value), false, `${String(value)} was accepted`);
  }
});
