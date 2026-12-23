import { NextRequest, NextResponse } from "next/server";
import { BASE_PATH } from "./lib/base-path";
import { STAFF_SESSION_COOKIE, verifyStaffSessionCookies } from "./lib/session-cookie";

export async function proxy(request: NextRequest) {
  // `nextUrl.pathname` has the basePath stripped, so these stay app-relative.
  const { pathname, search } = request.nextUrl;
  const isAuthRoute = pathname === "/login" || pathname.startsWith("/api/auth/");
  if (isAuthRoute) return NextResponse.next();

  // The signature, issuer, audience and expiry are all checked here, not just
  // the cookie's presence: a forged or expired cookie used to reach the three
  // client-rendered "new record" pages, which fetch nothing and so had no
  // server session check of their own to stop it.
  // Read from the raw header, not `request.cookies`, which collapses a repeated
  // name to the last value in the header. See `verifyStaffSessionCookies`.
  const cookieHeader = request.headers.get("cookie");
  const result = await verifyStaffSessionCookies(cookieHeader);
  if (!result.ok) {
    // The reason code only: never the token, the claims or the key. Without
    // this a refusal is silent and a redirect back to /login looks identical
    // whether the cookie was missing, signed with another key, or expired.
    console.warn(`[proxy] ${pathname}: no session (${result.reason})`);
    // `new URL("/login", request.url)` would resolve to the website's own
    // /login, outside this app: request.url carries the public origin, and
    // nothing re-adds the basePath to a URL built that way.
    const loginUrl = new URL(`${BASE_PATH}/login`, request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    const response = NextResponse.redirect(loginUrl);
    // Nothing sent verified, so clear what was sent: an unusable cookie would
    // otherwise keep sending the browser back here on every navigation.
    //
    // At both paths, not just the current one. A cookie set before the move to
    // /admin/scholarships has path=/, and a deletion is matched on name *and*
    // path, so clearing only the base path would leave it stored. This runs
    // only when every cookie failed; a request that carries both a stale and a
    // good cookie is accepted above and keeps both, the stale one expiring on
    // its own. `cookies.set` is keyed by name and would overwrite, so the
    // headers are appended directly.
    if (cookieHeader?.includes(`${STAFF_SESSION_COOKIE}=`)) {
      for (const path of new Set([BASE_PATH || "/", "/"])) {
        response.headers.append(
          "set-cookie",
          `${STAFF_SESSION_COOKIE}=; Path=${path}; Max-Age=0; HttpOnly; SameSite=Lax${
            process.env.NODE_ENV === "production" ? "; Secure" : ""
          }`
        );
      }
    }
    return response;
  }

  // Whether this uid still has access is re-checked against `admins/{uid}` by
  // getStaffSession on every request that touches data.
  return NextResponse.next();
}

// Everything is behind the session cookie except these. The install assets
// must be fetchable by the browser before anyone signs in, or Chrome/Edge
// cannot offer "Install as app" and the installed window has no icon.
// Each entry is an exact filename, so no page route can slip through: the
// icon pattern only matches .png files whose name begins with "icon-".
// Matched against the basePath-stripped path, so the names need no prefix.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|apple-icon\\.png|icon-[a-z0-9-]+\\.png|wahome-logo\\.png).*)",
  ],
};
