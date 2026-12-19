import "server-only";

import { deleteStaffObject, uploadStaffObject } from "./firebase-rest";
import { requireStaffSession } from "./staff-auth";
import {
  PHOTO_THUMBNAIL_WIDTHS,
  isPhotoObjectPath,
  thumbnailObjectPath,
  thumbnailObjectPaths,
} from "./photo-variants";

export function privateFileUrl(path: string) {
  return `/api/files?path=${encodeURIComponent(path)}`;
}

export async function uploadStaffFile(file: File, folder: "photos" | "docs" | "reports") {
  await requireStaffSession();
  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const objectPath = `applicant-photos/${folder}/${crypto.randomUUID()}.${extension}`;
  const data = new Uint8Array(await file.arrayBuffer());
  await uploadStaffObject(objectPath, data, file.type || "application/octet-stream");
  return objectPath;
}

/**
 * Resizes an image to the thumbnail widths and writes each one beside the
 * original, following the convention in `photo-variants.ts`. Returns the paths
 * it wrote. Resizing a file that is not a readable image is not an error: the
 * original is already stored, and `GET /api/files` falls back to it.
 */
export async function writePhotoThumbnails(
  objectPath: string,
  data: Uint8Array
): Promise<{ written: string[]; error?: string }> {
  if (!isPhotoObjectPath(objectPath)) return { written: [] };

  // Imported here so that the browser bundle and non-photo code paths never
  // pull in sharp's native binary.
  const { default: sharp } = await import("sharp");
  const written: string[] = [];

  try {
    for (const width of PHOTO_THUMBNAIL_WIDTHS) {
      const thumbnailPath = thumbnailObjectPath(objectPath, width);
      if (!thumbnailPath) continue;
      const thumbnail = await sharp(data, { failOn: "none" })
        // Applies the EXIF orientation phone cameras record, so the thumbnail
        // is turned the same way the browser turns the original.
        .rotate()
        .resize(width, width, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      await uploadStaffObject(thumbnailPath, new Uint8Array(thumbnail), "image/webp");
      written.push(thumbnailPath);
    }
    return { written };
  } catch (error) {
    console.error(`[storage] Could not build thumbnails for ${objectPath}:`, error);
    return { written, error: error instanceof Error ? error.message : "Thumbnails failed." };
  }
}

/** Uploads a profile photo and its two thumbnails. Returns the original's path. */
export async function uploadStaffPhoto(file: File) {
  await requireStaffSession();
  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const objectPath = `applicant-photos/photos/${crypto.randomUUID()}.${extension}`;
  const data = new Uint8Array(await file.arrayBuffer());
  await uploadStaffObject(objectPath, data, file.type || "application/octet-stream");
  await writePhotoThumbnails(objectPath, data);
  return objectPath;
}

export async function deleteStaffFile(path: string) {
  await requireStaffSession();
  if (!path.startsWith("applicant-photos/")) return;
  await deleteStaffObject(path);
}

/** Deletes a profile photo together with every thumbnail made from it. */
export async function deleteStaffPhoto(path: string) {
  await requireStaffSession();
  if (!path.startsWith("applicant-photos/")) return;
  await deleteStaffObject(path);
  for (const thumbnailPath of thumbnailObjectPaths(path)) {
    // A photo from before thumbnails existed has none; deleting is a no-op.
    await deleteStaffObject(thumbnailPath).catch(() => undefined);
  }
}
