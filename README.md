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

Open <http://localhost:3000>.

`.env.example` lists every variable the code reads, each with a note on what
it is for. The six `NEXT_PUBLIC_FIREBASE_*` values come from the Firebase
console (Project settings → Your apps). `FIREBASE_SERVICE_ACCOUNT_JSON` is a
service-account key and must never be committed or put in a `NEXT_PUBLIC_`
variable.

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

## Deployment

Hosted on **Firebase App Hosting** in the `wahome-foundation` Firebase project.
Pushing to `main` builds and deploys automatically: App Hosting installs with
pnpm, runs `next build`, and serves the Next.js server.

`apphosting.yaml` holds the runtime config and the environment. Public Firebase
web config and the staff-email fallback allowlist are plain values there;
`FIREBASE_SERVICE_ACCOUNT_JSON` is a reference to a Cloud Secret Manager secret
set with `firebase apphosting:secrets:set`. Secret values never go in that file.

## More

- [FIREBASE_MIGRATION.md](FIREBASE_MIGRATION.md) — Firebase console setup and
  the one-off Supabase data import.
- [electron/README.md](electron/README.md) — the desktop shell and how to build
  the Windows and macOS installers.
- [CLAUDE.md](CLAUDE.md) — architecture, access control, scoring and project
  rules.
