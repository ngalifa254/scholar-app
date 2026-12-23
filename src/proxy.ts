import { NextRequest, NextResponse } from "next/server";
import { BASE_PATH } from "./lib/base-path";
import { STAFF_SESSION_COOKIE, verifyStaffSessionToken } from "./lib/session-cookie";

export async function proxy(request: NextRequest) {
  // `nextUrl.pathname` has the basePath stripped, so these stay app-relative.
  const { pathname, search } = request.nextUrl;
  const isAuthRoute = pathname === "/login" || pathname.startsWith("/api/auth/");
  if (isAuthRoute) return NextResponse.next();

  // The signature, issuer, audience and expiry are all checked here, not just
  // the cookie's presence: a forged or expired cookie used to reach the three
  // client-rendered "new record" pages, which fetch nothing and so had no
  // server session check of their own to stop it.
  const token = request.cookies.get(STAFF_SESSION_COOKIE)?.value;
  const claims = token ? await verifyStaffSessionToken(token) : null;
  if (!claims) {
    // `new URL("/login", request.url)` would resolve to the website's own
    // /login, outside this app: request.url carries the public origin, and
    // nothing re-adds the basePath to a URL built that way.
    const loginUrl = new URL(`${BASE_PATH}/login`, request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    const response = NextResponse.redirect(loginUrl);
    // Clear it, so a cookie that cannot be verified does not keep sending the
    // browser back here on every navigation.
    //
    // At both paths, not just the current one. Cookies set before the move to
    // /admin/scholarships have path=/, and a deletion is matched on name *and*
    // path, so clearing only the base path would leave those behind. The
    // browser would then send two `__session` cookies and we would be relying
    // on it to offer the longer path first (RFC 6265 says it must) to avoid
    // reading the stale one back and looping through the login page. Deleting
    // both settles it. `cookies.set` is keyed by name and would overwrite, so
    // the headers are appended directly.
    if (token) {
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
