import { getApplicants, getSettings } from "@/lib/db";
import { requirePageAccess } from "@/lib/staff-auth";
import ApplicantsClient from "@/components/applicants/ApplicantsClient";
import type { ApplicantStatus } from "@/types";

const STATUSES: ApplicantStatus[] = ["pending", "reviewed", "selected", "rejected"];

export default async function ApplicantsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  // getStaffSession is cached per request, so this costs no extra read.
  const [{ status }, session] = await Promise.all([
    searchParams,
    requirePageAccess("applicants.view"),
  ]);

  // The Programme & scoring sheet is the only thing on this page that shows
  // the settings, so a role without `settings.view` is not sent them. Fetching
  // them anyway and hiding the sheet would put the weights in the page's own
  // payload, which is not hiding them at all.
  const [applicants, settings] = await Promise.all([
    getApplicants(),
    session.permissions.has("settings.view") ? getSettings() : null,
  ]);

  const initialStatus = STATUSES.find((value) => value === status) ?? "all";
  // Keyed so that following a dashboard link always applies its filter.
  return (
    <ApplicantsClient
      key={initialStatus}
      initialApplicants={applicants}
      initialStatus={initialStatus}
      settings={settings}
    />
  );
}
