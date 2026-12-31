/**
 * How a delete is started, and that nothing opens on top of its confirmation.
 *
 * Picking "Delete" in a row's ⋯ menu used to open the row's detail sheet as
 * well. The menu panel is portalled to `document.body`, so in the DOM it is
 * nowhere near the row -- but React dispatches events along the React tree,
 * and the `<DropdownMenu>` is written inside the row, so the row's `onClick`
 * ran too. The sheet then took the focus trap and covered the confirmation.
 *
 * Like `guards.test.ts` and `ui-gating.test.ts`, these read the source: the
 * components are client components and this runner has no DOM. That makes them
 * sensitive to how the code is written, which is the point -- they fail if a
 * list goes back to opening a sheet from a menu click, if a delete stops
 * asking first, or if a confirmation can be dismissed mid-flight.
 *
 * `isInteractive` itself is exercised against real elements at the bottom,
 * with a hand-rolled stand-in for `closest`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isInteractive } from "./utils";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(root + path, "utf8");

/** Every list that can delete a record, and the noun it deletes. */
const LISTS = [
  "src/components/applicants/ApplicantsClient.tsx",
  "src/components/scholars/ScholarsClient.tsx",
  "src/components/past-beneficiaries/BeneficiariesClient.tsx",
  "src/components/resources/ResourcesClient.tsx",
];

/** The lists whose whole row is clickable, so a menu click could reach it. */
const CLICKABLE_ROW_LISTS = [
  "src/components/applicants/ApplicantsClient.tsx",
  "src/components/scholars/ScholarsClient.tsx",
];

// ── The cause ────────────────────────────────────────────────────────────────

test("the menu panel stops a click reaching what it was rendered inside", () => {
  // The fix for the whole class of bug, in the primitive rather than in each
  // list: no menu item can leak a click into its surroundings.
  const source = read("src/components/ui/dropdown-menu.tsx");
  const start = source.indexOf("const DropdownMenuContent");
  assert.notEqual(start, -1, "DropdownMenuContent is gone");
  const content = source.slice(start, source.indexOf("DropdownMenuContent.displayName"));
  assert.match(
    content,
    /event\.stopPropagation\(\)/,
    "DropdownMenuContent no longer stops click propagation"
  );
  // And it stops propagation only -- never the default, or an item rendered
  // asChild as a <Link> would stop navigating.
  assert.ok(
    !content.includes("preventDefault"),
    "DropdownMenuContent prevents the default, which would break its links"
  );
});

test("no clickable row decides what is interactive from a tag name", () => {
  for (const path of CLICKABLE_ROW_LISTS) {
    const source = read(path);
    assert.ok(
      !source.includes(`closest("a,button")`),
      `${path} still guards its row click on <a> and <button> alone, which a menu item is neither of`
    );
    assert.ok(
      source.includes("isInteractive(event.target as HTMLElement)"),
      `${path} no longer asks isInteractive before opening the detail sheet`
    );
  }
});

test("the cell holding the ⋯ menu stops its own clicks too", () => {
  for (const path of CLICKABLE_ROW_LISTS) {
    const source = read(path);
    const cells = [
      ...source.matchAll(/<TableCell onClick=\{\(event\) => event\.stopPropagation\(\)\}>/g),
    ];
    // Two: the tick box's cell, and the actions cell.
    assert.ok(
      cells.length >= 2,
      `${path} has ${cells.length} guarded cells; the tick box and the ⋯ menu both need one`
    );
  }
});

// ── The confirmation is the only dialog on screen ────────────────────────────

test("every delete is started through one function that asks first", () => {
  for (const path of LISTS) {
    const source = read(path);
    assert.ok(
      source.includes("function askToDelete("),
      `${path} has no askToDelete, so a delete can be started from more than one place`
    );
    // Nothing sets the confirmation's target directly any more.
    const direct = [...source.matchAll(/onClick=\{\(\) => setDeleteTarget\(/g)];
    assert.equal(
      direct.length,
      0,
      `${path} still opens the confirmation directly, skipping askToDelete`
    );
  }
});

test("starting a delete closes the detail sheet first", () => {
  // Otherwise the sheet is the second dialog, holds the focus trap, and
  // covers the confirmation -- which is the bug this file is named for.
  for (const path of CLICKABLE_ROW_LISTS) {
    const source = read(path);
    const start = source.indexOf("function askToDelete(");
    const body = source.slice(start, source.indexOf("\n  }", start));
    assert.match(
      body,
      /setDetailTarget\(null\)/,
      `${path}'s askToDelete leaves the detail sheet open on top of the confirmation`
    );
  }
});

test("a bulk delete closes the detail sheet too", () => {
  for (const path of CLICKABLE_ROW_LISTS) {
    const source = read(path);
    const opener = source.slice(source.indexOf("setBulkDeleteOpen(true)") - 200);
    assert.match(
      opener.slice(0, 260),
      /setDetailTarget\(null\)/,
      `${path} opens the bulk confirmation without closing the detail sheet`
    );
  }
});

test("the confirmation cannot be dismissed while the delete is in flight", () => {
  // Escape and the overlay both route through onOpenChange, so one guard
  // covers them -- and Cancel is disabled on the same flag.
  for (const path of LISTS) {
    const source = read(path);
    assert.ok(
      /onOpenChange=\{\(open\) => \{ if \(!open && !deleting\) closeDelete\(\); \}\}/.test(source) ||
        /if \(!open && !deleting\) closeDelete\(\);/.test(source),
      `${path}'s delete confirmation can be closed mid-delete`
    );
    assert.ok(
      source.includes("onClick={closeDelete} disabled={deleting}"),
      `${path}'s Cancel does not clear the target and the error, or is not disabled mid-delete`
    );
  }
});

test("a successful delete says so", () => {
  for (const path of LISTS) {
    const source = read(path);
    const start = source.indexOf("async function handleDelete(");
    assert.notEqual(start, -1, `${path} has no handleDelete`);
    const body = source.slice(start, source.indexOf("\n  }", start));
    assert.match(body, /closeDelete\(\)/, `${path} does not close the confirmation after deleting`);
    assert.match(body, /pushToast\(/, `${path} deletes a record without a word of confirmation`);
  }
});

test("the form template delete asks before it deletes", () => {
  // It was the one delete in the app that did not: it fired on the click.
  const source = read("src/components/resources/ResourcesClient.tsx");
  assert.ok(
    source.includes("Delete form template?"),
    "the form template delete has no confirmation dialog"
  );
  assert.ok(
    !/onClick=\{\(\) => handleDelete\(form\.id\)\}/.test(source),
    "the form template delete still fires straight from the menu click"
  );
});

// ── isInteractive, against real elements ─────────────────────────────────────

/** The smallest stand-in for an element with `closest`, parent chain included. */
function element(tag: string, role?: string, parent?: unknown): HTMLElement {
  const node = {
    tagName: tag.toUpperCase(),
    role,
    parent,
    closest(selector: string) {
      const wanted = selector.split(",");
      let current: typeof node | undefined = node;
      while (current) {
        const tagMatch = wanted.includes(current.tagName.toLowerCase());
        const roleMatch = current.role ? wanted.includes(`[role="${current.role}"]`) : false;
        if (tagMatch || roleMatch) return current;
        current = current.parent as typeof node | undefined;
      }
      return null;
    },
  };
  return node as unknown as HTMLElement;
}

test("isInteractive recognises a menu item, not only a link or a button", () => {
  assert.equal(isInteractive(element("div", "menuitem")), true);
  assert.equal(isInteractive(element("a")), true);
  assert.equal(isInteractive(element("button")), true);
  assert.equal(isInteractive(element("input")), true);
  assert.equal(isInteractive(element("div")), false);
  assert.equal(isInteractive(null), false);
});

test("isInteractive looks up the ancestors, not just at the target", () => {
  // The click lands on the icon or the text inside the menu item.
  const menuItem = element("div", "menuitem");
  const icon = element("svg", undefined, menuItem);
  assert.equal(isInteractive(icon), true);
  // And a plain cell of plain text is still not interactive.
  assert.equal(isInteractive(element("span", undefined, element("td"))), false);
});
