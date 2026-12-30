/**
 * Drift between this copy of the catalogue and the website's canonical one.
 *
 * `permissions.ts` is a copy. The Wahome Foundation website repository owns
 * the list, and the two apps share the Firestore `admins` collection, so a
 * role has to mean the same thing on both sides of it. Nothing enforces that
 * at build time -- the two live in separate repositories and deploy
 * separately -- so this test reads the canonical file and compares.
 *
 * It needs the website repository checked out next to this one, or named by
 * `WAHOME_WEBSITE_PATH`. Where it is not there, as in CI and on a machine with
 * only this repository, the tests skip rather than fail: a missing sibling is
 * not drift. What it catches is the case that matters -- both repositories
 * present, someone editing one of them, and the difference going unnoticed.
 *
 * The two deliberate differences are declared below, as data. When the website
 * adopts either of them, these tests fail and say so, which is how the
 * exception gets removed rather than quietly outliving its reason.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BUILT_IN_ROLES,
  BUILT_IN_ROLE_IDS,
  PERMISSIONS,
  PERMISSION_CATALOGUE,
  SUPERADMIN_ONLY_AHEAD_OF_WEBSITE,
  SUPERADMIN_ONLY_PERMISSIONS,
} from "./permissions";

/**
 * The permission this app splits in two, and what it splits into.
 *
 * Student Center guards deleting a form template separately from uploading
 * one, so it cannot express the officer role with a single "manage".
 */
const SPLIT = {
  canonical: "resources.manage",
  into: ["resources.edit", "resources.delete"],
  summary: "Upload, rename and delete templates and managed files",
} as const;

const root = fileURLToPath(new URL("../../", import.meta.url));

/** Where the website repository is, if it is anywhere this test can see. */
function canonicalPath(): string | null {
  const candidates = [
    process.env.WAHOME_WEBSITE_PATH
      ? `${process.env.WAHOME_WEBSITE_PATH.replace(/[\\/]+$/, "")}/functions/src/permissions.ts`
      : null,
    `${root}../wahome-foundation-website/functions/src/permissions.ts`,
  ].filter((path): path is string => path !== null);
  return candidates.find((path) => existsSync(path)) ?? null;
}

const path = canonicalPath();
const skip = path
  ? false
  : "the website repository is not checked out beside this one (set WAHOME_WEBSITE_PATH)";

type Catalogue = {
  PERMISSIONS: readonly string[];
  PERMISSION_CATALOGUE: ReadonlyArray<{ name: string; app: string; summary: string }>;
  SUPERADMIN_ONLY_PERMISSIONS: readonly string[];
  BUILT_IN_ROLES: Record<string, { permissions: readonly string[] }>;
  BUILT_IN_ROLE_IDS: readonly string[];
};

/**
 * The canonical module, imported rather than parsed.
 *
 * It is pure data and pure functions with no imports of its own, which is what
 * makes this safe to load from outside the project: there is nothing in it to
 * run. Comparing the real arrays beats matching the source with a regex, which
 * would pass on a file that no longer compiles.
 */
async function canonical(): Promise<Catalogue> {
  assert.ok(path, "no canonical catalogue");
  return (await import(pathToFileURL(path).href)) as Catalogue;
}

/** Both copies' summaries, by name. */
function summaries(entries: ReadonlyArray<{ name: string; summary: string }>) {
  return new Map(entries.map((entry) => [entry.name, entry.summary]));
}

test("the canonical catalogue is where this file expects it", { skip }, () => {
  assert.ok(path && readFileSync(path, "utf8").includes("PERMISSION_CATALOGUE"));
});

test("no permission is added, removed or renamed, bar the one split", { skip }, async () => {
  const theirs = await canonical();
  const expected = theirs.PERMISSIONS.flatMap((name) =>
    name === SPLIT.canonical ? [...SPLIT.into] : [name]
  );
  assert.deepEqual(
    [...PERMISSIONS].sort(),
    [...expected].sort(),
    "the two catalogues no longer name the same permissions"
  );
  assert.ok(
    !PERMISSIONS.includes(SPLIT.canonical as never),
    `${SPLIT.canonical} is back; it was split into ${SPLIT.into.join(" and ")}`
  );
});

test("the split is still a difference the website has not made", { skip }, async () => {
  const theirs = await canonical();
  assert.ok(
    theirs.PERMISSIONS.includes(SPLIT.canonical),
    `the website has dropped ${SPLIT.canonical}: reconcile the two catalogues and ` +
      "delete the SPLIT exception from this test"
  );
  for (const name of SPLIT.into) {
    assert.ok(
      !theirs.PERMISSIONS.includes(name),
      `the website now defines ${name} itself: drop the SPLIT exception and compare directly`
    );
  }
  // The thing being split has not changed meaning underneath us.
  assert.equal(
    summaries(theirs.PERMISSION_CATALOGUE).get(SPLIT.canonical),
    SPLIT.summary,
    `${SPLIT.canonical} has been reworded; check the split still describes it`
  );
});

test("every shared permission means the same thing in both copies", { skip }, async () => {
  const theirs = await canonical();
  const theirSummaries = summaries(theirs.PERMISSION_CATALOGUE);
  const theirApps = new Map(theirs.PERMISSION_CATALOGUE.map((e) => [e.name, e.app]));
  for (const entry of PERMISSION_CATALOGUE) {
    if ((SPLIT.into as readonly string[]).includes(entry.name)) continue;
    assert.equal(
      entry.summary,
      theirSummaries.get(entry.name),
      `${entry.name} is summarised differently here`
    );
    assert.equal(entry.app, theirApps.get(entry.name), `${entry.name} belongs to another app here`);
  }
});

test("the split halves belong to Student Center and describe the whole", { skip }, () => {
  const ours = summaries(PERMISSION_CATALOGUE);
  for (const name of SPLIT.into) {
    const entry = PERMISSION_CATALOGUE.find((candidate) => candidate.name === name);
    assert.ok(entry, `${name} is missing`);
    assert.equal(entry.app, "student-center");
    assert.ok(ours.get(name)!.length > 0);
  }
});

test("the same roles exist, granting the same permissions", { skip }, async () => {
  const theirs = await canonical();
  assert.deepEqual([...BUILT_IN_ROLE_IDS].sort(), [...theirs.BUILT_IN_ROLE_IDS].sort());
  for (const id of BUILT_IN_ROLE_IDS) {
    if (id === "superadmin" || id === "staff-legacy") continue; // Derived; checked below.
    const expected = theirs.BUILT_IN_ROLES[id].permissions.flatMap((name) =>
      // The officer uploads and renames; it does not delete. That is the whole
      // point of the split, and the only role the split touches.
      name === SPLIT.canonical ? ["resources.edit"] : [name]
    );
    assert.deepEqual(
      [...BUILT_IN_ROLES[id].permissions].sort(),
      [...expected].sort(),
      `the ${id} role differs between the two copies`
    );
  }
});

test("the superadmin-only list differs by exactly the nine declared names", { skip }, async () => {
  const theirs = await canonical();
  const expected = new Set<string>([
    ...theirs.SUPERADMIN_ONLY_PERMISSIONS,
    ...SUPERADMIN_ONLY_AHEAD_OF_WEBSITE,
  ]);
  assert.deepEqual(
    [...SUPERADMIN_ONLY_PERMISSIONS].sort(),
    [...expected].sort(),
    "the two copies disagree about what a staff account may not do, beyond the declared nine"
  );
  // Every name the website withholds, this app withholds too. The reverse is
  // the declared difference; this direction would be a hole.
  for (const name of theirs.SUPERADMIN_ONLY_PERMISSIONS) {
    assert.ok(
      SUPERADMIN_ONLY_PERMISSIONS.includes(name as never),
      `the website withholds ${name} from staff and this app does not`
    );
  }
});

test("the nine are still ahead of the website, not behind it", { skip }, async () => {
  const theirs = await canonical();
  const caughtUp = SUPERADMIN_ONLY_AHEAD_OF_WEBSITE.filter((name) =>
    theirs.SUPERADMIN_ONLY_PERMISSIONS.includes(name)
  );
  assert.deepEqual(
    caughtUp,
    [],
    `the website now withholds ${caughtUp.join(", ")} as well: remove ${caughtUp.length === 1 ? "it" : "them"} ` +
      "from SUPERADMIN_ONLY_AHEAD_OF_WEBSITE in permissions.ts"
  );
});

test("staff-legacy is derived the same way in both copies", { skip }, async () => {
  const theirs = await canonical();
  const theirStaff = new Set(theirs.BUILT_IN_ROLES["staff-legacy"].permissions);
  const ourStaff = new Set<string>(BUILT_IN_ROLES["staff-legacy"].permissions);
  // Everything this app withholds beyond the website's own list, plus the split.
  const allowed = new Set<string>([...SUPERADMIN_ONLY_AHEAD_OF_WEBSITE, SPLIT.canonical, ...SPLIT.into]);
  for (const name of theirStaff) {
    if (allowed.has(name)) continue;
    assert.ok(ourStaff.has(name), `staff hold ${name} on the website but not here`);
  }
  for (const name of ourStaff) {
    if (allowed.has(name)) continue;
    assert.ok(theirStaff.has(name), `staff hold ${name} here but not on the website`);
  }
});
