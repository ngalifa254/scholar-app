import { getApplicants, getKpiData, getScholars } from "@/lib/db";
import DashboardClient from "@/components/dashboard/DashboardClient";

export default async function DashboardPage() {
  const [applicants, kpi, scholars] = await Promise.all([
    getApplicants({ sortKey: "appliedDate", sortDir: "desc" }),
    getKpiData(),
    getScholars(),
  ]);

  const selectedApplicants = applicants
    .filter((applicant) => applicant.status === "selected")
    .sort((a, b) => b.totalScore - a.totalScore);

  // Longest wait first.
  const pendingApplicants = applicants
    .filter((applicant) => applicant.status === "pending")
    .sort((a, b) => (a.appliedDate || "9999").localeCompare(b.appliedDate || "9999"));

  return (
    <DashboardClient
      scholars={scholars}
      pendingApplicants={pendingApplicants}
      selectedApplicants={selectedApplicants}
      kpi={kpi}
    />
  );
}
