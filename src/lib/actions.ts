"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStaffFirestore } from "./staff-firestore";
import { requirePermission } from "./staff-auth";
import { isApplicantStatus, isScholarStatus } from "./statuses";
import { getSettings } from "./db";
import { privateFileUrl, uploadStaffFile, uploadStaffPhoto, deleteStaffFile, deleteStaffPhoto } from "./staff-storage";
import { computeScore } from "./scoring";
import { parseKjseaGrades } from "./kjsea";
import { CLEAR_APPLICANTS_CONFIRMATION } from "./confirmations";
import { isPhotoObjectPath } from "./photo-variants";
import type { ApplicantStatus, AppSettings, ChildStatus, StoredAcademicMerit, CharacterLeadership, ScholarStatus, BeneficiaryStatus, FormDocumentFolder } from "@/types";

/**
 * Stores a profile photo and the 128px and 600px thumbnails the lists and
 * detail pages read. The record keeps pointing at the original.
 */
async function uploadProfilePhoto(file: File): Promise<string | null> {
  const path = await uploadStaffPhoto(file);
  return privateFileUrl(path);
}

/**
 * Reads a form field that carries JSON, returning `null` rather than throwing.
 *
 * The KJSEA grades are a map, and a form field is a string, so they travel as
 * JSON. A malformed value is treated as "no grades", which the scoring already
 * knows how to handle, rather than failing the whole save.
 */
function readJsonField(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string" || value === "") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function parseApplicantFormData(fd: FormData) {
  const childStatus = String(fd.get("childStatus") ?? "") as ChildStatus;
  const academicMerit = String(fd.get("academicMerit") ?? "") as StoredAcademicMerit;
  // A form that sends no grades field at all leaves the stored map alone; one
  // that sends "{}" has really cleared it. The difference matters on an
  // update, where writing `{}` over somebody's grades would lose them.
  const gradesField = fd.get("kjseaGrades");
  const kjseaGrades = parseKjseaGrades(readJsonField(gradesField));
  const characterLeadership = String(fd.get("characterLeadership") ?? "") as CharacterLeadership;
  const hardshipChronicallyIll = fd.get("hardshipChronicallyIll") === "true";
  const hardshipDistanceToSchool = fd.get("hardshipDistanceToSchool") === "true";
  const hardshipHeavyChores = fd.get("hardshipHeavyChores") === "true";
  const hardshipNoCleanWater = fd.get("hardshipNoCleanWater") === "true";

  const totalScore = computeScore({
    childStatus,
    academicMerit,
    kjseaGrades,
    characterLeadership,
    hardshipChronicallyIll,
    hardshipDistanceToSchool,
    hardshipHeavyChores,
    hardshipNoCleanWater,
  });

  return {
    first_name: String(fd.get("firstName")),
    last_name: String(fd.get("lastName")),
    email: String(fd.get("email")),
    date_of_birth: String(fd.get("dateOfBirth")),
    nationality: String(fd.get("nationality")),
    institution: String(fd.get("institution")),
    program: String(fd.get("program")),
    year_of_study: Number(fd.get("yearOfStudy") ?? 9),
    location: String(fd.get("location") ?? ""),
    age: Number(fd.get("age") ?? 0),
    child_status: childStatus,
    academic_merit: academicMerit,
    ...(gradesField === null ? {} : { kjsea_grades: kjseaGrades }),
    character_leadership: characterLeadership,
    guardian_name: String(fd.get("guardianName") ?? ""),
    guardian_contact: String(fd.get("guardianContact") ?? ""),
    hardship_chronically_ill: hardshipChronicallyIll,
    hardship_distance_to_school: hardshipDistanceToSchool,
    hardship_heavy_chores: hardshipHeavyChores,
    hardship_no_clean_water: hardshipNoCleanWater,
    notes: String(fd.get("notes") ?? ""),
    status: String(fd.get("status") ?? "pending") as ApplicantStatus,
    total_score: totalScore,
  };
}

export async function createApplicant(
  _prevState: { error?: string } | null,
  formData: FormData
): Promise<{ error?: string }> {
  const denied = await requirePermission("applicants.create");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const payload = parseApplicantFormData(formData);

  const photoFile = formData.get("profilePhoto") as File | null;
  let profilePhotoUrl: string | null = null;
  if (photoFile && photoFile.size > 0) {
    profilePhotoUrl = await uploadProfilePhoto(photoFile);
  }

  const ref = db.collection("applicants").doc();
  await ref.set({
    ...payload,
    profile_photo_url: profilePhotoUrl,
    applied_date: new Date().toISOString().slice(0, 10),
    created_at: new Date().toISOString(),
  });

  revalidatePath("/applicants");
  revalidatePath("/");
  redirect("/applicants");
}

export async function updateApplicant(
  id: string,
  _prevState: { error?: string } | null,
  formData: FormData
): Promise<{ error?: string }> {
  const denied = await requirePermission("applicants.edit");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const payload = parseApplicantFormData(formData);

  const photoFile = formData.get("profilePhoto") as File | null;
  let profilePhotoUrl: string | null =
    (formData.get("existingPhotoUrl") as string | null) || null;
  if (photoFile && photoFile.size > 0) {
    const uploaded = await uploadProfilePhoto(photoFile);
    if (uploaded) profilePhotoUrl = uploaded;
  }

  await db.collection("applicants").doc(id).update({ ...payload, profile_photo_url: profilePhotoUrl });

  revalidatePath("/applicants");
  revalidatePath(`/applicants/${id}`);
  revalidatePath("/");
  redirect(`/applicants/${id}`);
}

export async function deleteApplicant(
  id: string
): Promise<{ error?: string }> {
  const denied = await requirePermission("applicants.delete");
  if (denied) return denied;

  const db = await getStaffFirestore();
  await db.collection("applicants").doc(id).delete();

  revalidatePath("/applicants");
  revalidatePath("/");
  return {};
}

/**
 * Deletes every applicant record and the files only they own.
 *
 * Superadmins only. The button is hidden for everyone else, and this re-checks,
 * because a server action is a public endpoint. The typed confirmation is not a
 * permission check — anyone calling this directly can type it too — it only
 * stops the single most destructive action in the app from firing by accident.
 */
export async function clearApplicants(
  confirmation: string
): Promise<{ deletedCount?: number; fileDeleteFailures?: number; error?: string }> {
  const denied = await requirePermission("applicants.purge");
  if (denied) return denied;
  if (confirmation !== CLEAR_APPLICANTS_CONFIRMATION) {
    return { error: `Type ${CLEAR_APPLICANTS_CONFIRMATION} to confirm.` };
  }

  const db = await getStaffFirestore();
  const [applicantsSnapshot, scholarsSnapshot] = await Promise.all([
    db.collection("applicants").get(),
    db.collection("scholars").get(),
  ]);

  const protectedPaths = new Set<string>();
  for (const scholarDocument of scholarsSnapshot.docs) {
    const scholar = scholarDocument.data();
    for (const field of [
      "profile_photo_url",
      "guardian_id_url",
      "grade8_report_url",
      "recommendation_url",
      "term1_report_url",
      "term2_report_url",
      "term3_report_url",
    ]) {
      const url = scholar[field];
      if (typeof url === "string") {
        const path = filePathFromPrivateUrl(url);
        if (path) protectedPaths.add(path);
      }
    }
    if (Array.isArray(scholar.other_docs)) {
      for (const document of scholar.other_docs as Array<{ url?: unknown }>) {
        if (typeof document?.url === "string") {
          const path = filePathFromPrivateUrl(document.url);
          if (path) protectedPaths.add(path);
        }
      }
    }
  }

  const filePaths = new Set<string>();
  for (const applicantDocument of applicantsSnapshot.docs) {
    const applicant = applicantDocument.data();
    for (const field of [
      "profile_photo_url",
      "guardian_id_url",
      "grade8_report_url",
      "recommendation_url",
    ]) {
      const url = applicant[field];
      if (typeof url === "string") {
        const path = filePathFromPrivateUrl(url);
        if (path) filePaths.add(path);
      }
    }
    if (Array.isArray(applicant.other_docs)) {
      for (const document of applicant.other_docs as Array<{ url?: unknown }>) {
        if (typeof document?.url === "string") {
          const path = filePathFromPrivateUrl(document.url);
          if (path) filePaths.add(path);
        }
      }
    }
  }

  let fileDeleteFailures = 0;
  for (const path of filePaths) {
    if (protectedPaths.has(path)) continue;
    try {
      // Photos take their thumbnails with them.
      await (isPhotoObjectPath(path) ? deleteStaffPhoto(path) : deleteStaffFile(path));
    } catch {
      fileDeleteFailures += 1;
    }
  }

  try {
    for (const applicantDocument of applicantsSnapshot.docs) {
      await db.collection("applicants").doc(applicantDocument.id).delete();
    }
  } catch (error) {
    revalidatePath("/applicants");
    revalidatePath("/resources");
    revalidatePath("/");
    return { error: error instanceof Error ? error.message : "Could not clear all applicant records." };
  }

  revalidatePath("/applicants");
  revalidatePath("/resources");
  revalidatePath("/");
  return { deletedCount: applicantsSnapshot.docs.length, fileDeleteFailures };
}

export async function updateApplicantStatus(
  id: string,
  status: ApplicantStatus
): Promise<{ error?: string }> {
  const denied = await requirePermission("applicants.status");
  if (denied) return denied;

  // Checked here as well as in `bulkUpdateApplicantStatus`: this action used to
  // write whatever string it was handed, which could leave an applicant in a
  // status no filter, badge or count understands.
  if (!isApplicantStatus(status)) return { error: "That status is not allowed." };

  const db = await getStaffFirestore();
  await db.collection("applicants").doc(id).update({ status });
  revalidatePath("/applicants");
  revalidatePath(`/applicants/${id}`);
  revalidatePath("/");
  return {};
}

// ─── Applicant Documents ─────────────────────────────────────────────────────

type ApplicantDocType = "guardian_id" | "grade8_report" | "recommendation";

const DOC_TYPE_COL: Record<ApplicantDocType, string> = {
  guardian_id: "guardian_id_url",
  grade8_report: "grade8_report_url",
  recommendation: "recommendation_url",
};

function filePathFromPrivateUrl(url: string) {
  try {
    return new URL(url, "http://localhost").searchParams.get("path") ?? "";
  } catch {
    return "";
  }
}

export async function uploadApplicantDocument(
  applicantId: string,
  docType: ApplicantDocType,
  formData: FormData
): Promise<{ url?: string; error?: string }> {
  const denied = await requirePermission("documents.upload");
  if (denied) return denied;

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { error: "No file provided" };

  const path = await uploadStaffFile(file, "docs");
  const url = privateFileUrl(path);
  const col = DOC_TYPE_COL[docType];
  const db = await getStaffFirestore();
  const applicantRef = db.collection("applicants").doc(applicantId);
  const existing = await applicantRef.get();
  if (!existing.exists) return { error: "Applicant not found." };
  const oldUrl = String(existing.get(col) ?? "");
  await applicantRef.update({ [col]: url });
  const oldPath = filePathFromPrivateUrl(oldUrl);
  if (oldPath) await deleteStaffFile(oldPath);

  revalidatePath(`/applicants/${applicantId}`);
  return { url };
}

export async function addApplicantOtherDoc(
  applicantId: string,
  formData: FormData
): Promise<{ doc?: { name: string; url: string }; error?: string }> {
  const denied = await requirePermission("documents.upload");
  if (denied) return denied;

  const file = formData.get("file") as File | null;
  const name = String(formData.get("name") ?? "").trim();
  if (!file || file.size === 0) return { error: "No file provided" };
  if (!name) return { error: "Document name is required" };

  const path = await uploadStaffFile(file, "docs");
  const url = privateFileUrl(path);
  const db = await getStaffFirestore();
  const ref = db.collection("applicants").doc(applicantId);
  const snapshot = await ref.get();
  if (!snapshot.exists) return { error: "Applicant not found." };
  const existing = (snapshot.get("other_docs") as Array<{ name: string; url: string }> | null) ?? [];
  await ref.update({ other_docs: [...existing, { name, url }] });

  revalidatePath(`/applicants/${applicantId}`);
  return { doc: { name, url } };
}

export async function removeApplicantOtherDoc(
  applicantId: string,
  url: string
): Promise<{ error?: string }> {
  const denied = await requirePermission("documents.delete");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const ref = db.collection("applicants").doc(applicantId);
  const snapshot = await ref.get();
  if (!snapshot.exists) return { error: "Applicant not found." };
  const existing = (snapshot.get("other_docs") as Array<{ name: string; url: string }> | null) ?? [];
  await ref.update({ other_docs: existing.filter((document) => document.url !== url) });
  const path = filePathFromPrivateUrl(url);
  if (path) await deleteStaffFile(path);

  revalidatePath(`/applicants/${applicantId}`);
  return {};
}

// ─── Scholars ────────────────────────────────────────────────────────────────

export async function addSelectedApplicantToScholars(
  applicantId: string
): Promise<{ scholarId?: string; error?: string }> {
  const denied = await requirePermission("applicants.promote");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const applicantRef = db.collection("applicants").doc(applicantId);
  const scholarRef = db.collection("scholars").doc(`applicant-${applicantId}`);
  const applicantSnapshot = await applicantRef.get();
  if (!applicantSnapshot.exists) return { error: "Applicant not found." };
  const applicant = applicantSnapshot.data();
  if (applicant.status !== "selected") {
    return { error: "Only selected applicants can be added as scholars." };
  }

  const scholarSnapshot = await scholarRef.get();
  if (!scholarSnapshot.exists) {
    await scholarRef.set({
      first_name: applicant.first_name ?? "",
      last_name: applicant.last_name ?? "",
      profile_photo_url: applicant.profile_photo_url ?? null,
      school: applicant.institution ?? "",
      grade: Number(applicant.year_of_study) || 9,
      location: applicant.location ?? "",
      guardian_name: applicant.guardian_name ?? "",
      guardian_contact: applicant.guardian_contact ?? "",
      year_joined: new Date().getFullYear(),
      notes: applicant.notes ?? "",
      status: "active",
      source_applicant_id: applicantId,
      guardian_id_url: applicant.guardian_id_url ?? null,
      grade8_report_url: applicant.grade8_report_url ?? null,
      recommendation_url: applicant.recommendation_url ?? null,
      other_docs: Array.isArray(applicant.other_docs) ? applicant.other_docs : [],
      /*
       * The academic record travels with the learner.
       *
       * It used not to: promotion copied the name, the school, the guardian
       * and the documents, and left the KJSEA grades and the score behind on
       * the applicant record -- which is deleted the first time somebody
       * clears applicants. A scholar's result sheet is the reason they were
       * chosen, and it should still be readable on their page years later.
       * Nothing here edits it; the scholar forms do not touch these fields.
       */
      kjsea_grades: applicant.kjsea_grades ?? {},
      academic_merit: applicant.academic_merit ?? "",
      total_score: Number(applicant.total_score) || 0,
      created_at: new Date().toISOString(),
    });
  }
  const result = { scholarId: scholarRef.id };

  if (result.scholarId) {
    revalidatePath("/scholars");
    revalidatePath(`/scholars/${result.scholarId}`);
    revalidatePath(`/applicants/${applicantId}`);
  }
  return result;
}

function parseScholarFormData(fd: FormData) {
  return {
    first_name: String(fd.get("firstName") ?? ""),
    last_name: String(fd.get("lastName") ?? ""),
    school: String(fd.get("school") ?? ""),
    grade: Number(fd.get("grade") ?? 10),
    location: String(fd.get("location") ?? ""),
    guardian_name: String(fd.get("guardianName") ?? ""),
    guardian_contact: String(fd.get("guardianContact") ?? ""),
    year_joined: Number(fd.get("yearJoined") ?? new Date().getFullYear()),
    notes: String(fd.get("notes") ?? ""),
    status: String(fd.get("status") ?? "active") as ScholarStatus,
  };
}

export async function createScholar(
  _prevState: { error?: string } | null,
  formData: FormData
): Promise<{ error?: string }> {
  const denied = await requirePermission("scholars.create");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const payload = parseScholarFormData(formData);
  const photoFile = formData.get("profilePhoto") as File | null;
  let profile_photo_url: string | null = null;
  if (photoFile && photoFile.size > 0) profile_photo_url = await uploadProfilePhoto(photoFile);
  const ref = db.collection("scholars").doc();
  await ref.set({ ...payload, profile_photo_url, created_at: new Date().toISOString() });
  revalidatePath("/scholars");
  redirect("/scholars");
}

export async function updateScholar(
  id: string,
  _prevState: { error?: string } | null,
  formData: FormData
): Promise<{ error?: string }> {
  const denied = await requirePermission("scholars.edit");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const payload = parseScholarFormData(formData);
  const photoFile = formData.get("profilePhoto") as File | null;
  let profile_photo_url: string | null = (formData.get("existingPhotoUrl") as string | null) || null;
  if (photoFile && photoFile.size > 0) {
    const uploaded = await uploadProfilePhoto(photoFile);
    if (uploaded) profile_photo_url = uploaded;
  }
  await db.collection("scholars").doc(id).update({ ...payload, profile_photo_url });
  revalidatePath("/scholars");
  revalidatePath(`/scholars/${id}`);
  redirect(`/scholars/${id}`);
}

export async function deleteScholar(id: string): Promise<{ error?: string }> {
  const denied = await requirePermission("scholars.delete");
  if (denied) return denied;

  const db = await getStaffFirestore();
  await db.collection("scholars").doc(id).delete();
  revalidatePath("/scholars");
  return {};
}

export async function updateScholarProgramStatus(
  id: string,
  status: ScholarStatus
): Promise<{ error?: string; beneficiaryId?: string }> {
  // Every status change is an edit to the scholar record, so `scholars.edit`
  // is the floor.
  const denied = await requirePermission("scholars.edit");
  if (denied) return denied;

  if (!isScholarStatus(status)) return { error: "Invalid scholar status." };

  // Archiving copies the scholar into past beneficiaries and then deletes the
  // scholar record, so it is a delete wearing a status change's clothes and
  // needs the second permission on top. The other statuses are ordinary field
  // updates any member of staff may make.
  if (status === "archived") {
    const deniedArchive = await requirePermission("scholars.archive");
    if (deniedArchive) return deniedArchive;
  }

  const db = await getStaffFirestore();
  const ref = db.collection("scholars").doc(id);
  const snapshot = await ref.get();
  if (!snapshot.exists) return { error: "Scholar not found." };

  if (status === "archived") {
    const scholar = snapshot.data();
    const beneficiaryRef = db.collection("past_beneficiaries").doc(`scholar-${id}`);
    const existingBeneficiary = await beneficiaryRef.get();
    if (!existingBeneficiary.exists) {
      const archivedAt = new Date().toISOString();
      await beneficiaryRef.set({
        first_name: scholar.first_name ?? "",
        last_name: scholar.last_name ?? "",
        profile_photo_url: scholar.profile_photo_url ?? null,
        high_school: scholar.school ?? "",
        year_graduated: new Date().getFullYear(),
        current_status: "other",
        institution: "",
        field_of_study: "",
        location: scholar.location ?? "",
        notes: scholar.notes ?? "",
        created_at: archivedAt,
        source_scholar_id: id,
        grade_at_graduation: Number(scholar.grade) || null,
        year_joined: Number(scholar.year_joined) || null,
        guardian_name: scholar.guardian_name ?? "",
        guardian_contact: scholar.guardian_contact ?? "",
        guardian_id_url: scholar.guardian_id_url ?? null,
        grade8_report_url: scholar.grade8_report_url ?? null,
        recommendation_url: scholar.recommendation_url ?? null,
        other_docs: Array.isArray(scholar.other_docs) ? scholar.other_docs : [],
        term1_report_url: scholar.term1_report_url ?? null,
        term2_report_url: scholar.term2_report_url ?? null,
        term3_report_url: scholar.term3_report_url ?? null,
        activity_log: Array.isArray(scholar.activity_log) ? scholar.activity_log : [],
        // Carried on, for the same reason it was carried onto the scholar:
        // archiving deletes the scholar record, so anything not copied here
        // is gone.
        kjsea_grades: scholar.kjsea_grades ?? {},
        academic_merit: scholar.academic_merit ?? "",
        total_score: Number(scholar.total_score) || 0,
      });
    }
    await ref.delete();
    revalidatePath("/scholars");
    revalidatePath(`/scholars/${id}`);
    revalidatePath("/past-beneficiaries");
    revalidatePath(`/past-beneficiaries/${beneficiaryRef.id}`);
    revalidatePath("/");
    revalidatePath("/resources");
    return { beneficiaryId: beneficiaryRef.id };
  }

  await ref.update({ status });
  revalidatePath("/scholars");
  revalidatePath(`/scholars/${id}`);
  revalidatePath("/");
  revalidatePath("/resources");
  return {};
}

export async function uploadScholarReportCard(
  scholarId: string,
  term: 1 | 2 | 3,
  formData: FormData
): Promise<{ url?: string; error?: string }> {
  const denied = await requirePermission("documents.upload");
  if (denied) return denied;

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { error: "No file provided" };

  const path = await uploadStaffFile(file, "reports");
  const url = privateFileUrl(path);
  const db = await getStaffFirestore();
  const col = `term${term}_report_url`;
  await db.collection("scholars").doc(scholarId).update({ [col]: url });

  revalidatePath(`/scholars/${scholarId}`);
  revalidatePath("/resources");
  return { url };
}

type ScholarApplicationDocType = "guardian_id" | "grade8_report" | "recommendation";

const SCHOLAR_APPLICATION_DOC_COLUMNS: Record<ScholarApplicationDocType, string> = {
  guardian_id: "guardian_id_url",
  grade8_report: "grade8_report_url",
  recommendation: "recommendation_url",
};

export async function uploadScholarApplicationDocument(
  scholarId: string,
  docType: ScholarApplicationDocType,
  formData: FormData
): Promise<{ url?: string; error?: string }> {
  const denied = await requirePermission("documents.upload");
  if (denied) return denied;

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { error: "No file provided." };
  if (!Object.hasOwn(SCHOLAR_APPLICATION_DOC_COLUMNS, docType)) return { error: "Invalid document type." };

  const db = await getStaffFirestore();
  const scholarRef = db.collection("scholars").doc(scholarId);
  const scholarSnapshot = await scholarRef.get();
  if (!scholarSnapshot.exists) return { error: "Scholar not found." };

  const path = await uploadStaffFile(file, "docs");
  const url = privateFileUrl(path);
  await scholarRef.update({ [SCHOLAR_APPLICATION_DOC_COLUMNS[docType]]: url });
  revalidatePath(`/scholars/${scholarId}`);
  revalidatePath("/resources");
  return { url };
}

export async function addScholarOtherDocument(
  scholarId: string,
  formData: FormData
): Promise<{ doc?: { name: string; url: string }; error?: string }> {
  const denied = await requirePermission("documents.upload");
  if (denied) return denied;

  const file = formData.get("file") as File | null;
  const name = String(formData.get("name") ?? "").trim();
  if (!file || file.size === 0) return { error: "No file provided." };
  if (!name) return { error: "Document name is required." };

  const db = await getStaffFirestore();
  const scholarRef = db.collection("scholars").doc(scholarId);
  const snapshot = await scholarRef.get();
  if (!snapshot.exists) return { error: "Scholar not found." };

  const path = await uploadStaffFile(file, "docs");
  const doc = { name, url: privateFileUrl(path) };
  const existing = (snapshot.get("other_docs") as Array<{ name: string; url: string }> | null) ?? [];
  await scholarRef.update({ other_docs: [...existing, doc] });
  revalidatePath(`/scholars/${scholarId}`);
  revalidatePath("/resources");
  return { doc };
}

export async function removeScholarOtherDocument(
  scholarId: string,
  url: string
): Promise<{ error?: string }> {
  const denied = await requirePermission("documents.delete");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const scholarRef = db.collection("scholars").doc(scholarId);
  const snapshot = await scholarRef.get();
  if (!snapshot.exists) return { error: "Scholar not found." };

  const existing = (snapshot.get("other_docs") as Array<{ name: string; url: string }> | null) ?? [];
  await scholarRef.update({ other_docs: existing.filter((document) => document.url !== url) });
  revalidatePath(`/scholars/${scholarId}`);
  revalidatePath("/resources");
  return {};
}

export async function addScholarActivityNote(
  scholarId: string,
  subject: string,
  note: string
): Promise<{ entry?: { subject: string; note: string; createdAt: string }; error?: string }> {
  const denied = await requirePermission("scholars.edit");
  if (denied) return denied;

  const trimmedSubject = subject.trim();
  const trimmedNote = note.trim();
  if (!trimmedSubject) return { error: "Enter a subject first." };
  if (trimmedSubject.length > 100) return { error: "Subjects must be 100 characters or fewer." };
  if (!trimmedNote) return { error: "Enter a note first." };
  if (trimmedNote.length > 500) return { error: "Notes must be 500 characters or fewer." };

  const db = await getStaffFirestore();
  const ref = db.collection("scholars").doc(scholarId);
  const snapshot = await ref.get();
  if (!snapshot.exists) return { error: "Scholar not found." };

  const createdAt = new Date().toISOString();
  const entry = { subject: trimmedSubject, note: trimmedNote, createdAt };
  const activityLog = (snapshot.get("activity_log") as Array<{ subject?: string; note: string; createdAt: string }> | null) ?? [];
  await ref.update({ activity_log: [...activityLog, entry] });
  revalidatePath(`/scholars/${scholarId}`);
  return { entry };
}

// ─── Past Beneficiaries ───────────────────────────────────────────────────────

function parseBeneficiaryFormData(fd: FormData) {
  return {
    first_name: String(fd.get("firstName") ?? ""),
    last_name: String(fd.get("lastName") ?? ""),
    high_school: String(fd.get("highSchool") ?? ""),
    year_graduated: Number(fd.get("yearGraduated") ?? 0),
    current_status: String(fd.get("currentStatus") ?? "university") as BeneficiaryStatus,
    institution: String(fd.get("institution") ?? ""),
    field_of_study: String(fd.get("fieldOfStudy") ?? ""),
    location: String(fd.get("location") ?? ""),
    notes: String(fd.get("notes") ?? ""),
  };
}

export async function createPastBeneficiary(
  _prevState: { error?: string } | null,
  formData: FormData
): Promise<{ error?: string }> {
  const denied = await requirePermission("beneficiaries.create");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const payload = parseBeneficiaryFormData(formData);
  const photoFile = formData.get("profilePhoto") as File | null;
  let profile_photo_url: string | null = null;
  if (photoFile && photoFile.size > 0) profile_photo_url = await uploadProfilePhoto(photoFile);
  const ref = db.collection("past_beneficiaries").doc();
  await ref.set({ ...payload, profile_photo_url, created_at: new Date().toISOString() });
  revalidatePath("/past-beneficiaries");
  redirect("/past-beneficiaries");
}

export async function updatePastBeneficiary(
  id: string,
  _prevState: { error?: string } | null,
  formData: FormData
): Promise<{ error?: string }> {
  const denied = await requirePermission("beneficiaries.edit");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const payload = parseBeneficiaryFormData(formData);
  const photoFile = formData.get("profilePhoto") as File | null;
  let profile_photo_url: string | null = (formData.get("existingPhotoUrl") as string | null) || null;
  if (photoFile && photoFile.size > 0) {
    const uploaded = await uploadProfilePhoto(photoFile);
    if (uploaded) profile_photo_url = uploaded;
  }
  await db.collection("past_beneficiaries").doc(id).update({ ...payload, profile_photo_url });
  revalidatePath("/past-beneficiaries");
  revalidatePath(`/past-beneficiaries/${id}`);
  redirect(`/past-beneficiaries/${id}`);
}

export async function deletePastBeneficiary(id: string): Promise<{ error?: string }> {
  const denied = await requirePermission("beneficiaries.delete");
  if (denied) return denied;

  const db = await getStaffFirestore();
  await db.collection("past_beneficiaries").doc(id).delete();
  revalidatePath("/past-beneficiaries");
  return {};
}

// ─── Form Templates ───────────────────────────────────────────────────────────

export async function deleteFormTemplate(
  id: string
): Promise<{ error?: string }> {
  const denied = await requirePermission("resources.delete");
  if (denied) return denied;

  const db = await getStaffFirestore();
  await db.collection("form_templates").doc(id).delete();

  revalidatePath("/resources");
  return {};
}

const FORM_DOCUMENT_FOLDERS: FormDocumentFolder[] = [
  "scholarship_docs",
  "submissions",
  "report_cards",
  "tools",
  "resources",
  "archives",
  "other",
];

export async function uploadManagedFormFile(
  folder: FormDocumentFolder,
  name: string,
  formData: FormData
): Promise<{ file?: { id: string; folder: FormDocumentFolder; name: string; fileName: string; fileUrl: string; storagePath: string; createdAt: string }; error?: string }> {
  const denied = await requirePermission("resources.edit");
  if (denied) return denied;

  const file = formData.get("file") as File | null;
  const displayName = name.trim();
  if (!FORM_DOCUMENT_FOLDERS.includes(folder)) return { error: "Invalid folder." };
  if (!file || file.size === 0) return { error: "Choose a file to upload." };
  if (!displayName) return { error: "A file name is required." };

  const storagePath = await uploadStaffFile(file, "docs");
  const fileUrl = privateFileUrl(storagePath);
  const createdAt = new Date().toISOString();
  const db = await getStaffFirestore();
  const ref = db.collection("form_documents").doc();
  await ref.set({
    folder,
    name: displayName,
    file_name: file.name,
    file_url: fileUrl,
    storage_path: storagePath,
    created_at: createdAt,
    updated_at: createdAt,
  });
  revalidatePath("/resources");
  return { file: { id: ref.id, folder, name: displayName, fileName: file.name, fileUrl, storagePath, createdAt } };
}

export async function renameManagedFormFile(
  id: string,
  name: string
): Promise<{ name?: string; error?: string }> {
  const denied = await requirePermission("resources.edit");
  if (denied) return denied;

  const displayName = name.trim();
  if (!displayName) return { error: "A file name is required." };
  const db = await getStaffFirestore();
  const ref = db.collection("form_documents").doc(id);
  const snapshot = await ref.get();
  if (!snapshot.exists) return { error: "File not found." };
  await ref.update({ name: displayName, updated_at: new Date().toISOString() });
  revalidatePath("/resources");
  return { name: displayName };
}

export async function deleteManagedFormFile(id: string): Promise<{ error?: string }> {
  const denied = await requirePermission("resources.delete");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const ref = db.collection("form_documents").doc(id);
  const snapshot = await ref.get();
  if (!snapshot.exists) return { error: "File not found." };
  const storagePath = String(snapshot.get("storage_path") ?? "");
  if (storagePath) await deleteStaffFile(storagePath);
  await ref.delete();
  revalidatePath("/resources");
  return {};
}

// ─── Settings ─────────────────────────────────────────────────────────────────

/**
 * Writes `settings/1`: the programme dates and quota, and the four scoring
 * weights.
 *
 * Two permissions, because the document holds two things. `settings.edit`
 * covers the programme fields and is demanded of every caller. Changing a
 * weight needs `scoring.edit` on top, and only on the branch that really
 * changes one -- the weights decide who is selected, so they are not a
 * programme date. The saved weights are read back here rather than taken on
 * trust from the form: a server action is a public endpoint, so "did this
 * change a weight" is a question only the stored document can answer.
 */
export async function saveSettings(
  settings: AppSettings
): Promise<{ error?: string }> {
  const denied = await requirePermission("settings.edit");
  if (denied) return denied;

  const saved = await getSettings();
  const weightsChanged =
    settings.scoringChildStatus !== saved.scoringChildStatus ||
    settings.scoringAcademic !== saved.scoringAcademic ||
    settings.scoringCharacter !== saved.scoringCharacter ||
    settings.scoringHardship !== saved.scoringHardship;
  if (weightsChanged) {
    const deniedWeights = await requirePermission("scoring.edit");
    if (deniedWeights) return deniedWeights;
  }

  const db = await getStaffFirestore();
  const payload = {
    scholarship_year: settings.scholarshipYear,
    app_open_date: settings.appOpenDate || null,
    app_close_date: settings.appCloseDate || null,
    selection_deadline: settings.selectionDeadline || null,
    intake_quota: settings.intakeQuota,
    org_name: settings.orgName,
    org_tagline: settings.orgTagline,
    org_email: settings.orgEmail,
    org_phone: settings.orgPhone,
    scoring_child_status: settings.scoringChildStatus,
    scoring_academic: settings.scoringAcademic,
    scoring_character: settings.scoringCharacter,
    scoring_hardship: settings.scoringHardship,
  };
  await db.collection("settings").doc("1").set(payload, { merge: true });
  // Programme and scoring now live on the Applicants page.
  revalidatePath("/applicants");
  revalidatePath("/");
  return {};
}

/**
 * Rewrites `total_score` on every applicant from the weights saved in
 * `settings/1`.
 *
 * The weights are read here, never taken as an argument. They used to be a
 * parameter, so a direct caller -- and a server action is a public endpoint --
 * could re-rank every applicant with weights that were never saved, leaving no
 * record of what produced the scores on screen. Unsaved edits in the sheet are
 * therefore ignored: save first, then recompute.
 */
export async function recomputeAllScores(): Promise<{ updated: number; error?: string }> {
  const denied = await requirePermission("scoring.recompute");
  if (denied) return { updated: 0, ...denied };

  const weights = await getSettings();
  const db = await getStaffFirestore();
  const snapshot = await db.collection("applicants").get();

  type Row = {
    id: string;
    child_status: ChildStatus;
    academic_merit: StoredAcademicMerit;
    kjsea_grades?: Record<string, unknown> | null;
    character_leadership: CharacterLeadership;
    hardship_chronically_ill: boolean;
    hardship_distance_to_school: boolean;
    hardship_heavy_chores: boolean;
    hardship_no_clean_water: boolean;
  };

  const updates = snapshot.docs.map((document) => {
    const row = { ...document.data(), id: document.id } as Row;
    // The same function the forms score with, so a recompute can never
    // disagree with what a save would have written -- including the fall back
    // to the CBC level for a record with no KJSEA grades.
    const total_score = computeScore(
      {
        childStatus: row.child_status,
        academicMerit: row.academic_merit,
        kjseaGrades: parseKjseaGrades(row.kjsea_grades),
        characterLeadership: row.character_leadership,
        hardshipChronicallyIll: row.hardship_chronically_ill,
        hardshipDistanceToSchool: row.hardship_distance_to_school,
        hardshipHeavyChores: row.hardship_heavy_chores,
        hardshipNoCleanWater: row.hardship_no_clean_water,
      },
      {
        childStatus: weights.scoringChildStatus,
        academic: weights.scoringAcademic,
        character: weights.scoringCharacter,
        hardship: weights.scoringHardship,
      }
    );
    return { id: row.id, total_score };
  });

  let updated = 0;
  for (let index = 0; index < updates.length; index += 450) {
    const batch = db.batch();
    for (const update of updates.slice(index, index + 450)) {
      batch.update(db.collection("applicants").doc(update.id), { total_score: update.total_score });
    }
    await batch.commit();
    updated += Math.min(450, updates.length - index);
  }

  revalidatePath("/applicants");
  revalidatePath("/");
  return { updated };
}

// ─── CSV Export ───────────────────────────────────────────────────────────────

/** Quotes a CSV cell, doubling any quote inside it so a name with " survives. */
function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}

function csvDocument(header: string[], rows: Array<Array<string | number>>) {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

/**
 * Keeps only the records the caller asked for, so "Export selected" matches
 * what is ticked on screen. An empty or missing list means every record.
 */
function pickSelectedDocs<T extends { id: string }>(docs: readonly T[], ids?: string[]) {
  if (!ids || ids.length === 0) return docs;
  const wanted = new Set(ids);
  return docs.filter((document) => wanted.has(document.id));
}

export async function exportApplicantsCSV(ids?: string[]): Promise<{ csv?: string; error?: string }> {
  const denied = await requirePermission("records.export");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const snapshot = await db.collection("applicants").get();
  const data = pickSelectedDocs(snapshot.docs, ids)
    .map((document) => document.data())
    .sort((a, b) => Number(b.total_score ?? 0) - Number(a.total_score ?? 0));

  return {
    csv: csvDocument(
      ["Name", "Email", "Institution", "Grade", "Location", "Status", "Score", "Applied Date", "Rank"],
      data.map((r) => [
        `${r.first_name} ${r.last_name}`,
        r.email ?? "",
        r.institution ?? "",
        r.year_of_study ?? "",
        r.location ?? "",
        r.status ?? "",
        r.total_score ?? "",
        r.applied_date ?? "",
        r.rank ?? "",
      ])
    ),
  };
}

export async function exportScholarsCSV(ids?: string[]): Promise<{ csv?: string; error?: string }> {
  const denied = await requirePermission("records.export");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const snapshot = await db.collection("scholars").get();
  const data = pickSelectedDocs(snapshot.docs, ids)
    .map((document) => document.data())
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));

  return {
    csv: csvDocument(
      ["Name", "School", "Grade", "Location", "Status", "Year Joined"],
      data.map((r) => [
        `${r.first_name} ${r.last_name}`,
        r.school ?? "",
        r.grade ?? "",
        r.location ?? "",
        r.status ?? "",
        r.year_joined ?? "",
      ])
    ),
  };
}

export async function exportBeneficiariesCSV(ids?: string[]): Promise<{ csv?: string; error?: string }> {
  const denied = await requirePermission("records.export");
  if (denied) return denied;

  const db = await getStaffFirestore();
  const snapshot = await db.collection("past_beneficiaries").get();
  const data = pickSelectedDocs(snapshot.docs, ids)
    .map((document) => document.data())
    .sort((a, b) => Number(b.year_graduated ?? 0) - Number(a.year_graduated ?? 0));

  return {
    csv: csvDocument(
      ["Name", "High School", "Year Graduated", "Status", "Institution", "Field of Study", "Location"],
      data.map((r) => [
        `${r.first_name} ${r.last_name}`,
        r.high_school ?? "",
        r.year_graduated ?? "",
        r.current_status ?? "",
        r.institution ?? "",
        r.field_of_study ?? "",
        r.location ?? "",
      ])
    ),
  };
}
