import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isAuthRoute = pathname === "/login" || pathname.startsWith("/api/auth/");
  if (isAuthRoute) return NextResponse.next();

  if (!request.cookies.has("__session")) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

// Everything is behind the session cookie except these. The install assets
// must be fetchable by the browser before anyone signs in, or Chrome/Edge
// cannot offer "Install as app" and the installed window has no icon.
// Each entry is an exact filename, so no page route can slip through: the
// icon pattern only matches .png files whose name begins with "icon-".
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|apple-icon\\.png|icon-[a-z0-9-]+\\.png|wahome-logo\\.png).*)",
  ],
};
