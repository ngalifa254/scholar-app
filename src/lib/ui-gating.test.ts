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
 * The invariant worth keeping is the last one: hiding a control is a courtesy,
 * never the control. Every permission the UI hides something on is also
 * checked on the server, in the action behind the button or in the page behind
 * the link.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isPermission } from "./permissions";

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

/** Which view permission the pages in each section must check. */
const SECTIONS: Array<[dir: string, permission: string]> = [
  ["src/app/applicants", "applicants.view"],
  ["src/app/scholars", "scholars.view"],
  ["src/app/past-beneficiaries", "beneficiaries.view"],
  ["src/app/resources", "resources.view"],
];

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

test("every permission the UI gates on is checked on the server", () => {
  // The whole point of the gate is to not offer what the server would refuse,
  // so a gate on a permission nothing enforces is decoration -- and worse,
  // it reads like a control to the next person.
  const serverGuards =
    read("src/lib/actions.ts") +
    read("src/lib/bulk-actions.ts") +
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
  ["src/components/applicants/ProgrammeScoringSheet.tsx", ["scoring.recompute"]],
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

  for (const [dir, permission] of SECTIONS) {
    const href = dir.replace("src/app", "");
    const entry = sidebar.slice(sidebar.indexOf(`href: "${href}"`));
    assert.ok(
      entry.slice(0, entry.indexOf("}")).includes(`permission: "${permission}"`),
      `the ${href} entry does not name ${permission}`
    );
  }
  // Hidden entries are filtered out, not merely dimmed.
  assert.ok(whole.includes("permissions.has(item.permission)"), "the entries are not filtered");
});

test("every page in a section checks that section's view permission", () => {
  const pages = UI_FILES.filter((path) => path.endsWith("/page.tsx"));
  for (const path of pages) {
    const section = SECTIONS.find(([dir]) => path.startsWith(dir + "/"));
    if (!section) {
      assert.ok(
        path in UNSECTIONED_PAGES,
        `${path} is in no section and has no reason recorded for skipping the view check`
      );
      continue;
    }
    assert.ok(
      read(path).includes(`requirePageAccess("${section[1]}")`),
      `${path} does not check ${section[1]}, so a hidden sidebar entry is still reachable`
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
