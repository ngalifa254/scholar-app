# Student Center — access control audit

A read-only audit of what every page, server action and API route touches, and
how access to it is checked **today**. Sections 1–6 describe the code exactly as
it stands; nothing there is a proposal. Section 7 lists the gaps that follow
from it, and section 8 proposes a permission vocabulary. Nothing in the code was
changed to write this.

Companion documents: `docs/integration-audit.md` (the pre-merge integration
audit, which covers routes and data flow more broadly) and `docs/design-system.md`.

---

## 1. The access chain as built

Five links, in order. Only the last two are authorization; the rest are
authentication.

| # | Link | Where | What it establishes |
| --- | --- | --- | --- |
| 1 | Firebase Auth email/password sign-in | `src/components/auth/LoginForm.tsx`, `src/lib/firebase-client.ts` | The person holds the password for a Firebase account |
| 2 | ID-token exchange | `POST /api/auth/session` (`src/app/api/auth/session/route.ts`) | The token is genuine (`verifyFirebaseIdToken`), minted in the last 5 minutes, carries an email, **and** `resolveStaffAccess(uid)` finds an `admins/{uid}` record. Refused unless `Origin` is in `ALLOWED_ORIGINS` (`isAllowedOrigin`) |
| 3 | `__session` cookie | `src/lib/session-cookie.ts` | A `jose` HS256 JWT signed with `SESSION_SECRET`: issuer `wahome-foundation-student-center`, audience `wahome-foundation-staff`, subject = uid, 5-day expiry. HttpOnly, SameSite=Lax, Secure in production, path = `/admin/scholarships` |
| 4 | Proxy gate | `src/proxy.ts` | Every request outside `/login` and `/api/auth/*` must present a cookie that **verifies** (signature, issuer, audience, expiry). Failure redirects to `/login?next=…` and clears the cookie at both `/admin/scholarships` and `/` |
| 5 | Team-list re-check | `getStaffSession` → `resolveStaffAccess` (`src/lib/staff-auth.ts:43`) | `admins/{uid}` still exists and its `role` is `staff` or `superadmin`. Re-read on every request that touches data; cached per request with React `cache` |

Link 4 proves *who*, not *whether they still have access*; link 5 is the
revocation point. Removing an `admins` record ends access on the next request
that reads data — no cookie revocation list is needed.

### What the role record carries

`resolveStaffAccess` returns exactly three fields:

```ts
{ role: "staff" | "superadmin", canManageTeam: true, displayName: string }
```

`canManageTeam` is **a constant `true`** for every admin
(`src/lib/staff-auth.ts:50`). There is no per-person permission field in
`admins/{uid}` that the app reads; `role` is the only input to any decision.

### The two gates that exist

Across the entire app there are exactly two authorization predicates:

1. **"has a staff session"** — enforced structurally, by
   `getStaffFirestore()` (`src/lib/staff-firestore.ts`) and the
   `uploadStaffFile` / `uploadStaffPhoto` / `deleteStaffFile` /
   `deleteStaffPhoto` wrappers (`src/lib/staff-storage.ts`), each of which
   calls `requireStaffSession()` before returning a client. Any code path that
   reaches Firestore or Storage has therefore passed link 5, whether or not its
   author wrote a check.
2. **`session.role === "superadmin"`** — written out by hand in exactly three
   places: `clearApplicants` (`src/lib/actions.ts:141`), `bulkDelete`
   (`src/lib/bulk-actions.ts:162`) and, in a narrower form, the
   "only a superadmin can add another superadmin" test in `addTeamMember`
   (`src/lib/team-actions.ts:31`).

Everything else is "any signed-in admin may do it".

### Firestore and Storage rules

Live rules deny all direct browser access. `firestore.rules.reference` and
`storage.rules.reference` are reference copies, never deployed from here (the
project is shared with the website repo, which owns the live rules). All access
is through the server's service account, whose token is scoped to
`datastore`, `devstorage.read_write` and `identitytoolkit`
(`src/lib/firebase-rest.ts:71`). The service account is unconstrained inside
those scopes: the app's own checks are the only access control over the data.

---

## 2. Pages

Next.js 16 App Router under `basePath` `/admin/scholarships`. Every page is a
server component unless marked, and renders on demand because the root layout
reads the session.

| Route | Data it touches | Check at render |
| --- | --- | --- |
| `/` | `applicants`, `scholars` via `getApplicants`, `getKpiData`, `getScholars` | Session, implicitly via `getStaffFirestore` |
| `/login` | none | None, by design. The only route outside the proxy gate besides `/api/auth/*` |
| `/applicants` | `applicants`, `settings` | Session implicitly, **plus** an explicit `requireStaffSession()` to compute `isSuperadmin` |
| `/applicants/new` | **none at render** (client component) | **Proxy only** — link 4, not link 5 |
| `/applicants/[id]` | one `applicants` doc | Session, implicitly |
| `/applicants/[id]/edit` | one `applicants` doc | Session, implicitly |
| `/scholars` | `scholars` | Session implicitly, plus explicit `requireStaffSession()` for `canBulkDelete` |
| `/scholars/new` | **none at render** | **Proxy only** |
| `/scholars/[id]`, `/scholars/[id]/edit` | one `scholars` doc | Session, implicitly |
| `/past-beneficiaries` | `past_beneficiaries` | Session implicitly, plus explicit `requireStaffSession()` for `canBulkDelete` |
| `/past-beneficiaries/new` | **none at render** | **Proxy only** |
| `/past-beneficiaries/[id]`, `…/edit` | one `past_beneficiaries` doc | Session, implicitly |
| `/resources` | `form_templates`, `form_documents`, `scholars`, `applicants` | Session, implicitly |
| `/forms` | none — `redirect("/resources")` | Proxy only |
| `/settings` | none — `redirect("/applicants")` | Proxy only |
| `/team` | `admins` (+ Identity Toolkit emails for records lacking one) | `requireStaffSession()` **and** `session.canManageTeam`, else `redirect("/")`. Since `canManageTeam` is always `true`, this redirect is unreachable |
| `/manifest.webmanifest`, `favicon.ico`, `apple-icon.png`, `icon-*.png`, `wahome-logo.png` | none | **Excluded from the proxy matcher** on purpose, so the browser can fetch install assets before sign-in |

`src/app/layout.tsx` calls `getStaffSession()` for the avatar menu and tolerates
`null` (it renders `AppShell` with `user={null}`). It is not a gate.

### Role-dependent UI

| Control | Component | Hidden unless |
| --- | --- | --- |
| "Clear applicants" button + `DELETE ALL` dialog | `ApplicantsClient.tsx:312` | `isSuperadmin` |
| "Delete selected" in the bulk bar (all three lists) | `ApplicantsClient.tsx:591`, `ScholarsClient.tsx:575`, `BeneficiariesClient.tsx:444` | `canBulkDelete` / `isSuperadmin` |
| "Team" entry in the avatar menu | `UserMenu.tsx:70` | `canManageTeam` (always true) |
| "Superadmin" option in the add-member role select | `TeamSettings.tsx:158` | caller's role is `superadmin` |
| Remove button on a superadmin row | `TeamSettings.tsx:183` | caller is a superadmin and the row is not self |

Every one of these is presentation only; where a server-side counterpart exists
it is listed in section 3.

---

## 3. Server actions

All three modules are `"use server"`, so **every exported function is a public
HTTP endpoint**. Next.js applies its own action-origin check; the app's
`isAllowedOrigin` guard is wired only to `/api/auth/session`, not to actions.

### `src/lib/actions.ts`

| Action | Line | Data touched | Check beyond "a staff session" |
| --- | --- | --- | --- |
| `createApplicant` | 67 | writes `applicants`, uploads photo + 2 thumbnails | none |
| `updateApplicant` | 93 | updates one `applicants` doc, may upload photo | none |
| `deleteApplicant` | 117 | **deletes one `applicants` doc** | **none** |
| `clearApplicants` | 136 | **deletes every `applicants` doc** and their unshared Storage objects | `role === "superadmin"`, then `confirmation === "DELETE ALL"` |
| `updateApplicantStatus` | 235 | status field on one doc | none; the status string is **not** validated against the four allowed values |
| `uploadApplicantDocument` | 265 | uploads to `applicant-photos/docs/`, updates doc, deletes the replaced object | none |
| `addApplicantOtherDoc` | 289 | uploads, appends to `other_docs` | none |
| `removeApplicantOtherDoc` | 311 | removes from `other_docs`, **deletes the Storage object** | none |
| `addSelectedApplicantToScholars` | 330 | reads applicant, creates `scholars/applicant-{id}` | applicant's `status` must be `selected` (a workflow rule, not a permission) |
| `createScholar` | 390 | writes `scholars`, may upload photo | none |
| `updateScholar` | 405 | updates one `scholars` doc | none |
| `deleteScholar` | 424 | **deletes one `scholars` doc** | **none** |
| `updateScholarProgramStatus` | 431 | status field; with `archived` it **copies the scholar into `past_beneficiaries` and deletes the `scholars` doc** | status must be one of five values |
| `uploadScholarReportCard` | 494 | uploads to `applicant-photos/reports/`, updates `termN_report_url` | none; does not check the scholar exists |
| `uploadScholarApplicationDocument` | 521 | uploads, updates one of three URL fields | doc type validated; scholar must exist |
| `addScholarOtherDocument` | 543 | uploads, appends to `other_docs` | scholar must exist |
| `removeScholarOtherDocument` | 566 | removes from `other_docs` (leaves the object in Storage) | scholar must exist |
| `addScholarActivityNote` | 582 | appends to `activity_log` | length limits only |
| `createPastBeneficiary` | 623 | writes `past_beneficiaries` | none |
| `updatePastBeneficiary` | 638 | updates one doc | none |
| `deletePastBeneficiary` | 657 | **deletes one doc** | **none** |
| `deleteFormTemplate` | 666 | **deletes one `form_templates` doc** | **none** |
| `uploadManagedFormFile` | 686 | uploads, writes `form_documents` | folder validated against the seven allowed names |
| `renameManagedFormFile` | 715 | renames one doc | must exist |
| `deleteManagedFormFile` | 730 | **deletes one doc and its Storage object** | must exist |
| `saveSettings` | 744 | writes `settings/1` — programme dates, quota, org details, **the four scoring weights** | **none**; weights are not validated to sum to 100 (the dialog does that) |
| `recomputeAllScores` | 770 | **rewrites `total_score` on every applicant**, using weights passed in by the caller | **none** |
| `exportApplicantsCSV` | 844 | reads all `applicants`; `ids` narrows it | none |
| `exportScholarsCSV` | 869 | reads all `scholars` | none |
| `exportBeneficiariesCSV` | 891 | reads all `past_beneficiaries` | none |

### `src/lib/bulk-actions.ts`

| Action | Line | Data touched | Check |
| --- | --- | --- | --- |
| `bulkUpdateApplicantStatus` | 141 | status on up to 500 docs a commit | staff session; status must be one of four |
| `bulkUpdateScholarStatus` | 145 | status on many `scholars` | staff session; status must be `active`/`completed`/`deferred` |
| `bulkDeleteApplicants` | 221 | deletes many `applicants` + their unshared files | **`role === "superadmin"`** |
| `bulkDeleteScholars` | 225 | deletes many `scholars` + files | **`role === "superadmin"`** |
| `bulkDeletePastBeneficiaries` | 229 | deletes many `past_beneficiaries` + files | **`role === "superadmin"`** |

`bulkDelete` reads all three collections first so a photo or document a
surviving record still points at is kept — an applicant and the scholar made
from them share URLs.

### `src/lib/team-actions.ts`

| Action | Line | Data touched | Check |
| --- | --- | --- | --- |
| `addTeamMember` | 17 | creates a **Firebase Auth user** (or reuses a verified one) and `admins/{uid}` with `createdBy` and `createdAt` | `canManageTeam` (always true) + `role === "superadmin"` **only** to grant the `superadmin` role. Refuses an existing unverified Auth account |
| `removeTeamMember` | 77 | deletes `admins/{uid}` in a transaction, then **deletes the Firebase Auth account** | `canManageTeam` (always true) + `removalBlocker`: no self-removal, only a superadmin may remove a superadmin, the last superadmin cannot be removed |

There is **no role-change action.** A role is set when a member is added;
changing one means removing and re-adding the person, or editing Firestore
directly. (`CLAUDE.md` and `docs/integration-audit.md` both describe `/team` as
changing roles.)

### Read helpers — `src/lib/db.ts`, `src/lib/team.ts`

`getSettings`, `getApplicants`, `getApplicantById`, `getApplicantsRanked`,
`getKpiData`, `getScholars`, `getScholarById`, `getPastBeneficiaries`,
`getPastBeneficiaryById`, `getFormTemplates`, `getManagedFormFiles`. Each opens
with `getStaffFirestore()` and therefore requires a staff session and nothing
more. `getTeamOverview` additionally returns early with an empty member list
unless `canManageTeam`.

---

## 4. API routes

| Route | Data touched | Check |
| --- | --- | --- |
| `POST /api/auth/session` | reads `admins/{uid}`; mints the cookie | `isAllowedOrigin`; ID token verified against Google's JWKS; `auth_time` within 5 minutes; `resolveStaffAccess` must succeed. Body capped at 10 000 chars |
| `DELETE /api/auth/session` | none | `isAllowedOrigin` |
| `GET /api/files?path=…&w=…` | streams any Cloud Storage object under `applicant-photos/` | `requireStaffApiSession()` → 401 without a session. Path must start with `applicant-photos/` and be ≤1024 chars; content type restricted to jpeg/png/webp/gif/pdf, anything else forced to `application/octet-stream` + `attachment`; `Cache-Control: private`, `Vary: Cookie` |

`GET /api/files` is the only route that serves record content, and its
authorization is the session alone: **any signed-in admin can fetch any object
under `applicant-photos/` by path**, with no check that the object belongs to a
record they may see. Paths are UUID filenames, which is obscurity, not a check.
Given that every admin may see every record today, this grants nothing extra —
but it is the route that would need a real check first if record-level
visibility were ever introduced.

---

## 5. Out-of-band access

- **`scripts/backfill-thumbnails.ts`** and **`scripts/migrate-supabase-to-firebase.ts`**
  read `FIREBASE_SERVICE_ACCOUNT_JSON` directly and bypass the session layer
  entirely. They are operator tools, run from a shell with the credential; the
  app's checks do not apply to them.
- **The Electron shell** (`electron/`, on hold) ships no credentials; it is a
  window onto the hosted site and goes through the same login.
- **The shared `admins` collection** is the Wahome Foundation website's team
  list too. Adding a member here grants access to the website's admin dashboard
  as well, and `removeTeamMember` deletes the person's Firebase Auth account
  outright — which signs them out of the website too. `src/lib/team-rules.ts`
  must stay in step with the website's `adminUserAccess.ts` and `adminTeam.ts`.

---

## 6. Summary: who may do what, today

| | `staff` | `superadmin` |
| --- | --- | --- |
| See every applicant, scholar, past beneficiary and their documents | yes | yes |
| Create, edit, upload documents, change status | yes | yes |
| Export CSV (whole collection or selection) | yes | yes |
| Edit programme settings and scoring weights; recompute every score | yes | yes |
| Delete **one** record (applicant, scholar, beneficiary, template, managed file) | **yes** | yes |
| Archive a scholar (copies to past beneficiaries, deletes the scholar) | yes | yes |
| Delete records **in bulk** | no | yes |
| Clear all applicants | no | yes |
| Open `/team`, add a member, remove a `staff` member | **yes** | yes |
| Add or remove a **superadmin** | no | yes |

In short: the two roles differ only in bulk delete, clear-all, and superadmin
membership.

---

## 7. Findings

**F1 — Single-record delete has no role check, so the superadmin-only delete
rule is one loop away from being bypassed.** `deleteApplicant`,
`deleteScholar`, `deletePastBeneficiary`, `deleteFormTemplate` and
`deleteManagedFormFile` accept any staff session. A `staff` user who cannot
press "Delete selected" can call `deleteApplicant` on each id in turn, or
simply use the per-record delete the UI already gives them. Whatever the bulk
rule is meant to express, it is not expressed.

**F2 — `canManageTeam` is a hardcoded `true`, so every admin can manage the
team.** `/team`'s redirect is unreachable, the avatar-menu entry shows for
everyone, and a `staff` user can add new `staff` members and remove existing
ones — which deletes their Firebase Auth account and their access to the
website's dashboard as well. The one real restriction is that only a superadmin
can create or remove a *superadmin*. The field looks like a permission but
carries no decision.

**F3 — Scoring is editable by anyone.** `saveSettings` and
`recomputeAllScores` take any staff session, and `recomputeAllScores` accepts
the weights as an argument rather than reading `settings/1`, so a direct caller
can rewrite `total_score` on every applicant with weights never saved anywhere.
Scores drive selection; this is the quietest high-impact write in the app.

**F4 — Three pages are gated by the proxy only.** `/applicants/new`,
`/scholars/new` and `/past-beneficiaries/new` fetch nothing, so nothing calls
`getStaffSession` for them. Someone whose `admins` record was deleted but whose
5-day cookie has not expired can still load these wizards. They cannot save
anything — the first `getStaffFirestore()` in the submit action redirects — so
the exposure is a blank form, not data. Worth closing anyway when permissions
land, since "may open the create form" becomes a real question then.

**F5 — `updateApplicantStatus` does not validate its status value.** The bulk
equivalent checks against the four allowed statuses; the single-record one
writes whatever string it is given. Not a permission bug, but it lets a direct
caller put an applicant into a status no filter or badge understands.

**F6 — No read-only role.** Every admin can write everything. There is no way
to give a board member, an auditor, or a new volunteer a look at the data
without also giving them the ability to edit and delete it.

**F7 — Role changes have no code path.** Section 3. Changing someone from
`staff` to `superadmin` means a Firestore console edit, which leaves no
`createdBy`-style trail in the app.

**F8 — Stale descriptions.** `firestore.rules.reference` still cites "the
staff-email allowlist" as an authorization input; it was removed.
`TeamSettings.tsx:38` renders a "your account is not on the team list yet"
branch that `canManageTeam: true` makes unreachable. `CLAUDE.md` and
`docs/integration-audit.md` describe `/team` as changing roles. These cost
nothing at runtime but mislead the next reader of the access rules.

---

## 8. Proposed permission names

A vocabulary, not an implementation. Dotted `resource.verb`, lower case,
singular verbs — the names a `can(session, permission)` helper would take.

### 8.1 The permissions

| Permission | Covers | Enforcement points today |
| --- | --- | --- |
| `applicants.view` | List, detail, dashboard counts, ranked view | `getApplicants`, `getApplicantById`, `getApplicantsRanked`, `getKpiData`, `/applicants*` |
| `applicants.create` | New-applicant wizard and its submit | `createApplicant`, `/applicants/new` |
| `applicants.edit` | Field edits and single status changes | `updateApplicant`, `updateApplicantStatus` |
| `applicants.status` *(optional split)* | Status only — a reviewer who may triage but not edit fields | `updateApplicantStatus`, `bulkUpdateApplicantStatus` |
| `applicants.delete` | One applicant | `deleteApplicant`, and `bulkDeleteApplicants` together with `records.bulk_delete` |
| `applicants.purge` | Clear all applicants | `clearApplicants` — kept separate from `applicants.delete` deliberately: it is the most destructive action in the app |
| `applicants.promote` | Add a selected applicant to scholars | `addSelectedApplicantToScholars` |
| `scholars.view` | List, detail, dashboard band | `getScholars`, `getScholarById` |
| `scholars.create` | New scholar | `createScholar` |
| `scholars.edit` | Field edits, programme status, activity notes | `updateScholar`, `updateScholarProgramStatus` (non-archive), `addScholarActivityNote`, `bulkUpdateScholarStatus` |
| `scholars.archive` | Archive — copies into past beneficiaries and deletes the scholar | `updateScholarProgramStatus` with `archived`. A delete in effect, so not under `scholars.edit` |
| `scholars.delete` | One scholar | `deleteScholar`, `bulkDeleteScholars` |
| `beneficiaries.view` / `.create` / `.edit` / `.delete` | Past beneficiaries, same shape | `getPastBeneficiaries`, `getPastBeneficiaryById`, `createPastBeneficiary`, `updatePastBeneficiary`, `deletePastBeneficiary`, `bulkDeletePastBeneficiaries` |
| `documents.view` | Fetch a photo, report card or document | `GET /api/files` — the single chokepoint for file reads |
| `documents.upload` | Attach a document, report card or photo | `uploadApplicantDocument`, `addApplicantOtherDoc`, `uploadScholarReportCard`, `uploadScholarApplicationDocument`, `addScholarOtherDocument`, and the photo upload inside every create/update |
| `documents.delete` | Detach a document and remove the object | `removeApplicantOtherDoc`, `removeScholarOtherDocument` |
| `resources.view` | Folders, templates, managed files | `getFormTemplates`, `getManagedFormFiles`, `/resources` |
| `resources.manage` | Upload, rename, delete templates and managed files | `uploadManagedFormFile`, `renameManagedFormFile`, `deleteManagedFormFile`, `deleteFormTemplate` |
| `settings.view` | Read the Programme & scoring sheet | `getSettings` |
| `settings.edit` | Programme dates, quota, org details | `saveSettings` |
| `scoring.edit` | Change the four weights | `saveSettings`, weight fields only |
| `scoring.recompute` | Rewrite `total_score` across every applicant | `recomputeAllScores` |
| `records.export` | CSV of a list or a selection | `exportApplicantsCSV`, `exportScholarsCSV`, `exportBeneficiariesCSV` |
| `records.bulk_edit` | Multi-row status change | `bulkUpdateApplicantStatus`, `bulkUpdateScholarStatus` |
| `records.bulk_delete` | Multi-row delete — required **in addition to** the per-collection `*.delete` | `bulkDeleteApplicants`, `bulkDeleteScholars`, `bulkDeletePastBeneficiaries` |
| `team.view` | See the team list | `/team`, `getTeamOverview` |
| `team.manage` | Add and remove `staff` members, change a `staff` role | `addTeamMember`, `removeTeamMember` |
| `team.manage_superadmins` | Add or remove a `superadmin` | the role test in `addTeamMember`, the superadmin branch of `removalBlocker` |

If a single `students.*` namespace is preferred over three record-type
namespaces, it maps as a coarser grouping — `students.view` = `applicants.view`
+ `scholars.view` + `beneficiaries.view`, and likewise for `.create`, `.edit`,
`.delete`. The three collections have different lifecycles and different
destructiveness (archiving a scholar is not editing one), so the finer names
are the recommendation; `students.*` is listed only because it was asked after.

### 8.2 Roles as bundles

Today's two roles, written in the new vocabulary, plus one role the findings
argue for:

| Permission group | `viewer` *(new, optional)* | `staff` | `superadmin` |
| --- | --- | --- | --- |
| `*.view`, `documents.view`, `resources.view`, `settings.view` | ✓ | ✓ | ✓ |
| `records.export` | ✓ | ✓ | ✓ |
| `*.create`, `*.edit`, `applicants.status`, `applicants.promote` | — | ✓ | ✓ |
| `documents.upload`, `documents.delete`, `resources.manage` | — | ✓ | ✓ |
| `records.bulk_edit` | — | ✓ | ✓ |
| `settings.edit`, `scoring.edit`, `scoring.recompute` | — | — | ✓ |
| `*.delete`, `scholars.archive`, `records.bulk_delete` | — | — | ✓ |
| `applicants.purge` | — | — | ✓ |
| `team.view` | — | ✓ | ✓ |
| `team.manage` | — | — | ✓ |
| `team.manage_superadmins` | — | — | ✓ |

This is a *proposal*, and it deliberately differs from today in four places —
each one is a decision to make, not a refactor to apply blindly:

1. single-record deletes and `scholars.archive` move to superadmin, matching
   the existing bulk-delete rule (F1);
2. `team.manage` moves to superadmin, with `team.view` left to staff, so the
   `/team` screen stays visible (F2) — the alternative is to keep today's
   behaviour and make `canManageTeam` a real field in `admins/{uid}`;
3. scoring and settings move to superadmin (F3);
4. `viewer` is new (F6).

If any of those changes is unwanted, move the row, not the vocabulary.

### 8.3 Shape of the implementation

- A new `src/lib/permissions.ts`, holding the permission union type and
  `ROLE_PERMISSIONS: Record<StaffRole, ReadonlySet<Permission>>`, plus
  `can(session, permission)` and `requirePermission(permission)`. It must stay
  free of Firestore imports, like `session-cookie.ts`, if the proxy is ever to
  consult it.
- `StaffSession` gains a `permissions` set, derived in `resolveStaffAccess`, so
  one `admins/{uid}` read still answers everything. `canManageTeam` becomes
  `can(session, "team.manage")` and the constant goes away.
- Because `admins` is shared with the website, the role → permission mapping is
  this app's own business, but the **roles** are not: keep `team-rules.ts` the
  shared contract and put the mapping beside it, not inside it.
- Each `"use server"` export opens with its own `requirePermission(…)`. Relying
  on `getStaffFirestore()` is what produced F1 and F3: a structural check can
  only ever answer "is this anybody", and every action is a public endpoint.
- `GET /api/files` checks `documents.view` as well as the session, so file
  reads have a named permission from the start.
- The three "new record" pages call `requirePermission("<collection>.create")`
  at the top, closing F4 as a side effect.
- The UI keeps hiding what a role cannot do, driven by the same set — but every
  hidden control still has a server check behind it. The audit's recurring
  lesson is that the button is never the control.
