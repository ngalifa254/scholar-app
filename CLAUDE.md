# Student Center — Project Rules

Student Center is the Wahome Foundation's internal scholarship tool: a staff-only
web app for tracking scholarship applicants, current scholars and past
beneficiaries. There is no public-facing area. Every page except `/login`
requires a staff session.

## Tech stack

- Next.js 16 (App Router), React 19, TypeScript
- Tailwind CSS 4, Radix UI primitives, lucide-react icons, framer-motion
- Firebase Auth (email/password), Cloud Firestore and Cloud Storage
- `jose` for the session cookie and for signing Google API requests
- Firebase App Hosting for hosting; Electron + electron-builder for the desktop shell
- pnpm as the only package manager

## Architecture

- **Mounted under `/admin/scholarships`.** The app is served inside the Wahome
  Foundation website, at `https://wahomefoundation.com/admin/scholarships`,
  through a Firebase Hosting rewrite pointing that prefix at this app's App
  Hosting backend. `src/lib/base-path.ts` is the single source of truth:
  `next.config.ts` imports `BASE_PATH` for its `basePath` setting, so the two
  cannot disagree. It is a plain constant, not an environment variable, because
  a missing variable at deploy time would silently unmount the app and serve
  every link and asset from the website's root.

  Next prefixes `<Link href>`, `useRouter().push/replace`, `redirect()` (in
  pages and in server actions), everything under `/_next/*`, files in `public/`,
  and the `<link rel="manifest">` tag. It does **not** prefix these, so they use
  `withBasePath` by hand:

  - `new URL(...)` in `src/proxy.ts`, which runs before routing
  - `fetch("/api/auth/session")` in `LoginForm` and `UserMenu`
  - `start_url`, `scope` and the icon `src` values *inside* the manifest body
  - the `src` of a `next/image` pointing at a file in `public/` — Next prefixes
    the `/_next/image` endpoint but leaves its `url=` parameter alone, so the
    optimiser would look for the file at the website's root
  - the `/api/files?path=…` URLs already stored in Firestore records

- **Server-only data access.** Firestore and Storage are reached only from
  server code, through the hand-rolled REST client in `src/lib/firebase-rest.ts`
  (service-account JWT → Google access token → Firestore/Storage/Identity
  Toolkit REST). `src/lib/staff-firestore.ts` and `src/lib/staff-storage.ts`
  wrap it and require a session first. The browser never holds Firebase
  credentials beyond the public web config used to sign in.
- **Sign-in.** `src/components/auth/LoginForm.tsx` signs in with the Firebase
  Auth client (`src/lib/firebase-client.ts`) and posts the ID token to
  `POST /api/auth/session`. That route verifies the token
  (`src/lib/firebase-token.ts`), checks staff access, and sets a `jose`-signed
  HS256 session cookie named `__session`, keyed by `SESSION_SECRET` and scoped
  to the base path. `DELETE /api/auth/session` clears it.
  Both methods first call `isAllowedOrigin` (`src/lib/request-origin.ts`), which
  exact-matches the browser's `Origin` header against `ALLOWED_ORIGINS`. App
  Hosting serves the app from Cloud Run, so `request.url` carries the internal
  host and cannot be used for this; `ALLOWED_ORIGINS` names the public origins
  instead, and `x-forwarded-host` is never trusted to decide it. With the
  variable unset (local development) the route falls back to comparing the
  request's own origin.
- **Route protection.** `src/proxy.ts` (Next.js 16 proxy, formerly middleware)
  **verifies** the `__session` cookie on every request — signature, issuer,
  audience and expiry, through `verifyStaffSessionToken` in
  `src/lib/session-cookie.ts` — and redirects anything that does not verify to
  `/login?next=…`, clearing the cookie on the way out. It used to check only
  that the cookie existed, which let any junk value reach the three
  client-rendered "new record" pages, the ones that fetch nothing and so have no
  server session check of their own. Whether the uid still has access is a
  separate question, re-checked against `admins/{uid}` by `getStaffSession` in
  `src/lib/staff-auth.ts`. `session-cookie.ts` is deliberately free of Firestore
  imports so the proxy does not pull the REST client in.
- **Session signing key.** `SESSION_SECRET`, a dedicated Secret Manager secret,
  not the service-account JSON. A signing key and a Google credential have
  different lifetimes: rotating the credential should not sign every member of
  staff out. There is no default — sign-in fails outright if it is unset,
  because a guessable key here would let anyone mint a staff session.
- **Mutations** are server actions in `src/lib/actions.ts` and
  `src/lib/bulk-actions.ts` (multi-row status changes and deletes). Nothing
  here writes to `admins`: team membership is the website dashboard's.
- **Files** live in Cloud Storage under `applicant-photos/{photos,docs,reports}/`
  and are served only through the `GET /api/files` route, which requires a
  staff session **and `documents.view`**, and restricts the path prefix and
  the returned content types. The permission is the point: a session only
  answers "is this anybody at all", and two of the six built-in roles
  (`race-coordinator`, `finance`) hold no record permission whatsoever, so
  without it a signed-in website administrator could read every child's
  photo, guardian ID and report card by typing the URL. A signed-in caller
  without it gets a 403, not a 404: the refusal is about them, not the path. It streams the
  Storage body rather than buffering it, and sends
  `Cache-Control: private, max-age=86400` with the object's ETag, forwarding
  `If-None-Match` to Cloud Storage so a revalidation costs no bytes. The cache
  is never `public`: these are children's records.
- **Photo thumbnails.** Every profile photo upload writes two WebP copies
  beside the original, named by the convention in `src/lib/photo-variants.ts`:

  ```text
  applicant-photos/photos/<id>.jpg        the original, kept for download
  applicant-photos/photos/<id>_128.webp   lists, cards and avatars
  applicant-photos/photos/<id>_600.webp   detail pages and the dashboard band
  ```

  Records keep storing the original's root-relative `/api/files?path=…` URL,
  from when the app was served at the root; the base path is added at read time
  by `photoVariantUrl` and by `withBasePath` at the document links, so no stored
  data has to change. A caller asks
  for a size by adding `&w=128` or `&w=600`, and the route resolves the
  thumbnail, falling back to the original when it is missing. Nothing about the
  data model changes, so photos uploaded before thumbnails existed keep working;
  `pnpm run backfill:thumbnails` fills them in. Deleting a photo deletes its
  thumbnails with it (`deleteStaffPhoto`). Images stay `unoptimized` in
  `next/image` because `/api/files` needs the session cookie, which Next's image
  optimiser does not send — the stored thumbnail is the optimisation.
- **Firestore collections:** `applicants`, `scholars`, `past_beneficiaries`,
  `form_templates`, `form_documents`, `settings` (single doc `1`), and the
  shared `admins` and `roles` collections. `roles` is read only for a role id
  that is not one of the six built into `src/lib/permissions.ts`, so today it
  is never read at all.

## Hosting and deployment

- Hosted on **Firebase App Hosting**, Firebase project `wahome-foundation`.
- `apphosting.yaml` holds the runtime config and the environment. Only the six
  public `NEXT_PUBLIC_FIREBASE_*` web config values and `ALLOWED_ORIGINS` are
  plain values there. Both `FIREBASE_SERVICE_ACCOUNT_JSON` and `SESSION_SECRET`
  are references to Cloud Secret Manager secrets
  (`firebase apphosting:secrets:set`).
- **Served under `/admin/scholarships`** by a Firebase Hosting rewrite in the
  **website** repository, which points that prefix at this app's App Hosting
  backend. The rewrite is not configured from here. `ALLOWED_ORIGINS` therefore
  lists the website's origins, since that is the `Origin` the browser sends, and
  the `__session` cookie's path is the base path, so it is not sent with
  requests to the rest of the site. The cookie name must stay `__session`:
  Firebase Hosting forwards no other cookie to a backend.
- Pushing to `main` deploys automatically. App Hosting installs with pnpm
  (because `pnpm-lock.yaml` is committed) and runs the default `next build`.
- **Staff install Student Center from the browser.** Chrome/Edge "Install as
  app" is the recommended way to use it: `src/app/manifest.ts` (served at
  `/admin/scholarships/manifest.webmanifest`) supplies the name, `standalone`
  display, the `scope` that keeps the installed window inside the app, and the
  icons in `public/icon-*.png`, with `src/app/favicon.ico` and
  `src/app/apple-icon.png` for the tab and for Macs and iPhones. These assets
  are excluded from the `src/proxy.ts` matcher so the browser can fetch them
  before anyone signs in; everything else still needs a session. There is no
  service worker, so the installed app has no offline mode.
- The **Electron desktop shell** (`electron/`) is **on hold**. Windows Smart App
  Control blocks the unsigned installers, and signing certificates are not set
  up, so use the browser install instead. The build still works and the tags
  still produce installers; it is only unsigned. It is a hardened browser window
  that loads the hosted site — same server, same login. It ships no Firebase
  credentials. `defaultUrl` in `electron/main.cjs` points at
  `https://student-center--wahome-foundation.europe-west4.hosted.app/admin/scholarships`,
  overridable with `SCHOLAR_APP_URL`; the window refuses to navigate off that
  origin. Installers are built with electron-builder and by the
  `Desktop builds` GitHub Actions workflow (Windows `.exe`, macOS `.dmg`),
  which runs on a pushed `desktop-v*` tag. Keep the desktop version in
  `electron/package.json` in step with that tag.

## Access control

- The shared Firestore **`admins`** collection is the main team list. It is
  shared with the Wahome Foundation website's dashboard, so
  `src/lib/team-rules.ts` must stay in step with the website's
  `adminUserAccess.ts` and `adminTeam.ts`. This app only **reads** it; only
  `isStaffRole` is still called, and `toTeamMember` and `removalBlocker` stay
  because the file is a mirror of the website's rules.
- **The permission catalogue is `src/lib/permissions.ts`**, and the website
  repository owns it: its `functions/src/permissions.ts` is the canonical copy,
  and this one is a verbatim copy of it bar the header comment. The direction
  is forced -- the website's Cloud Functions tsconfig sets `rootDir` to its own
  `src` and so cannot import out of it -- and the two apps deploy separately,
  so nothing enforces the copy at build time.
  `src/lib/permissions-drift.test.ts` does instead: it compares every name,
  summary, app, role and the superadmin-only list whenever both repositories
  are checked out side by side, and skips when they are not. **There are no
  declared differences, and adding one is a last resort** -- it is a promise to
  reconcile later, and only worth making when a change has to ship in one
  repository before the other. A permission's `app` may be `website`,
  `student-center` or `both`; the three `team.*` names are `both`, because the
  website's Team & roles screen and this app's `/team` check the same names.
  The website's own `admins.*` team names were retired in favour of them.
- Roles are still **`staff`** and **`superadmin`** in the `role` field, and the
  six role ids in `BUILT_IN_ROLES` are what a `roles` array may name:
  `superadmin`, `staff-legacy`, and the four that are **assigned to nobody**
  (`race-coordinator`, `finance`, `scholarship-officer`, `viewer`), each a
  subset of `staff-legacy` so that seeding one cannot widen anything. Two of
  them are walked end to end by `src/lib/ui-gating.test.ts`, from the catalogue
  through every action's guard to every gate in the UI: a **viewer** can
  complete no action at all and is offered no control anywhere, and a
  **scholarship officer** can run the programme -- create, edit, set a status,
  promote, upload, export, change statuses in bulk, and detach a document --
  but deletes no record, archives nothing, and holds no scoring, no settings,
  no team and no `records.bulk_delete`. `documents.delete` is the one delete
  it holds: this role attaches the file in the first place, and a wrong
  report card on a child's record is a thing to take down now rather than a
  ticket for a superadmin -- the record behind the document stays
  undeletable. They are the
  roles nobody has used in anger, which is why they are the ones under test. Staff
  keep reading every record, creating, editing, uploading documents, single and
  bulk status changes, and exporting. A superadmin also holds every **delete**
  (single records included, and archiving a scholar, which deletes the scholar
  record after copying it across), the **scoring weights** and **programme
  settings**, and **team management**.
- **Permissions are resolved per request**, by `resolveStaffAccess` in
  `src/lib/staff-auth.ts`, from `admins/{uid}`: a superadmin by either the
  `role` field or the role id holds everything; otherwise the `roles` array is
  unioned, a built-in id answering from code and any other from
  `roles/{roleId}`; a record with no usable `roles` array falls back to the
  legacy `role`; anything else resolves to nothing and is refused a session.
  A built-in role's permissions are never read from Firestore, so editing a
  seeded `roles` document cannot widen one. The session cookie says who someone
  is and never what they may do.
- **The UI is drawn from the resolved permission set, not from the role.** The
  root layout serialises `session.permissions` once into `PermissionProvider`
  (`src/components/auth/permissions.tsx`), and a component asks
  `useCan("applicants.delete")` for each button. No `isSuperadmin` props are
  left. It is a convenience and never a control: the set is in the browser,
  where anyone can edit it. `src/lib/ui-gating.test.ts` holds the line that
  matters — **every permission the UI gates on is also checked on the server**,
  in the action behind the button or the page behind the link — so a gate
  cannot become decoration.
- **Pages check a permission** with `requirePageAccess` in
  `src/lib/staff-auth.ts`, which is `requireStaffSession` plus one permission
  and redirects to the dashboard. A list or detail page checks the section's
  view permission, and the sidebar hides an entry whose page would bounce the
  person straight back: Applicants needs `applicants.view`, Scholars
  `scholars.view`, Past beneficiaries `beneficiaries.view`, Resources
  `resources.view`. A `/new` page checks `*.create` and an `/edit` page
  `*.edit` -- the permission the form's own action checks -- so nobody reaches
  a form whose submit would be refused. The Dashboard entry has no permission;
  it is where that redirect lands.
- **The dashboard shows only what the person could open.** It is an aggregate
  of the three collections, and an aggregate is still the records: a count is
  how many there are, and the lists name the five waiting longest. So
  `src/app/page.tsx` fetches the applicant half only with `applicants.view` and
  the scholar half only with `scholars.view`, and passes `null` rather than an
  empty array for a half it did not fetch -- a zero on a card reads as "none",
  which would be a lie. A role with neither gets a sentence saying so. The
  Programme & scoring sheet on Applicants is scoped the same way: without
  `settings.view` the page does not send the settings at all, because
  rendering them hidden still puts the weights in the payload.
- **Every** permission is enforced inside the server action, never only in the
  component that renders the button: a server action is a public endpoint.
  `requirePermission` in `src/lib/staff-auth.ts` is the one-line guard an action
  opens with, and `src/lib/access.ts` holds only the sentence a refusal returns.
  The UI hides what a role cannot do, but that is not the control. Every
  exported action in `actions.ts` and `bulk-actions.ts` checks one, and
  `ui-gating.test.ts` walks the exports to prove it -- adding an action without
  a guard fails the build. The guard is the action's **first** statement, ahead
  of input validation, so a refused caller learns nothing about what the action
  would have accepted.
- Two guards are **conditional**, applied on one branch only: archiving a
  scholar needs `scholars.archive` on top of the `scholars.edit` every status
  change needs, and saving a scoring weight needs `scoring.edit` on top of the
  `settings.edit` every settings save needs. `saveSettings` reads the saved
  weights back to decide whether one really moved, rather than trusting the
  form. The tests name both and check each really is nested, so the exception
  cannot be used to excuse an unconditional guard.
- **Team membership is managed on the website, not here.** `/team` is a
  signpost to the dashboard's Settings → Team & roles, which holds the same
  `admins` list plus the role catalogue and the audit log. Student Center's own
  copy of that screen is gone, along with `src/lib/team-actions.ts`,
  `src/lib/team.ts` and `src/components/team/`: two screens were writing to one
  collection and only one of them logged it, and `removeTeamMember` deleted a
  Firebase Auth account, which ended that person's access to the dashboard too.
  No server action in this app can add or remove an admin. The rules it used to
  enforce — only a superadmin removes a superadmin, the last superadmin cannot
  be removed, nobody removes their own account — are the dashboard's now.
- **Every delete is superadmin-only**, in bulk and one at a time. The lists
  hide the button for everyone else, and the server actions check again before
  deleting. Bulk status changes need only a staff session.
  A bulk delete asks for **two** permissions, because it is the same deletion
  repeated: `records.bulk_delete`, and the collection's own delete
  (`applicants.delete`, `scholars.delete`, `beneficiaries.delete`). No
  built-in role can tell the difference -- all four are superadmin-only -- but
  a **custom role** can: `resolveStaffAccess` reads any role id that is not
  built in from `roles/{roleId}`, and a document written there could name
  `records.bulk_delete` on its own and empty a collection it holds no delete
  on. The pair and the reason for it are `bulkDeleteRefusal` in
  `src/lib/access.ts`, pure and exported so `guards.test.ts` can run the
  decision against a real resolved permission set instead of reading the
  action's source; `bulkDelete` is its only caller and still the one that
  refuses.
  **Every delete asks first, and its confirmation is the only dialog on
  screen**: each list starts one through `askToDelete`, which closes the row
  detail sheet before opening the confirmation, and neither Cancel nor Escape
  closes it while the delete is in flight. A delete that succeeds drops the
  row, clears the selection and reports in a toast.
  `DropdownMenuContent` stops click propagation, because a Radix menu is
  portalled to `document.body` but React still dispatches its clicks along the
  React tree — so a ⋯ menu written inside a clickable row would otherwise fire
  that row's `onClick` too. A row asks `isInteractive` rather than matching
  tag names, since a menu item is a `<div role="menuitem">`.
  `src/lib/delete-flows.test.ts` holds all of this.
  A bulk delete also removes each record's photos, their thumbnails and its
  documents, but keeps any file a surviving record still points at — an
  applicant and the scholar made from them share photo and document URLs.
- **The academic record follows the learner.** Both promotions copy
  `kjsea_grades`, `academic_merit` and `total_score` onto the new document:
  applicant → scholar in `addSelectedApplicantToScholars`, and scholar → past
  beneficiary in `updateScholarProgramStatus`. Both of them delete what they
  copied from, sooner or later — archiving deletes the scholar outright, and
  "Clear all applicants" takes the applicant — so a field a copy block forgets
  is gone for good, and nothing on screen would say it had ever been there.
  The three fields are additive and optional on `Scholar` and
  `PastBeneficiary`, read back by `rowToScholar` and `rowToBeneficiary`, and
  shown by the read-only `KjseaRecordCard` on both profiles. Neither
  `parseScholarFormData` nor `parseBeneficiaryFormData` names them, and both
  actions `update()` rather than `set()`, so an edit on either page cannot
  touch them. `src/lib/academic-record.test.ts` holds all of that.
- `/team` still checks `team.manage` on the server and redirects anyone else
  to the dashboard, even though it only holds a link: sending someone to a
  screen that would refuse them is worse than not offering it. The avatar menu
  hides the entry on the same permission, but that is not the control.
  `canManageTeam` is derived from the role (`team.manage`), not stored: it was
  once hardcoded `true`, which made that redirect unreachable and let any admin
  add and remove team members.
- **A record in `admins/{uid}` is the only way in.** There is no email
  allowlist. `FIREBASE_STAFF_EMAILS` has been removed: it let access be granted
  by editing an environment variable, outside the `/team` screen and whatever
  audit trail it leaves, and an address taken off the team was still let in
  until someone remembered to edit the variable too. Every admin may use the
  Student Center; there is no per-person scholarships permission.
- **Clear all applicants is superadmin-only**, like every other delete: the
  button is hidden for everyone else and `clearApplicants` re-checks. The dialog
  also makes someone type `DELETE ALL`, which the action re-checks — not a
  permission check, since a direct caller can type it too, but it stops the most
  destructive action in the app from firing by accident. The phrase lives in
  `src/lib/confirmations.ts`, because `src/lib/actions.ts` is a `"use server"`
  module and those may export only async functions.
- The live Firestore and Storage rules **deny all direct browser access**
  (`allow read, write: if false`). All access goes through the server.
  `firestore.rules.reference` and `storage.rules.reference` are reference
  copies only: see the deployment note below.

## App sections

The sidebar has five entries — Dashboard, Applicants, Scholars, Past
beneficiaries, Resources. Everything else hangs off the avatar menu at the top
right of every page, which shows the signed-in person's name, email and role,
then **Team & roles** when `team.manage` is held, then **Sign out**. The
sidebar carries no Settings entry and no Sign out, and it hides any entry
whose page the signed-in person could not open.

- **Dashboard** (`/`) — counts, recent activity, programme summary.
- **Applicants** (`/applicants`) — list, detail, create, edit; scoring,
  documents, photos, CSV export; and the **Programme & scoring** side sheet,
  which holds what used to be the Settings page's first two tabs. The edit form
  is four sections — **Learner**, **School & KJSEA results**, **Family**,
  **Assessment** — on the `FORM_GRID` of
  `src/components/ui/form-section.tsx`: two columns up to `lg` and three from
  it, inside `max-w-5xl`, so short fields stay two-up on a phone the way the
  rest of the app does. Only a field whose value will not fit in half a phone
  row takes the whole one -- email, family situation, and date of birth, whose
  picker button is clipped below about 157px. Family and Assessment fold, opening
  only when the record already holds something for them; folding one cannot
  lose an edit, because the values are the form's state and only the markup
  goes. Its header is **sticky** under the top bar and carries **Status**, the
  first control on the page, and **Save changes**, so neither is ever scrolled
  away from; leaving with unsaved changes asks first, on tab close and on the
  Back link alike. The **KJSEA results** are nine dropdowns three to a row,
  labelled `EE1 · 8` down to `BE2 · 1`, with the running total on one line
  under them. There is no Documents section here: applicant documents are a tab
  on the detail page. The new-applicant wizard uses the same grid and sections,
  one step at a time, and still has no KJSEA section — grades are entered on
  the edit page once the record exists. It no longer shows or edits **Nationality** or **Programme /
  Subject**: both fields are still stored, still read in and submitted back
  untouched by the form, and still read by the list, its search, the dashboard
  and the CSV export — only the profile stopped asking for them.
- **Scholars** (`/scholars`) — list, detail, create, edit; documents,
  programme actions, and a read-only **KJSEA results** card.
- **Past beneficiaries** (`/past-beneficiaries`) — list, detail, create, edit,
  and the same read-only **KJSEA results** card.
- **Resources** (`/resources`) — document folders, form templates and managed
  files. Renamed from Forms; `/forms` redirects to it. Only the user-facing
  name and the code changed: the Firestore collections are still
  `form_templates` and `form_documents`, and the Storage paths are unchanged.
- **Team & roles** (`/team`) — a note pointing at the website dashboard's
  Settings → Team & roles, where `admins` members, roles and the audit log all
  live. Reached from the avatar menu, not the sidebar.
- **There is no Settings page.** `/settings` redirects to `/applicants`. Its
  four tabs moved: Programme and Scoring into the Programme & scoring sheet on
  Applicants, Team to `/team`, and Export to an **Export** button in the header
  of each of the three lists, which exports the rows the current filters leave
  on screen rather than the whole collection.

### Multi-select

All three record lists carry a tick box per row and one in the header that
selects every row in the current filtered view. Selection is narrowed to the
visible rows while rendering (`src/lib/use-row-selection.ts`), so the count
always matches what is on screen and a bulk action can never reach a filtered-out
record. Shift-click selects a range. Once anything is ticked a sticky
`BulkActionBar` offers: set status and export selected everywhere, and delete
selected for a superadmin. Results, partial success included, go to a toast.

## Scoring

Implemented in `src/lib/scoring.ts`, with the KJSEA levels, learning areas and
points in `src/lib/kjsea.ts`.

Each of four criteria is scored 0–100, then combined into a single
`total_score` using percentage weights:

- **Family situation** — Double Orphan 100, Single Orphan 75, Child of Disabled
  Parent 60, Raised by Guardian 50, Both Parents Present 30.
- **Academic merit** — from **KJSEA points** for a finished result sheet, from
  the older CBC level for a record that still carries one, and **0** for an
  applicant with neither. The CBC dropdown is gone from both applicant forms:
  a level that could still be set would let a letter override a finished
  result sheet, and KJSEA replaced it. The field is **read-only legacy** —
  still stored, still submitted back untouched by the edit form, and still
  what scores anyone whose sheet is unfinished — but nothing writes a new one,
  so an applicant created from now on starts at 0 and stays there until the
  ninth learning area is graded. `isAcademicIncomplete` in `scoring.ts` is the
  one place "nothing to score this from" is decided, and
  `ACADEMIC_INCOMPLETE_LABEL` ("Academic results incomplete") the one wording:
  the Academic column reads `Incomplete · 3 of 9`, the quick-look sheet and the
  profile say the phrase, and the Academic filter offers it as its own option
  rather than as a band — 0 bands as `be`, and filing a blank result sheet
  under Below Expectation would put it beside a child who really scored there. KNEC grades each area on
  eight levels: EE1 8, EE2 7, ME1 6, ME2 5, AE1 4, AE2 3, BE1 2, BE2 1 points.
  There are nine learning areas, so the maximum is 72. The 0–100 score is
  total ÷ 72 × 100, and **only when all nine carry a grade**. With one to
  eight entered the applicant is scored from their CBC level, exactly as one
  with no grades at all is: a result sheet is only comparable with another
  when both are out of the same 72, and scoring a part-entered one out of
  what happens to be filled in reads three EE1s as a perfect result — ranking
  a child whose sheet is mostly blank above one graded ME1 throughout.
  `isKjseaComplete` is the one place that question is asked.
  Grades live in the additive `kjsea_grades` map on the applicant, keyed by
  learning area id; a grade stored under an id that is no longer in the list is
  kept in the record and left out of the total. The **fallback** keeps every
  existing score where it is: `academic_merit` (`ee` 100, `me` 70, `ae` 45,
  `be` 20) is untouched and still scores every applicant whose sheet is not
  finished, so nothing moves until the ninth grade lands. **The nine learning areas in
  `kjsea.ts` have not been checked against the official KNEC list** — the file
  says so, and it should be confirmed before anyone relies on the totals.
- **Character & leadership** — Excellent 100, Good 75, Average 50,
  Below Average 25.
- **Hardship indicators** — 25 points per hardship flag, capped at 100. The four
  flags are chronically ill family member, distance to school, heavy household
  chores, and no clean water.

Academic merit is **banded** for the Applicants list's filter, by the 0–100
score rather than by raw points, so one set of thresholds covers both kinds of
applicant: `ee` at 75+, `me` at 50+, `ae` at 25+, `be` below. 75 of 100 is 54
of 72 points, and the four CBC levels score 100, 70, 45 and 20, so each lands
in its own band and a record that was never graded keeps the band its level
always meant. `KJSEA_BANDS` and `academicBandForScore` are in `kjsea.ts`;
`academicBand` in `scoring.ts` resolves an applicant of either kind.

The Applicants list's **Academic** column shows `54/72` for a finished result
sheet, and the CBC level otherwise — with `· 3 of 9` beside it when a sheet is
part-entered, so the row never implies points the applicant was not scored on
and the gap is still visible from the list. It sorts on the same 0–100 score
the ranking uses, not on the stored level (a leftover once a sheet is
finished) and not on raw points. The profile, the edit form and the quick-look
sheet all say `3 of 9 entered — KJSEA points count once all 9 are entered`
(`KJSEA_PARTIAL_NOTE`), and the score breakdown names which source produced
the number. Which rows the list shows and in what order lives in
`src/lib/applicant-list.ts`, pure and tested against real applicants, because
Export writes exactly the rows the filters leave on screen.

Default weights are **40 / 30 / 20 / 10** (family situation / academic / character /
hardship). They are stored in the `settings` document and are adjustable on the
Scoring tab of the **Programme & scoring** sheet on the Applicants page, where
they must add up to 100%. Saving them (`scoring.edit`) and recomputing
(`scoring.recompute`) are superadmin-only; staff see the sheet read-only.
Recomputing every applicant's score is offered there and asks for confirmation
first. `recomputeAllScores` reads the weights from `settings/1` and takes no
argument, so the scores on screen are always explainable by what is saved: save
first, then recompute.

`computeScore` in `src/lib/scoring.ts` is the **only** weighted total, and it
takes the weights as an argument, defaulting to 40/30/20/10. The recompute used
to inline a second copy of the same arithmetic, which is how a change to one
dimension could land in one and not the other.

## Planned, not built

These are not implemented — do not describe them as existing features:

- CSV **import** of applicants (only CSV export exists)
- AI narrative reviews
- A public "Our Scholars" showcase page

## Commands

```bash
pnpm dev                 # development server
pnpm build               # production build (what App Hosting runs)
pnpm lint                # eslint
pnpm test                # node:test unit tests (permissions, guards, UI gating,
                         # KJSEA scoring, the list, delete flows,
                         # the carried academic record)
npx tsc --noEmit         # type check
pnpm desktop             # run the Electron shell
pnpm desktop:win         # build the Windows installer
pnpm desktop:mac         # build the macOS installer
pnpm run migrate:supabase  # Supabase → Firebase import, dry run (--apply to write)
pnpm run backfill:thumbnails  # add missing photo thumbnails, dry run (--apply to write)
```

## Rules

- Never expose a secret through a `NEXT_PUBLIC_*` variable.
- Never put a secret value in `apphosting.yaml`; reference a Secret Manager
  secret by name. **This repository is public.** Real staff email addresses
  count as private: never commit one to any tracked file.
- Never access Firestore or Cloud Storage from browser code. Add a server action
  or an API route instead.
- **Never deploy Firestore or Storage security rules from this repository.**
  Rules are project-wide and the `wahome-foundation` project is shared with the
  Wahome Foundation website, which owns and manages the live rules. Deploying
  from here would replace the website's rules for the whole project and could
  break public registration. Never run `firebase deploy --only firestore:rules`
  or `--only storage` here, never add a `firebase.json` that points at the
  reference files, and never rename them back to `firestore.rules` or
  `storage.rules`. If the rules must change, change them in the website
  repository.
- Never ship Firebase server credentials in a desktop build.
