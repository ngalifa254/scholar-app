"use server";

import { revalidatePath } from "next/cache";
import { getStaffFirestore } from "./staff-firestore";
import { getStaffSession } from "./staff-auth";
import { bulkDeleteRefusal, deniedMessage } from "./access";
import { isApplicantStatus, isBulkScholarStatus } from "./statuses";
import { deleteStaffFile, deleteStaffPhoto } from "./staff-storage";
import { isPhotoObjectPath } from "./photo-variants";
import type { ApplicantStatus, ScholarStatus } from "@/types";

/** Firestore takes at most 500 writes in one commit. */
const MAX_WRITES_PER_BATCH = 500;

/** Collections a bulk action may touch, and the pages to revalidate after. */
const BULK_COLLECTIONS = {
  applicants: { collection: "applicants", paths: ["/applicants", "/"] },
  scholars: { collection: "scholars", paths: ["/scholars", "/", "/resources"] },
  past_beneficiaries: { collection: "past_beneficiaries", paths: ["/past-beneficiaries"] },
} as const;

type BulkCollection = keyof typeof BULK_COLLECTIONS;

export type BulkResult = {
  succeeded: number;
  failed: number;
  /** Set when the whole action was refused, for example by a permission check. */
  error?: string;
};

/** Every field that can hold a `/api/files?path=…` URL, across all three record types. */
const FILE_URL_FIELDS = [
  "profile_photo_url",
  "guardian_id_url",
  "grade8_report_url",
  "recommendation_url",
  "term1_report_url",
  "term2_report_url",
  "term3_report_url",
] as const;

function storagePathFromPrivateUrl(url: unknown) {
  if (typeof url !== "string" || !url) return "";
  try {
    return new URL(url, "http://localhost").searchParams.get("path") ?? "";
  } catch {
    return "";
  }
}

/** The Storage paths a single record points at, photos and documents alike. */
function recordFilePaths(data: Record<string, unknown>) {
  const paths = new Set<string>();
  for (const field of FILE_URL_FIELDS) {
    const path = storagePathFromPrivateUrl(data[field]);
    if (path) paths.add(path);
  }
  if (Array.isArray(data.other_docs)) {
    for (const document of data.other_docs as Array<{ url?: unknown }>) {
      const path = storagePathFromPrivateUrl(document?.url);
      if (path) paths.add(path);
    }
  }
  return paths;
}

function uniqueIds(ids: string[]) {
  return [...new Set(ids.map((id) => String(id ?? "").trim()).filter(Boolean))];
}

function chunk<T>(items: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

type WriteTarget = { collection: string; id: string };

/**
 * Commits writes in batches of at most 500. A commit is atomic, so when a chunk
 * fails its documents are retried one at a time; that way one stale id cannot
 * take 499 good records down with it, and the counts stay exact.
 */
async function commitInBatches(
  db: Awaited<ReturnType<typeof getStaffFirestore>>,
  targets: WriteTarget[],
  write: (batch: ReturnType<typeof db.batch>, target: WriteTarget) => void,
  writeOne: (target: WriteTarget) => Promise<void>
): Promise<{ succeeded: number; failed: number }> {
  let succeeded = 0;
  let failed = 0;

  for (const group of chunk(targets, MAX_WRITES_PER_BATCH)) {
    const batch = db.batch();
    for (const target of group) write(batch, target);
    try {
      await batch.commit();
      succeeded += group.length;
    } catch (error) {
      console.error("[bulk] Batch commit failed, retrying one at a time:", error);
      for (const target of group) {
        try {
          await writeOne(target);
          succeeded += 1;
        } catch (itemError) {
          console.error(`[bulk] ${target.collection}/${target.id} failed:`, itemError);
          failed += 1;
        }
      }
    }
  }

  return { succeeded, failed };
}

async function bulkSetStatus(
  which: BulkCollection,
  ids: string[],
  status: string,
  isAllowed: (value: unknown) => boolean
): Promise<BulkResult> {
  const unique = uniqueIds(ids);
  if (unique.length === 0) return { succeeded: 0, failed: 0, error: "Nothing was selected." };

  // Triage is staff work, so `records.bulk_edit` is in staff-legacy and this
  // refuses far fewer people than the bulk delete below. It still has to be
  // asked: a read-only role holds neither, and a server action is a public
  // endpoint whatever the action bar is showing.
  const session = await getStaffSession();
  if (!session) return { succeeded: 0, failed: unique.length, error: "Sign in required." };
  if (!session.permissions.has("records.bulk_edit")) {
    return { succeeded: 0, failed: unique.length, error: deniedMessage("records.bulk_edit") };
  }

  if (!isAllowed(status)) return { succeeded: 0, failed: unique.length, error: "That status is not allowed." };

  const db = await getStaffFirestore();
  const { collection, paths } = BULK_COLLECTIONS[which];

  const result = await commitInBatches(
    db,
    unique.map((id) => ({ collection, id })),
    (batch, target) => batch.update(db.collection(target.collection).doc(target.id), { status }),
    async (target) => db.collection(target.collection).doc(target.id).update({ status })
  );

  for (const path of paths) revalidatePath(path);
  return result;
}

export async function bulkUpdateApplicantStatus(ids: string[], status: ApplicantStatus): Promise<BulkResult> {
  return bulkSetStatus("applicants", ids, status, isApplicantStatus);
}

export async function bulkUpdateScholarStatus(ids: string[], status: ScholarStatus): Promise<BulkResult> {
  // Only the three statuses the action bar offers; see BULK_SCHOLAR_STATUSES
  // for why "archived" is not one of them.
  return bulkSetStatus("scholars", ids, status, isBulkScholarStatus);
}

/**
 * Deletes records and the files they own. Superadmins only: the UI hides the
 * button, and this re-checks, because a server action is a public endpoint.
 *
 * Two permissions, not one. `records.bulk_delete` says this person may delete
 * several rows at once; the collection's own delete says they may delete from
 * it at all. `bulkDeleteRefusal` holds that pair and the reason for it.
 */
async function bulkDelete(which: BulkCollection, ids: string[]): Promise<BulkResult> {
  const unique = uniqueIds(ids);
  if (unique.length === 0) return { succeeded: 0, failed: 0, error: "Nothing was selected." };

  const session = await getStaffSession();
  if (!session) return { succeeded: 0, failed: unique.length, error: "Sign in required." };
  const refusal = bulkDeleteRefusal(session.permissions, which);
  if (refusal) return { succeeded: 0, failed: unique.length, error: refusal };

  const db = await getStaffFirestore();
  const { collection, paths } = BULK_COLLECTIONS[which];

  // Read the records first, so their files can be removed too.
  const doomed = new Map<string, Record<string, unknown>>();
  for (const id of unique) {
    const snapshot = await db.collection(collection).doc(id).get();
    if (snapshot.exists) doomed.set(id, snapshot.data());
  }

  const filePaths = new Set<string>();
  for (const data of doomed.values()) {
    for (const path of recordFilePaths(data)) filePaths.add(path);
  }

  // A photo or document can be shared with the scholar made from an applicant,
  // or the past beneficiary made from a scholar. Keep anything a surviving
  // record still points at.
  const keep = new Set<string>();
  if (filePaths.size > 0) {
    for (const other of Object.values(BULK_COLLECTIONS)) {
      const snapshot = await db.collection(other.collection).get();
      for (const document of snapshot.docs) {
        if (other.collection === collection && doomed.has(document.id)) continue;
        for (const path of recordFilePaths(document.data())) keep.add(path);
      }
    }
  }

  let fileDeleteFailures = 0;
  for (const path of filePaths) {
    if (keep.has(path)) continue;
    try {
      // Photos take their thumbnails with them.
      await (isPhotoObjectPath(path) ? deleteStaffPhoto(path) : deleteStaffFile(path));
    } catch (error) {
      console.error(`[bulk] Could not delete ${path}:`, error);
      fileDeleteFailures += 1;
    }
  }
  if (fileDeleteFailures > 0) {
    console.error(`[bulk] ${fileDeleteFailures} file(s) could not be deleted for ${collection}.`);
  }

  const result = await commitInBatches(
    db,
    unique.map((id) => ({ collection, id })),
    (batch, target) => batch.delete(db.collection(target.collection).doc(target.id)),
    async (target) => db.collection(target.collection).doc(target.id).delete()
  );

  for (const path of paths) revalidatePath(path);
  return result;
}

export async function bulkDeleteApplicants(ids: string[]): Promise<BulkResult> {
  return bulkDelete("applicants", ids);
}

export async function bulkDeleteScholars(ids: string[]): Promise<BulkResult> {
  return bulkDelete("scholars", ids);
}

export async function bulkDeletePastBeneficiaries(ids: string[]): Promise<BulkResult> {
  return bulkDelete("past_beneficiaries", ids);
}
