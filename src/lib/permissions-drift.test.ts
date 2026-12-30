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
 * There are no declared exceptions. The two differences this test was written
 * to hold -- the `resources.manage` split and the nine Student Center names
 * withheld from staff-legacy -- have both been adopted by the website, so the
 * comparison is now exact. Keep it that way: an exception here is a promise to
 * reconcile later, and the only reason to add one is that a change has to ship
 * in one repository before the other.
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
  SUPERADMIN_ONLY_PERMISSIONS,
  UNASSIGNED_BUILT_IN_ROLE_IDS,
} from "./permissions";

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
  BUILT_IN_ROLES: Record<string, { name: string; permissions: readonly string[] }>;
  BUILT_IN_ROLE_IDS: readonly string[];
  UNASSIGNED_BUILT_IN_ROLE_IDS: readonly string[];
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

test("the canonical catalogue is where this file expects it", { skip }, () => {
  assert.ok(path && readFileSync(path, "utf8").includes("PERMISSION_CATALOGUE"));
});

test("both copies name exactly the same permissions", { skip }, async () => {
  const theirs = await canonical();
  assert.deepEqual(
    [...PERMISSIONS].sort(),
    [...theirs.PERMISSIONS].sort(),
    "the two catalogues no longer name the same permissions"
  );
  // In the same order, too: SUPERADMIN_ONLY_PERMISSIONS is kept in catalogue
  // order on both sides, which only means anything if the order matches.
  assert.deepEqual([...PERMISSIONS], [...theirs.PERMISSIONS], "the catalogue order differs");
});

test("every permission means the same thing in both copies", { skip }, async () => {
  const theirs = await canonical();
  const theirSummaries = new Map(theirs.PERMISSION_CATALOGUE.map((e) => [e.name, e.summary]));
  const theirApps = new Map(theirs.PERMISSION_CATALOGUE.map((e) => [e.name, e.app]));
  for (const entry of PERMISSION_CATALOGUE) {
    assert.equal(
      entry.summary,
      theirSummaries.get(entry.name),
      `${entry.name} is summarised differently here`
    );
    assert.equal(entry.app, theirApps.get(entry.name), `${entry.name} belongs to another app here`);
  }
});

test("the same roles exist, granting the same permissions", { skip }, async () => {
  const theirs = await canonical();
  assert.deepEqual([...BUILT_IN_ROLE_IDS].sort(), [...theirs.BUILT_IN_ROLE_IDS].sort());
  assert.deepEqual(
    [...UNASSIGNED_BUILT_IN_ROLE_IDS].sort(),
    [...theirs.UNASSIGNED_BUILT_IN_ROLE_IDS].sort(),
    "the two copies disagree about which roles are assigned to nobody"
  );
  for (const id of BUILT_IN_ROLE_IDS) {
    assert.equal(BUILT_IN_ROLES[id].name, theirs.BUILT_IN_ROLES[id].name, `${id} is named differently`);
    assert.deepEqual(
      [...BUILT_IN_ROLES[id].permissions].sort(),
      [...theirs.BUILT_IN_ROLES[id].permissions].sort(),
      `the ${id} role differs between the two copies`
    );
  }
});

test("both copies withhold the same permissions from staff", { skip }, async () => {
  const theirs = await canonical();
  assert.deepEqual(
    [...SUPERADMIN_ONLY_PERMISSIONS],
    [...theirs.SUPERADMIN_ONLY_PERMISSIONS],
    "the two copies disagree about what a staff account may not do"
  );
});
