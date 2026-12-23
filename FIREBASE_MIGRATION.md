# Firebase migration setup

The Student Center uses Firebase Admin from Next.js server code. Firestore and
Storage are not accessed directly from the browser; the live project rules deny
direct client access. Server reads, writes, and file downloads require a valid
Firebase session cookie and an `admins` record.

## Firebase Console settings

In the Firebase project you selected:

1. Create the Cloud Firestore database and the default Cloud Storage bucket.
2. Enable Email/Password under Authentication sign-in providers.
3. Add staff accounts in Authentication. Each must also have a record in the
   Firestore `admins` collection, which is what grants access: there is no
   email allowlist. The `/team` screen creates both together.
4. Do **not** deploy security rules from this repository. The project is shared
   with the Wahome Foundation website, rules are project-wide, and the website
   owns the live rules; deploying from here would replace them for the whole
   project and could break public registration. `firestore.rules.reference` and
   `storage.rules.reference` record what the Student Center needs (no direct
   browser access at all) so the website repository can confirm the live rules
   already satisfy it.
5. Create a server service account credential for the deployed Next.js app. Keep
   its JSON private and store it only as `FIREBASE_SERVICE_ACCOUNT_JSON` in the
   server environment. Never put it in a `NEXT_PUBLIC_` variable or a desktop build.
6. Copy the Firebase Web App configuration into the `NEXT_PUBLIC_FIREBASE_*`
   variables in `.env.local` and the website's deployment environment.
7. Create the `SESSION_SECRET` secret, which signs the `__session` cookie. It is
   not the service-account key: see the command in `apphosting.yaml`. Sign-in
   fails while it is unset.

The existing Electron package opens the hosted website, so it uses the same
website backend and staff login. It does not need a second Firebase database
configuration.

## Supabase data copy

The import script copies the app's five data collections and files from the
Supabase `applicant-photos` bucket. It does not delete or update the Supabase
source. File references are rewritten to the authenticated `/api/files` route.

Put the source project URL and service-role key in local environment variables
named `MIGRATION_SUPABASE_URL` and `MIGRATION_SUPABASE_SERVICE_ROLE_KEY`. These
are needed only to run the import and should not be deployed with the website.

Run the dry run first:

```powershell
pnpm run migrate:supabase
```

Review the target project ID and record/file counts. To copy records and files
after confirming the target project and backup, run:

```powershell
pnpm run migrate:supabase -- --apply
```

The operation is repeatable: it upserts source documents using their existing
IDs and overwrites matching storage paths. It leaves Supabase intact for rollback.

## Authentication note

The previous app did not enforce Firebase or Supabase sign-in in its routes.
The Firebase version adds staff email/password sign-in and server-verified
sessions. Existing Supabase passwords are not copied by the data migration; add
staff accounts in Firebase Authentication and include their emails in the
allowlist.
