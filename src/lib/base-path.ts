/**
 * Where the app is mounted.
 *
 * The Student Center is served inside the Wahome Foundation website, at
 * `https://wahomefoundation.com/admin/scholarships`, through a Firebase Hosting
 * rewrite that points that path prefix at this app's App Hosting backend. Next
 * is told the same prefix through `basePath` in `next.config.ts`, which is why
 * this module is the one place it is written down: `next.config.ts` imports it
 * too, so the two can never disagree.
 *
 * What Next prefixes on its own, given `basePath`:
 *
 *   - `<Link href>` and `useRouter().push/replace`
 *   - `redirect()` from `next/navigation`, in pages and in server actions
 *   - every `/_next/*` asset, and files served from `public/`
 *   - the `<link rel="manifest">` tag
 *
 * What it does not, and so is prefixed by hand with `withBasePath`:
 *
 *   - `new URL(...)` in `src/proxy.ts`, which runs before routing
 *   - `fetch("/api/...")` from browser code
 *   - `start_url` and the icon `src` values inside the manifest body
 *   - the `/api/files?path=…` URLs already stored in Firestore records
 *
 * A plain constant rather than an environment variable on purpose: a missing
 * variable at deploy time would silently unmount the app from its path and
 * serve every link and asset from the website's root.
 *
 * Imported by `next.config.ts`, so it must stay free of imports and of any
 * reference to `process`.
 */

/** No trailing slash. Empty string means mounted at the root. */
export const BASE_PATH = "/admin/scholarships";

/**
 * Prefixes a root-relative path with the base path. Anything else -- an
 * absolute URL, a `blob:` or `data:` URL, an empty value -- is returned
 * untouched, and a path that already carries the prefix is left alone, so this
 * is safe to apply more than once.
 */
export function withBasePath<T extends string | undefined | null>(path: T): T {
  if (!BASE_PATH || !path) return path;
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  if (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`)) return path;
  return `${BASE_PATH}${path}` as T;
}
