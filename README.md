# Student Center

The Wahome Foundation's internal scholarship tool. Staff sign in to track
scholarship applicants, score them, and manage current scholars, past
beneficiaries and programme settings. There is no public area — every page
except `/login` needs a staff session.

Built with Next.js 16 (App Router), React 19, TypeScript and Tailwind CSS 4.
Firebase Auth handles sign-in; Firestore and Cloud Storage are reached only
from server code, and the security rules deny direct browser access.

## Local setup

Requires Node 22+ and pnpm (the version is pinned in `package.json`).

```bash
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm dev
```

Open <http://localhost:3000/admin/scholarships> — the app is mounted under that
path, in development as in production, so the root of the dev server is a 404.

`.env.example` lists every variable the code reads, each with a note on what
it is for. The six `NEXT_PUBLIC_FIREBASE_*` values come from the Firebase
console (Project settings → Your apps). `FIREBASE_SERVICE_ACCOUNT_JSON` is a
service-account key and must never be committed or put in a `NEXT_PUBLIC_`
variable. `SESSION_SECRET` signs the session cookie — generate a local one with
`openssl rand -base64 48`; sign-in fails without it.

Signing in needs a record in the Firestore `admins` collection for your account.
There is no email allowlist.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm build` | Production build |
| `pnpm lint` | ESLint |
| `npx tsc --noEmit` | Type check |
| `pnpm desktop` | Run the Electron desktop shell |
| `pnpm desktop:win` / `pnpm desktop:mac` | Build the Windows / macOS installer |
| `pnpm run migrate:supabase` | Supabase → Firebase import (dry run; `--apply` to write) |
| `pnpm run backfill:thumbnails` | Add missing photo thumbnails (dry run; `--apply` to write) |

## What is in it

| Section | Route | What it holds |
| --- | --- | --- |
| Dashboard | `/` | Counts, recent activity, programme summary |
| Applicants | `/applicants` | List, detail, create, edit, scoring, documents, photos, CSV export, and the Programme & scoring panel |
| Scholars | `/scholars` | List, detail, create, edit, documents, programme actions |
| Past beneficiaries | `/past-beneficiaries` | List, detail, create, edit |
| Resources | `/resources` | Document folders, form templates and managed files |
| Team | `/team` | Add and remove people, change roles (superadmins and team managers only) |

Resources was called Forms until recently; `/forms` still redirects to it. The
Settings page is gone — `/settings` redirects to Applicants — and its tabs now
live where the work happens: Programme and Scoring in a panel on Applicants,
Team on its own page, and Export as a button in the header of each list.

## Deployment

Hosted on **Firebase App Hosting** in the `wahome-foundation` Firebase project.
Pushing to `main` builds and deploys automatically: App Hosting installs with
pnpm, runs `next build`, and serves the Next.js server.

`apphosting.yaml` holds the runtime config and the environment. Only the public
Firebase web config and `ALLOWED_ORIGINS` are plain values there;
`FIREBASE_SERVICE_ACCOUNT_JSON` and `SESSION_SECRET` are references to Cloud
Secret Manager secrets set with `firebase apphosting:secrets:set`. Secret values
never go in that file.

The app is served to staff at **<https://wahomefoundation.com/admin/scholarships>**,
through a Firebase Hosting rewrite that lives in the *website* repository and
points that path prefix at this app's App Hosting backend. The matching
`basePath` is set here, from `src/lib/base-path.ts`.

## How staff use it

Install it from the browser. Open the site in Chrome or Edge and choose
**Install as app** (the install icon in the address bar, or the ⋯ menu →
Apps/Cast, save and share → Install). It opens in its own window with the
Wahome icon and no browser chrome, and it stays signed in. This is the
recommended way to use Student Center.

It is a normal website in an app window, not an offline app: it needs a
connection, and there is no service worker.

The Electron desktop installers are **on hold**. Windows Smart App Control
blocks them because they are unsigned, and signing certificates are not set up
yet. The build and its GitHub Actions workflow still work if you need them —
see [electron/README.md](electron/README.md) — but prefer the browser install.

## More

- [FIREBASE_MIGRATION.md](FIREBASE_MIGRATION.md) — Firebase console setup and
  the one-off Supabase data import.
- [electron/README.md](electron/README.md) — the desktop shell and how to build
  the Windows and macOS installers.
- [CLAUDE.md](CLAUDE.md) — architecture, access control, scoring and project
  rules.
