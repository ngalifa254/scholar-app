/**
 * Naming convention for the resized copies of a profile photo.
 *
 * Every uploaded profile photo keeps its original object, and gains two WebP
 * thumbnails stored beside it:
 *
 *   applicant-photos/photos/<id>.jpg        the original, kept for download
 *   applicant-photos/photos/<id>_128.webp   lists, cards and avatars
 *   applicant-photos/photos/<id>_600.webp   detail pages and the dashboard band
 *
 * Records keep storing the original's `/api/files?path=…` URL. A caller asks
 * for a size by adding `&w=128` or `&w=600`, and `GET /api/files` resolves the
 * thumbnail, falling back to the original when the thumbnail is missing. That
 * keeps the stored data unchanged and lets photos uploaded before thumbnails
 * existed keep working until the backfill script has run over them.
 *
 * Shared by server and browser code, so it must stay free of server imports.
 */

import { withBasePath } from "./base-path";

export const PHOTO_THUMBNAIL_WIDTHS = [128, 600] as const;

export type PhotoThumbnailWidth = (typeof PHOTO_THUMBNAIL_WIDTHS)[number];

export const PHOTO_OBJECT_PREFIX = "applicant-photos/photos/";

export function isPhotoThumbnailWidth(value: unknown): value is PhotoThumbnailWidth {
  return PHOTO_THUMBNAIL_WIDTHS.includes(Number(value) as PhotoThumbnailWidth);
}

/** True for objects that uploads put thumbnails beside. */
export function isPhotoObjectPath(path: string) {
  return path.startsWith(PHOTO_OBJECT_PREFIX) && !isPhotoThumbnailPath(path);
}

/** True for a path this convention would have generated. */
export function isPhotoThumbnailPath(path: string) {
  return new RegExp(`_(${PHOTO_THUMBNAIL_WIDTHS.join("|")})\\.webp$`).test(path);
}

/** The thumbnail object path for a photo, or null when the path is not a photo. */
export function thumbnailObjectPath(path: string, width: PhotoThumbnailWidth) {
  if (!isPhotoObjectPath(path)) return null;
  return `${path.replace(/\.[^./]*$/, "")}_${width}.webp`;
}

/** Every thumbnail path belonging to a photo, for deleting alongside it. */
export function thumbnailObjectPaths(path: string) {
  return PHOTO_THUMBNAIL_WIDTHS.map((width) => thumbnailObjectPath(path, width)).filter(
    (value): value is string => value !== null
  );
}

/**
 * Asks `GET /api/files` for a resized copy of a stored photo URL, and moves the
 * URL under the app's base path. Returns the URL unchanged when there is no
 * photo, so callers can pass it straight on, and leaves anything that is not a
 * stored file URL -- a `blob:` preview of a newly chosen file, say -- alone.
 *
 * Records store the root-relative `/api/files?path=…`, which was correct when
 * the app was served from the root and is left exactly as it is in Firestore.
 * The base path is added here, at read time, so no stored data has to change.
 * This is the one place a photo URL is prepared for rendering: every avatar,
 * portrait and form preview goes through it.
 */
export function photoVariantUrl(url: string | undefined, width: PhotoThumbnailWidth) {
  if (!url) return url;
  if (!url.startsWith("/api/files?")) return url;
  const sized = /[?&]w=/.test(url) ? url : `${url}&w=${width}`;
  return withBasePath(sized);
}
