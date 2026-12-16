import { getApplicants } from "@/lib/db";
import ApplicantsClient from "@/components/applicants/ApplicantsClient";
import type { ApplicantStatus } from "@/types";

const STATUSES: ApplicantStatus[] = ["pending", "reviewed", "selected", "rejected"];

export default async function ApplicantsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  const [applicants, { status }] = await Promise.all([getApplicants(), searchParams]);
  const initialStatus = STATUSES.find((value) => value === status) ?? "all";
  // Keyed so that following a dashboard link always applies its filter.
  return <ApplicantsClient key={initialStatus} initialApplicants={applicants} initialStatus={initialStatus} />;
}
