import { NextRequest, NextResponse } from "next/server";
import { openStaffObject } from "@/lib/firebase-rest";
import { requireStaffApiSession } from "@/lib/staff-auth";
import { deniedMessage } from "@/lib/access";
import { isPhotoThumbnailWidth, thumbnailObjectPath } from "@/lib/photo-variants";

export const runtime = "nodejs";

// A day. These are children's records, so the cache is `private`: the browser
// that signed in may keep a copy, and no shared cache ever may.
const MAX_AGE_SECONDS = 86_400;

export async function GET(request: NextRequest) {
  const staff = await requireStaffApiSession();
  if (!staff) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  /*
   * A session is not enough. Everything this route serves is a child's
   * record -- a profile photo, a guardian's ID, a report card -- and
   * `documents.view` is the permission that says who may look at one. The
   * route used to ask only "is this anybody at all", which meant a role that
   * is refused the Documents tab could still read every file in the bucket by
   * typing the URL, and roles exist that hold no record permission at all
   * (race-coordinator and finance are website-only).
   *
   * This is the same guard `requirePermission` applies to a server action,
   * written out because a route returns a Response rather than an
   * `{ error }`. 403, not 404: the caller is signed in and the refusal is
   * about them, not about the path.
   */
  if (!staff.permissions.has("documents.view")) {
    return NextResponse.json({ error: deniedMessage("documents.view") }, { status: 403 });
  }

  const path = request.nextUrl.searchParams.get("path");
  if (!path || path.length > 1024 || !path.startsWith("applicant-photos/")) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  // `w` asks for one of the resized copies written beside a profile photo.
  // Anything else is ignored and the original is served.
  const requestedWidth = request.nextUrl.searchParams.get("w");
  const thumbnailPath = isPhotoThumbnailWidth(requestedWidth)
    ? thumbnailObjectPath(path, Number(requestedWidth) as 128 | 600)
    : null;

  const ifNoneMatch = request.headers.get("if-none-match");

  try {
    // Prefer the thumbnail; fall back to the original when a photo predates it
    // or its resize failed.
    const object =
      (thumbnailPath ? await openStaffObject(thumbnailPath, { ifNoneMatch }) : null) ??
      (await openStaffObject(path, { ifNoneMatch }));
    if (!object) return NextResponse.json({ error: "File not found." }, { status: 404 });

    const type = object.contentType || "application/octet-stream";
    const safeType = /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(type)
      ? type
      : "application/octet-stream";

    const headers = new Headers({
      "Content-Type": safeType,
      "Content-Disposition": safeType === "application/octet-stream" ? "attachment" : "inline",
      "Cache-Control": `private, max-age=${MAX_AGE_SECONDS}`,
      "X-Content-Type-Options": "nosniff",
      // The bytes depend on who is signed in, so a cache key must include it.
      Vary: "Cookie",
    });
    if (object.etag) headers.set("ETag", object.etag);

    // Cloud Storage says the copy the browser holds is still current.
    if (object.status === 304) return new NextResponse(null, { status: 304, headers });

    return new NextResponse(object.body, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }
}
