import { getApplicants, getSettings } from "@/lib/db";
import { requireStaffSession } from "@/lib/staff-auth";
import ApplicantsClient from "@/components/applicants/ApplicantsClient";
import type { ApplicantStatus } from "@/types";

const STATUSES: ApplicantStatus[] = ["pending", "reviewed", "selected", "rejected"];

export default async function ApplicantsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  // getStaffSession is cached per request, so this costs no extra read.
  const [applicants, settings, { status }, session] = await Promise.all([
    getApplicants(),
    getSettings(),
    searchParams,
    requireStaffSession(),
  ]);
  const initialStatus = STATUSES.find((value) => value === status) ?? "all";
  // Keyed so that following a dashboard link always applies its filter.
  return (
    <ApplicantsClient
      key={initialStatus}
      initialApplicants={applicants}
      initialStatus={initialStatus}
      canBulkDelete={session.role === "superadmin"}
      settings={settings}
    />
  );
}
