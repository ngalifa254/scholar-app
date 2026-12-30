import { getPastBeneficiaries } from "@/lib/db";
import { requirePageAccess } from "@/lib/staff-auth";
import BeneficiariesClient from "@/components/past-beneficiaries/BeneficiariesClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Past Beneficiaries — Student Center",
  description: "Scholarship graduates now in university or a career",
};

export default async function PastBeneficiariesPage() {
  const [beneficiaries] = await Promise.all([
    getPastBeneficiaries(),
    requirePageAccess("beneficiaries.view"),
  ]);
  return <BeneficiariesClient initialBeneficiaries={beneficiaries} />;
}
