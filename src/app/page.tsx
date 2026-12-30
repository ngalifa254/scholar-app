import { getApplicants, getKpiData, getScholars } from "@/lib/db";
import { requireStaffSession } from "@/lib/staff-auth";
import DashboardClient from "@/components/dashboard/DashboardClient";

/**
 * The one page every role that gets a session can open, which is why it has no
 * `requirePageAccess` of its own -- it is where that redirect lands.
 *
 * It does not follow that everyone sees all of it. The dashboard is an
 * aggregate of the three record collections, and an aggregate is still the
 * records: counting applicants tells you how many there are, the latest
 * application date, and the names of the five waiting longest. So each half is
 * fetched only for someone who could open the list behind it, and a half that
 * is not fetched is passed as `null` rather than as zero -- a zero on a card
 * reads as "none", which would be a lie.
 */
export default async function DashboardPage() {
  const session = await requireStaffSession();
  const canViewApplicants = session.permissions.has("applicants.view");
  const canViewScholars = session.permissions.has("scholars.view");

  const [applicants, kpi, scholars] = await Promise.all([
    canViewApplicants ? getApplicants({ sortKey: "appliedDate", sortDir: "desc" }) : null,
    canViewApplicants ? getKpiData() : null,
    canViewScholars ? getScholars() : null,
  ]);

  const applications =
    applicants && kpi
      ? {
          kpi,
          selected: applicants
            .filter((applicant) => applicant.status === "selected")
            .sort((a, b) => b.totalScore - a.totalScore),
          // Longest wait first.
          pending: applicants
            .filter((applicant) => applicant.status === "pending")
            .sort((a, b) => (a.appliedDate || "9999").localeCompare(b.appliedDate || "9999")),
        }
      : null;

  return (
    <DashboardClient
      scholars={scholars}
      applications={applications}
      canAddApplicant={session.permissions.has("applicants.create")}
      canAddScholar={session.permissions.has("scholars.create")}
    />
  );
}
