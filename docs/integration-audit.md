# Student Center — integration audit

Written before the Student Center is merged into the Wahome Foundation
website's `/admin` dashboard. It describes this repository exactly as it stands
today; nothing here proposes changes. Both apps already share one Firebase
project, `wahome-foundation`.

The companion audit of the receiving repository is
`docs/scholarships-integration-audit.md` in the website repo.

---

## 1. Every route and page

Next.js 16 App Router. Every page is a server component unless noted, and every
page renders on demand (never statically), because the root layout reads the
session on every request.

### Pages

| Route | Type | What it does | Session check |
| --- | --- | --- | --- |
| `/` | server | Dashboard: counts (total, selected, pending, reviewed, rejected, average score, last application date), pending applicants longest-wait-first, selected applicants by score, scholars band | Via `getApplicants` / `getKpiData` / `getScholars` |
| `/login` | server + client form | The only page outside the gate. Two-pane sign-in with a "forgot password" mode | None — by design |
| `/applicants` | server | Applicant list: search, status filter, sort, multi-select, bulk status/export/delete, Export button, and the **Programme & scoring** side sheet | `requireStaffSession()` explicitly, for `canBulkDelete` |
| `/applicants/new` | **client** | Four-step create wizard (Personal → Family → Assessment → Review) with a live score preview and an optional photo | **None at render** — see risk 6 |
| `/applicants/[id]` | server | Detail: profile, score breakdown, documents tab, status actions, "add to scholars" | Via `getApplicantById` |
| `/applicants/[id]/edit` | server | Edit form | Via `getApplicantById` |
| `/scholars` | server | Scholar list with multi-select and bulk actions | `requireStaffSession()` |
| `/scholars/new` | server | Renders the create form; fetches nothing | **None at render** |
| `/scholars/[id]` | server | Detail: profile, term report cards, application documents, activity log, Manage menu (programme status, archive, delete) | Via `getScholarById` |
| `/scholars/[id]/edit` | server | Edit form | Via `getScholarById` |
| `/past-beneficiaries` | server | List with multi-select and bulk actions | `requireStaffSession()` |
| `/past-beneficiaries/new` | server | Renders the create form; fetches nothing | **None at render** |
| `/past-beneficiaries/[id]` | server | Detail | Via `getPastBeneficiaryById` |
| `/past-beneficiaries/[id]/edit` | server | Edit form | Via `getPastBeneficiaryById` |
| `/resources` | server | Document folders, form templates, managed files; loads templates, scholars, applicants and managed files together | Via the `db.ts` helpers |
| `/forms` | server | Redirect to `/resources` (old bookmark) | Cookie only |
| `/settings` | server | Redirect to `/applicants` (the page was removed) | Cookie only |
| `/team` | server | Add and remove `admins` members, change roles, and list allowlist-only accounts | `requireStaffSession()` **and** `canManageTeam`, else redirect to `/` |
| `/manifest.webmanifest` | generated | PWA manifest from `src/app/manifest.ts`, so Chrome/Edge can offer "Install as app" | **None — public** |

The sidebar shows five entries: Dashboard, Applicants, Scholars, Past
beneficiaries, Resources. Team sits in the avatar menu, with Sign out.

### API routes

| Route | Method | What it does |
| --- | --- | --- |
| `/api/auth/session` | `POST` | Takes a Firebase ID token, verifies it, checks staff access, sets the `__session` cookie |
| `/api/auth/session` | `DELETE` | Clears the `__session` cookie |
| `/api/files` | `GET` | Streams one Cloud Storage object to a signed-in member of staff, by `?path=`, optionally resized via `&w=128` or `&w=600` |

There are no other HTTP endpoints. Everything else is a server action.

---

## 2. Firestore collections and Storage paths

Firestore field names are `snake_case`; the TypeScript types are camelCase and
`src/lib/db.ts` maps between them.

### `applicants` — read and written

Written by `createApplicant`, `updateApplicant`, `updateApplicantStatus`,
`recomputeAllScores`, the document actions, `bulkUpdateApplicantStatus`;
deleted by `deleteApplicant`, `clearApplicants`, `bulkDeleteApplicants`.

| Field | Notes |
| --- | --- |
| `first_name`, `last_name`, `email` | |
| `date_of_birth`, `age`, `nationality`, `location` | |
| `institution`, `program`, `year_of_study` | School, subject/stream, grade |
| `child_status` | `double_orphan` \| `single_orphan` \| `child_of_disabled` \| `guardian_only` \| `both_parents` |
| `academic_merit` | `ee` \| `me` \| `ae` \| `be` |
| `character_leadership` | `excellent` \| `good` \| `average` \| `below_average` |
| `hardship_chronically_ill`, `hardship_distance_to_school`, `hardship_heavy_chores`, `hardship_no_clean_water` | booleans |
| `guardian_name`, `guardian_contact` | |
| `notes` | |
| `status` | `pending` \| `reviewed` \| `selected` \| `rejected` |
| `total_score` | 0–100, computed server-side |
| `applied_date`, `created_at` | |
| `rank` | **Read only.** Exported and used by `getApplicantsRanked`, but nothing in the app ever writes it |
| `profile_photo_url` | `/api/files?path=applicant-photos/photos/…` |
| `guardian_id_url`, `grade8_report_url`, `recommendation_url` | `/api/files?path=applicant-photos/docs/…` |
| `other_docs` | array of `{ name, url }` |

### `scholars` — read and written

Document id is auto-generated, **except** when a selected applicant is
promoted, where it is `applicant-<applicantId>` so the promotion cannot run
twice.

Same personal fields plus: `school`, `grade`, `year_joined`, `status`
(`active` \| `completed` \| `deferred` \| `archived` \| `withdrawn`),
`created_at`, `source_applicant_id`, `activity_log` (array of
`{ subject, note, createdAt }`), `term1_report_url`, `term2_report_url`,
`term3_report_url`, and the same photo/document URL fields.

### `past_beneficiaries` — read and written

Document id is auto-generated, **except** when a scholar is archived, where it
is `scholar-<scholarId>`. Archiving copies the scholar across and then deletes
the scholar document.

Fields: `first_name`, `last_name`, `profile_photo_url`, `high_school`,
`year_graduated`, `current_status`, `institution`, `field_of_study`,
`location`, `notes`, `created_at`, `source_scholar_id`,
`grade_at_graduation`, `year_joined`, `guardian_name`, `guardian_contact`,
`guardian_id_url`, `grade8_report_url`, `recommendation_url`, `other_docs`,
`term1_report_url`, `term2_report_url`, `term3_report_url`, `activity_log`.

### `form_templates` — read and deleted only

`name`, `description`, `fields`, `submissions`, `status`
(`active` \| `draft` \| `archived`), `category`, `created_at`,
`last_modified`. **The app never creates or edits one** — only
`getFormTemplates` and `deleteFormTemplate` exist. Any row came from the
Supabase migration or was added by hand.

### `form_documents` — read and written

`folder` (one of `scholarship_docs`, `submissions`, `report_cards`, `tools`,
`resources`, `archives`, `other`), `name`, `file_name`, `file_url`,
`storage_path`, `created_at`, `updated_at`.

### `settings` — single document, id `1`

`scholarship_year`, `app_open_date`, `app_close_date`, `selection_deadline`,
`intake_quota`, `org_name`, `org_tagline`, `org_email`, `org_phone`,
`scoring_child_status`, `scoring_academic`, `scoring_character`,
`scoring_hardship`. Written with `{ merge: true }`. Defaults, when the document
is absent, are 40 / 30 / 20 / 10 for the four weights.

### `admins` — **shared with the website**

Read on every single request to resolve the session. Written only by `/team`.

| Field | Notes |
| --- | --- |
| `role` | `staff` \| `superadmin` |
| `displayName` | |
| `email` | May be absent on records made by hand; then it is looked up from Firebase Auth |
| `createdBy`, `createdAt` | Set by `addTeamMember` |

This is the one collection both apps write. `src/lib/team-rules.ts` is a
deliberate duplicate of the website's `functions/src/adminUserAccess.ts` and
`adminTeam.ts`.

### Cloud Storage

Bucket: `wahome-foundation.firebasestorage.app`
(`NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`). One prefix only:

```text
applicant-photos/photos/<uuid>.<ext>        profile photo originals
applicant-photos/photos/<uuid>_128.webp     thumbnail for lists and avatars
applicant-photos/photos/<uuid>_600.webp     thumbnail for detail pages
applicant-photos/docs/<uuid>.<ext>          guardian ID, reports, recommendations,
                                            other documents, managed resource files
applicant-photos/reports/<uuid>.<ext>       term report cards
```

Filenames are random UUIDs, so nothing in a path identifies a child. The prefix
`applicant-photos/` is historical — it dates from the Supabase bucket of that
name and now holds documents too.

---

## 3. Browser or server? Every data access, listed

**Every Firestore and Storage read and write happens on the server, with a
service account, and therefore bypasses security rules entirely.** The browser
never reads or writes Firestore or Storage. A grep for `firebase/firestore`,
`firebase/storage`, `getFirestore` and `getStorage` across `src/` returns
nothing.

### Server (service account → Google REST APIs; rules do not apply)

Everything goes through `src/lib/firebase-rest.ts`, which signs a JWT with the
service-account key, exchanges it at `oauth2.googleapis.com/token` for an access
token scoped to `datastore`, `devstorage.read_write` and `identitytoolkit`,
caches that token, and calls the Firestore, Cloud Storage and Identity Toolkit
REST APIs directly. There is no `firebase-admin` in the running app — it is a
devDependency used only by the two scripts.

Two wrappers sit in front of it and both require a session first:

- `src/lib/staff-firestore.ts` → `requireStaffSession()` then the Firestore client.
- `src/lib/staff-storage.ts` → `requireStaffSession()` then upload/delete.

| Place | Reads | Writes |
| --- | --- | --- |
| `src/lib/staff-auth.ts` → `resolveStaffAccess` | `admins/{uid}` — **on every request** | — |
| `src/lib/db.ts` | `settings/1`, `applicants`, `scholars`, `past_beneficiaries`, `form_templates`, `form_documents` | — |
| `src/lib/team.ts` → `getTeamOverview` | `admins` (whole collection), Firebase Auth emails | — |
| `src/lib/actions.ts` (30 actions) | all record collections | `applicants`, `scholars`, `past_beneficiaries`, `form_templates` (delete), `form_documents`, `settings/1`; Storage uploads and deletes |
| `src/lib/bulk-actions.ts` (5 actions) | the three record collections | batched status updates and deletes, plus Storage deletes |
| `src/lib/team-actions.ts` (2 actions) | `admins`, Firebase Auth | `admins`, Firebase Auth users (create/delete) |
| `src/app/api/files/route.ts` | Storage objects under `applicant-photos/` | — |
| `scripts/backfill-thumbnails.ts` | the three record collections, Storage | Storage thumbnails |
| `scripts/migrate-supabase-to-firebase.ts` | Supabase | `applicants`, `scholars`, `past_beneficiaries`, `form_templates`, `settings`, Storage |

### Browser (Firebase client SDK)

Used for authentication and nothing else. Three calls, all in
`src/components/auth/LoginForm.tsx`, through `src/lib/firebase-client.ts`:

1. `signInWithEmailAndPassword` — then `getIdToken(true)`, posted to `/api/auth/session`.
2. `sendPasswordResetEmail` — the "forgot password" flow.
3. `signOut` — called **immediately** after the session cookie is set, and again on any failure.

That last point matters: after sign-in there is no live Firebase Auth session in
the browser at all. The only credential the browser holds is the httpOnly
`__session` cookie, which the Firebase SDKs know nothing about. So even if the
live rules were opened up, this app's browser code could not use them.

---

## 4. Does this repo have its own rules? Are they deployed?

It has two **reference copies**, deliberately named so no Firebase CLI command
can pick them up, and **there is no `firebase.json` in this repository at all**.
Nothing here is ever deployed to Firestore or Storage; App Hosting deploys only
the Next.js app. The live rules are owned and deployed by the website
repository.

### `firestore.rules.reference` — in full

```text
// REFERENCE COPY — DO NOT DEPLOY FROM THIS REPOSITORY.
//
// Firebase security rules are project-wide. The Firebase project
// `wahome-foundation` is shared with the Wahome Foundation website, and the
// website owns the live Firestore rules. Deploying this file would replace the
// website's rules for the entire project and could break public registration.
//
// Rules are managed from the website repository. Change them there, never here.
// This file is kept only to record what the Student Center requires: no direct
// browser access to Firestore at all. The app reaches Firestore solely from
// Next.js server code using a service account, so it needs no client read or
// write access whatsoever, and nothing in the live rules has to grant it any.
//
// The file is named .reference so that `firebase init` and
// `firebase deploy --only firestore:rules` cannot pick it up by default.

rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    // The Student Center accesses Firestore through authenticated Next.js
    // server actions. Direct browser access is intentionally disabled;
    // authorization is enforced by the server session, the shared `admins`
    // collection and the staff-email allowlist.
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

### `storage.rules.reference` — in full

```text
// REFERENCE COPY — DO NOT DEPLOY FROM THIS REPOSITORY.
//
// Firebase security rules are project-wide. The Firebase project
// `wahome-foundation` is shared with the Wahome Foundation website, and the
// website owns the live Storage rules. Deploying this file would replace the
// website's rules for the entire project and could break public registration.
//
// Rules are managed from the website repository. Change them there, never here.
// This file is kept only to record what the Student Center requires: no direct
// browser access to Cloud Storage at all. Uploads and downloads go through
// authenticated Next.js server code and the /api/files route, so the app needs
// no client read or write access whatsoever.
//
// The file is named .reference so that `firebase init` and
// `firebase deploy --only storage` cannot pick it up by default.

rules_version = '2';

service firebase.storage {
  match /b/{bucket}/o {
    // Files are read and written through the authenticated Next.js server.
    match /{allPaths=**} {
      allow read, write: if false;
    }
  }
}
```

**Worth checking before the merge:** the website repository has
`firestore.rules` but **no `storage.rules` and no `storage` block in its
`firebase.json`**. So no Storage rules file is deployed from either repository.
Whatever is live on the bucket today was set in the Firebase console or is the
project default — it is not in version control anywhere. Taking ownership of
Storage rules is part of the merge, not an afterthought.

The website's live Firestore rules deny everything except a signed-in user
reading their own `admins/{uid}` document. The Student Center needs none of
that, and can keep working with rules fully closed.

---

## 5. Where scholar photos are stored

- **Bucket:** `wahome-foundation.firebasestorage.app`, the project's default.
- **Path:** `applicant-photos/photos/<uuid>.<ext>` for the original, plus
  `<uuid>_128.webp` and `<uuid>_600.webp` beside it. The naming convention is
  the single source of truth, in `src/lib/photo-variants.ts`.
- **Public URLs: none.** Objects are never made public, never given a download
  token, and never signed. The only way to read one is
  `GET /api/files?path=…`, which demands a valid `__session` cookie, refuses
  any path not starting with `applicant-photos/`, forces the content type to
  one of five safe types, sets `X-Content-Type-Options: nosniff`, and sends
  `Cache-Control: private, max-age=86400` with `Vary: Cookie`. The cache is
  deliberately never `public`: these are children's records.
- **Local files: none.** `public/` holds only `wahome-logo.png`, the three PWA
  icons and four unused Next.js starter SVGs. No photograph of any child is in
  the repository.
- **What the record stores** is the original's `/api/files?path=…` URL. A
  caller asks for a size by appending `&w=128` or `&w=600`; the route resolves
  the thumbnail and falls back to the original if it is missing, so photos
  uploaded before thumbnails existed still work.
- Images are `unoptimized` in `next/image` on purpose: Next's image optimiser
  does not forward the session cookie, so it cannot fetch these. The stored
  WebP thumbnail *is* the optimisation.

---

## 6. All server-only code

Every file below either carries `import "server-only"`, is a `"use server"`
module, or is a route handler. None of it can reach the browser bundle.

### API routes

| File | What it does | Needs |
| --- | --- | --- |
| `src/app/api/auth/session/route.ts` | `POST` verifies a Firebase ID token against Google's public JWKS, rejects a token whose `auth_time` is more than 5 minutes old (or more than 60s in the future), checks staff access, and sets the signed `__session` cookie for 5 days. `DELETE` clears it. Both refuse a request whose `Origin` header is not on the allowlist. | `FIREBASE_SERVICE_ACCOUNT_JSON`, `ALLOWED_ORIGINS` |
| `src/app/api/files/route.ts` | Streams one Storage object to a signed-in member of staff, resolving thumbnails and forwarding `If-None-Match` so a revalidation costs no bytes | `FIREBASE_SERVICE_ACCOUNT_JSON`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` |

### Server actions — 37 in total

**`src/lib/actions.ts` (30)** — all require a staff session, and nothing more:

- Applicants: `createApplicant`, `updateApplicant`, `deleteApplicant`, `clearApplicants`, `updateApplicantStatus`, `recomputeAllScores`
- Applicant files: `uploadApplicantDocument`, `addApplicantOtherDoc`, `removeApplicantOtherDoc`
- Promotion: `addSelectedApplicantToScholars` (refuses anything but a `selected` applicant)
- Scholars: `createScholar`, `updateScholar`, `deleteScholar`, `updateScholarProgramStatus` (archiving copies to `past_beneficiaries` then deletes the scholar), `addScholarActivityNote`
- Scholar files: `uploadScholarReportCard`, `uploadScholarApplicationDocument`, `addScholarOtherDocument`, `removeScholarOtherDocument`
- Past beneficiaries: `createPastBeneficiary`, `updatePastBeneficiary`, `deletePastBeneficiary`
- Resources: `deleteFormTemplate`, `uploadManagedFormFile`, `renameManagedFormFile`, `deleteManagedFormFile`
- Settings: `saveSettings`
- Export: `exportApplicantsCSV`, `exportScholarsCSV`, `exportBeneficiariesCSV` — with no id list, each exports the whole collection

**`src/lib/bulk-actions.ts` (5)** — `bulkUpdateApplicantStatus`,
`bulkUpdateScholarStatus` (staff), and `bulkDeleteApplicants`,
`bulkDeleteScholars`, `bulkDeletePastBeneficiaries` (**superadmin only**,
re-checked on the server because a server action is a public endpoint).
Batches of at most 500 writes; a failed batch is retried one row at a time so
one stale id cannot take 499 good records with it. A bulk delete removes each
record's files, but first scans all three collections and keeps any file a
surviving record still points at — an applicant and the scholar made from them
share photo and document URLs.

**`src/lib/team-actions.ts` (2)** — `addTeamMember` and `removeTeamMember`,
both requiring `canManageTeam`. Adding creates a Firebase Auth user when the
email is new and rolls it back if the Firestore write fails; it refuses to
reuse an existing account whose address was never verified. Removing runs in a
Firestore transaction so two superadmins cannot remove each other at once, and
refuses if the address is still in `FIREBASE_STAFF_EMAILS`.

### Server-only libraries

`firebase-rest.ts` (the REST client), `staff-auth.ts` (session), `staff-firestore.ts`,
`staff-storage.ts` (uploads, thumbnails via `sharp`), `team.ts`,
`firebase-token.ts` (ID-token verification), `request-origin.ts`.

### Scripts (local, one-off; these *do* use `firebase-admin`)

| Script | What it does | Needs |
| --- | --- | --- |
| `scripts/backfill-thumbnails.ts` | Adds missing `_128`/`_600` thumbnails for photos uploaded before thumbnails existed. Dry run unless `--apply`. Never deletes, never overwrites, never touches Firestore | `FIREBASE_SERVICE_ACCOUNT_JSON`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` |
| `scripts/migrate-supabase-to-firebase.ts` | One-off Supabase → Firebase import of all five collections and the `applicant-photos` bucket. Dry run unless `--apply`. Refuses if the web config project id does not match the service account's | the two above plus `MIGRATION_SUPABASE_URL`, `MIGRATION_SUPABASE_SERVICE_ROLE_KEY` |

### Secrets and environment variables

| Variable | Secret? | Used by |
| --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | **Yes** — Cloud Secret Manager | Every server Firestore/Storage/Auth call, **and as the HMAC key that signs the `__session` cookie** |
| `FIREBASE_STAFF_EMAILS` | **Yes** — real staff addresses, and this repository is public | The fallback sign-in allowlist |
| `ALLOWED_ORIGINS` | No | `/api/auth/session` origin check |
| `NEXT_PUBLIC_FIREBASE_*` (six) | No — public client identifiers | Firebase Auth in the browser; the server reads the bucket name and project id |
| `ELECTRON_SKIP_BINARY_DOWNLOAD` | No | Build-tool flag, stops App Hosting downloading Electron's ~110 MB binary |
| `SCHOLAR_APP_URL` | No | Electron shell only |
| `MIGRATION_SUPABASE_*` | **Yes** | The migration script only; never deployed |

Note that the service-account JSON does double duty: it is both the Google
credential and the cookie-signing key. Rotating it invalidates every session.

Hosting is **Firebase App Hosting**; pushing to `main` deploys automatically,
installing with pnpm and running `next build`. `apphosting.yaml` holds the six
public values inline and references the two secrets by name. The Electron
desktop shell in `electron/` is on hold (unsigned installers are blocked by
Windows Smart App Control); it is only a hardened window onto the hosted site
and ships no credentials.

---

## 7. How login works, and how roles are checked

Firebase Auth, not NextAuth. There is no NextAuth dependency.

1. **Browser.** `LoginForm` calls `signInWithEmailAndPassword` with the public
   web config, then `getIdToken(true)`.
2. **Hand-off.** It `POST`s `{ idToken }` to `/api/auth/session`.
3. **Server.** The route checks the `Origin` header against `ALLOWED_ORIGINS`;
   verifies the ID token with `jose` against Google's published JWKS
   (`securetoken@system.gserviceaccount.com`), requiring issuer
   `https://securetoken.google.com/wahome-foundation` and audience
   `wahome-foundation`; rejects a sign-in older than five minutes; then calls
   `resolveStaffAccess`.
4. **Cookie.** On success it signs an HS256 JWT with `jose` — issuer
   `wahome-foundation-student-center`, audience `wahome-foundation-staff`,
   subject the uid, carrying `email` and `auth_time` — and sets it as
   `__session`: httpOnly, `sameSite: lax`, `secure` in production, path `/`,
   five-day lifetime. The HMAC key is the service-account JSON string.
5. **Browser signs out of Firebase.** Immediately. From here on the cookie is
   the only credential.
6. **Every request.** `src/proxy.ts` (Next.js 16 proxy, formerly middleware)
   redirects anything without a `__session` cookie to `/login?next=…`. It
   checks **presence only**. The cookie is actually verified — and the team
   list re-read — by `getStaffSession` in `src/lib/staff-auth.ts`, which is
   `cache()`d so one page load costs one lookup.

### Does it use `admins/{uid}`? Yes

`resolveStaffAccess(uid, email)` is the whole access decision:

1. Read `admins/{uid}`. If `role` is `staff` or `superadmin` → access granted,
   `canManageTeam: true`, display name from the record.
2. Otherwise, if the email is in `FIREBASE_STAFF_EMAILS` → access granted with
   role `staff` and `canManageTeam: false`.
3. Otherwise → `null`, and the session is refused.

This runs on **every request**, not just at sign-in, so removing someone from
`admins` ends their session at their next page load even though their cookie is
still valid for days.

### Roles

Two, matching the website: `staff` and `superadmin`. The differences in this app:

| Capability | staff | superadmin |
| --- | --- | --- |
| Everything in the five sections | yes | yes |
| Single delete, and "clear all applicants" | yes | yes |
| **Bulk delete** | no | yes |
| Manage the team (`/team`) | yes, if in `admins` | yes |
| Grant the superadmin role | no | yes |

An allowlist-only account (in `FIREBASE_STAFF_EMAILS` but not in `admins`) gets
role `staff` and cannot manage the team.

`src/lib/team-rules.ts` reimplements the website's removal rules: nobody can
remove their own account, only a superadmin can remove a superadmin, and the
last superadmin cannot be removed.

---

## 8. Everything reachable without login

### Routes

| What | Why | Risk |
| --- | --- | --- |
| `/login` | The sign-in page | None |
| `POST /api/auth/session` | Has to be callable before a session exists | Low. Needs an allowlisted `Origin`, a valid Firebase ID token under five minutes old, and a `resolveStaffAccess` pass. A request with no `Origin` header at all is refused |
| `DELETE /api/auth/session` | Sign-out | None — it only clears a cookie |
| `/manifest.webmanifest` | Chrome/Edge must read it before anyone signs in, or "Install as app" is not offered | None. It contains the app name, description, colours and icon paths |
| `/favicon.ico`, `/apple-icon.png`, `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png`, `/wahome-logo.png` | Install and tab assets, excluded by exact filename from the proxy matcher | None |
| `/_next/static/**`, `/_next/image` | The JavaScript, CSS and fonts | Low, but the client bundle is public: component names, route names, field labels and the public Firebase config are readable by anyone. No secret is in it |

The proxy matcher names each exception as an exact filename, and the icon
pattern only matches `.png` files beginning with `icon-`, so no page route can
slip through. The other files in `public/` (`file.svg`, `globe.svg`,
`next.svg`, `window.svg`) are *not* excluded and are redirected to `/login`.

### Firestore and Storage rules

**Nothing.** The live rules deny all direct browser access, and the Student
Center needs none. There is no anonymous read path to any collection or any
object. `GET /api/files` is the only way to read a stored file and it requires
a session.

### Worth knowing

The proxy checks only that a `__session` cookie *exists*. Any junk value gets
past it. What that buys an attacker is small but not zero: the three
client-rendered "new record" pages (`/applicants/new`, `/scholars/new`,
`/past-beneficiaries/new`) render their empty forms without a server session
check, because they fetch nothing. No data is exposed, every submit fails, and
the layout shows no user menu — but the screens are visible. Every page that
touches data calls `requireStaffSession()` through `getStaffFirestore()` and
redirects to `/login`.

---

## 9. Risks of moving these screens into the Vite React app

Listed roughly by how much work or danger each represents.

**1. Server actions do not exist in Vite, and there are 37 of them.** This is
the single largest piece of work. Every mutation in this app is an `async`
function imported straight into a client component and awaited like a local
call; Next turns each into an HTTP endpoint behind the scenes. A Vite SPA has
no such mechanism. Each one has to become a real endpoint — a Cloud Function
callable alongside the website's existing ones is the natural fit — and every
call site has to change from `await createApplicant(null, fd)` to a network
call with its own loading and error handling. `FormData` with a `File` in it,
which several of these actions rely on, needs a different transport again.

**2. The same goes for every server-rendered page.** Thirteen of the pages are
server components that fetch data before rendering. In a SPA every one becomes
a client component that mounts, shows a skeleton, fetches, and handles failure.
That is a visible behaviour change on every screen, not a mechanical port, and
it is where loading states and empty states get forgotten.

**3. The private-file route has no equivalent.** `GET /api/files` is the only
way a photo or document can be read, and it works because a Next.js server
holds the service account and streams the object. A Vite build is static files
on Firebase Hosting — there is no server to do this. Either a Cloud Function
takes over the route (and the website's Hosting config needs a rewrite pointing
at it), or photos move to signed URLs, or the rules are opened up for
authenticated reads. The third option changes the security model for children's
records and should be the last resort. Until this is settled, **no photo or
document in the app will load**, and that includes every stored
`/api/files?path=…` URL already in Firestore.

**4. Routing is incompatible in both directions.** This app relies on
file-based routes with dynamic segments (`/applicants/[id]/edit`) and on
`useRouter`, `usePathname`, `useSearchParams` and `redirect` from
`next/navigation` — 18 imports across the codebase. The website has no router
at all: `App.tsx` matches `window.location.pathname` against a fixed table and
sends anything unrecognised to the public home page. Dynamic segments cannot be
expressed in that table, and the website's dashboard does not put its views in
the URL in the first place. Either the website gains a real router or these
screens lose their URLs.

**5. Two different sessions, and they do not know about each other.** The
website signs in with the Firebase client SDK and keeps a live Firebase Auth
session in the browser. This app signs in, mints an httpOnly `__session`
cookie, and then signs *out* of Firebase immediately. Merged, a member of staff
would either sign in twice or one mechanism has to go. If the cookie goes, so
does `GET /api/files` and every server action's authorization; if the Firebase
session goes, the website's existing callables break. Resolving this is a
prerequisite, not a cleanup.

**6. The proxy disappears with Next, and it is doing real work.** `src/proxy.ts`
is what keeps every URL behind a session. The website's `/admin` guard is three
lines in `App.tsx` that check only whether *someone* is signed in — it does not
check for an admin record at all, and `verifyAdminRole` there is dead code. Port
these screens behind that guard as-is and any signed-in Firebase user reaches
the Student Center shell. The data would still be safe, because every server
call re-reads `admins/{uid}`, but a non-admin would see the screens.

**7. Delete permissions are inconsistent, and the merge will expose it.**
Bulk delete is superadmin-only and re-checks on the server. But
`deleteApplicant`, `deleteScholar`, `deletePastBeneficiary` and — most
importantly — `clearApplicants`, which deletes **every applicant record and
their files**, require only a staff session. So a staff account cannot delete
ten applicants at once but can delete all of them with one button. Whatever
transport replaces the server actions must keep each check, and this is the
moment to decide whether "clear all" should be superadmin-only.

**8. The shared `admins` collection has two implementations of the same
rules.** `src/lib/team-rules.ts` here and `functions/src/adminUserAccess.ts` in
the website encode the same logic separately. Both apps create and delete real
Firebase Auth users. After the merge they would be one app with two team
screens and two copies of the rules unless one is retired. A divergence here
does not fail loudly — it just lets a removal through that should have been
blocked.

**9. `sharp` cannot come along.** Thumbnails are generated with `sharp`, a
native Node binary. It cannot run in a browser. Thumbnail generation has to
move to a Cloud Function (or the Storage resize extension), or new uploads stop
getting thumbnails and quietly fall back to serving full-size originals to
every list and avatar.

**10. Bundle size, on a site that already has a problem.** The website ships
one JavaScript file of about 2.4 MB that every visitor to the public home page
downloads, admin dashboard included, with no code splitting. These screens add
Radix, framer-motion and a good deal of UI on top. Without lazy-loading the
admin area first, every visitor to the public site pays for the Student Center.

**11. Storage rules are not in version control anywhere.** Neither repository
deploys a `storage.rules`. Whatever protects the bucket today was set by hand.
If the merge moves file access to the client, that unwritten rule set becomes
load-bearing for children's photographs.

**12. Firestore indexes.** The website's `firestore.indexes.json` is empty, and
this app needs no indexes today because it reads whole collections and sorts in
memory. That works at a few hundred records and stops working later. Any real
query added after the merge needs an index committed to the website repo, where
indexes deploy together with hosting, functions and rules in one command.

**13. The public repository.** This repository is public and the website's
guidelines treat staff email addresses as private. Merging history, or moving
`FIREBASE_STAFF_EMAILS` handling across, should not carry a real address into a
tracked file in either repo.

**14. Children's data, in plain terms.** These records hold names, dates of
birth, schools, guardian names and phone numbers, orphan and disability status,
hardship flags, and photographs — of minors. Every design decision above that
trades a server check for a client check, or a private file route for a public
URL, is a decision about that data. The current architecture keeps all of it
behind a server and a session; that property is worth preserving through the
merge even where it costs more work.

---

## Quick reference

| Thing | Where |
| --- | --- |
| Route protection | `src/proxy.ts` |
| Session: create, verify, access decision | `src/lib/staff-auth.ts` |
| ID-token verification | `src/lib/firebase-token.ts` |
| Origin allowlist | `src/lib/request-origin.ts` |
| Service account → Google REST | `src/lib/firebase-rest.ts` |
| Session-gated Firestore / Storage | `src/lib/staff-firestore.ts`, `src/lib/staff-storage.ts` |
| Reads (collections → types) | `src/lib/db.ts` |
| Mutations | `src/lib/actions.ts`, `src/lib/bulk-actions.ts`, `src/lib/team-actions.ts` |
| Scoring | `src/lib/scoring.ts` |
| Team rules (duplicate of the website's) | `src/lib/team-rules.ts` |
| Photo naming convention | `src/lib/photo-variants.ts` |
| Private file route | `src/app/api/files/route.ts` |
| Sign-in | `src/app/api/auth/session/route.ts`, `src/components/auth/LoginForm.tsx` |
| Hosting and environment | `apphosting.yaml` |
| Reference rules (never deployed) | `firestore.rules.reference`, `storage.rules.reference` |
| Project rules | `CLAUDE.md` |
