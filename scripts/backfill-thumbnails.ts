/**
 * Creates the missing WebP thumbnails for profile photos uploaded before
 * thumbnails existed. Uploads from now on write their own (see
 * `uploadStaffPhoto` in src/lib/staff-storage.ts), so this is a one-off.
 *
 *   pnpm run backfill:thumbnails            # dry run, writes nothing
 *   pnpm run backfill:thumbnails -- --apply # writes the thumbnails
 *
 * Reads the profile photo of every applicant, scholar and past beneficiary,
 * works out which of the thumbnail widths are missing for it, and resizes the
 * original to fill the gaps. It never deletes, never overwrites a thumbnail
 * that is already there, and never touches a Firestore document: the records
 * keep pointing at the original, and `GET /api/files` resolves the thumbnails
 * by convention.
 */

import { loadEnvConfig } from "@next/env";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import sharp from "sharp";

import {
  PHOTO_THUMBNAIL_WIDTHS,
  isPhotoObjectPath,
  thumbnailObjectPath,
} from "../src/lib/photo-variants";

loadEnvConfig(process.cwd());

const APPLY = process.argv.includes("--apply");
const COLLECTIONS = ["applicants", "scholars", "past_beneficiaries"] as const;

function initialise() {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) throw new Error("Set FIREBASE_SERVICE_ACCOUNT_JSON before running the backfill.");
  const serviceAccount = JSON.parse(serviceAccountJson) as {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };
  if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error("Firebase service account JSON is missing required fields.");
  }

  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucketName) throw new Error("Set NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET before running the backfill.");

  const app =
    getApps().find((item) => item.name === "thumbnail-backfill") ??
    initializeApp(
      {
        credential: cert({
          projectId: serviceAccount.project_id,
          clientEmail: serviceAccount.client_email,
          privateKey: serviceAccount.private_key.replace(/\\n/g, "\n"),
        }),
        projectId: serviceAccount.project_id,
        storageBucket: bucketName,
      },
      "thumbnail-backfill"
    );

  return { app, projectId: serviceAccount.project_id, bucketName };
}

/** Pulls the Storage path back out of a stored `/api/files?path=…` URL. */
function storagePathFromPrivateUrl(url: unknown) {
  if (typeof url !== "string" || !url) return "";
  try {
    return new URL(url, "http://localhost").searchParams.get("path") ?? "";
  } catch {
    return "";
  }
}

async function main() {
  const { app, projectId, bucketName } = initialise();
  const firestore = getFirestore(app);
  const bucket = getStorage(app).bucket(bucketName);

  console.log(`Project:   ${projectId}`);
  console.log(`Bucket:    ${bucketName}`);
  console.log(`Mode:      ${APPLY ? "APPLY — thumbnails will be written" : "DRY RUN — nothing will be written"}`);
  console.log(`Widths:    ${PHOTO_THUMBNAIL_WIDTHS.join(", ")}px WebP`);
  console.log("");

  // One photo can be shared by an applicant and the scholar made from them, so
  // collect paths in a set and resize each original only once.
  const photoPaths = new Set<string>();
  for (const collection of COLLECTIONS) {
    const snapshot = await firestore.collection(collection).get();
    let found = 0;
    for (const document of snapshot.docs) {
      const path = storagePathFromPrivateUrl(document.get("profile_photo_url"));
      if (path && isPhotoObjectPath(path)) {
        photoPaths.add(path);
        found += 1;
      }
    }
    console.log(`${collection}: ${snapshot.size} records, ${found} with a profile photo`);
  }

  console.log(`\n${photoPaths.size} distinct photo${photoPaths.size === 1 ? "" : "s"} to check.\n`);

  let complete = 0;
  let written = 0;
  let missingOriginal = 0;
  let failed = 0;

  for (const path of photoPaths) {
    const wanted: Array<{ width: number; thumbnailPath: string }> = [];
    for (const width of PHOTO_THUMBNAIL_WIDTHS) {
      const thumbnailPath = thumbnailObjectPath(path, width);
      if (!thumbnailPath) continue;
      const [exists] = await bucket.file(thumbnailPath).exists();
      if (!exists) wanted.push({ width, thumbnailPath });
    }

    if (wanted.length === 0) {
      complete += 1;
      continue;
    }

    const original = bucket.file(path);
    const [originalExists] = await original.exists();
    if (!originalExists) {
      console.log(`  missing original, skipped: ${path}`);
      missingOriginal += 1;
      continue;
    }

    if (!APPLY) {
      console.log(`  would write ${wanted.map((item) => `${item.width}px`).join(" + ")}: ${path}`);
      written += wanted.length;
      continue;
    }

    try {
      const [data] = await original.download();
      for (const { width, thumbnailPath } of wanted) {
        const thumbnail = await sharp(data, { failOn: "none" })
          .rotate()
          .resize(width, width, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
        await bucket.file(thumbnailPath).save(thumbnail, {
          contentType: "image/webp",
          resumable: false,
        });
        console.log(`  wrote ${width}px (${thumbnail.length} bytes): ${thumbnailPath}`);
        written += 1;
      }
    } catch (error) {
      console.log(`  FAILED ${path}: ${error instanceof Error ? error.message : String(error)}`);
      failed += 1;
    }
  }

  console.log("");
  console.log(`Already complete:        ${complete}`);
  console.log(`Thumbnails ${APPLY ? "written" : "to write"}: ${written}`);
  console.log(`Originals missing:      ${missingOriginal}`);
  console.log(`Photos that failed:     ${failed}`);
  if (!APPLY) console.log("\nDry run only. Re-run with --apply to write the thumbnails.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
