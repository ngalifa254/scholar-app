import { getPastBeneficiaries } from "@/lib/db";
import { requireStaffSession } from "@/lib/staff-auth";
import BeneficiariesClient from "@/components/past-beneficiaries/BeneficiariesClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Past Beneficiaries — Student Center",
  description: "Scholarship graduates now in university or a career",
};

export default async function PastBeneficiariesPage() {
  const [beneficiaries, session] = await Promise.all([
    getPastBeneficiaries(),
    requireStaffSession(),
  ]);
  return (
    <BeneficiariesClient
      initialBeneficiaries={beneficiaries}
      canBulkDelete={session.role === "superadmin"}
    />
  );
}
