import BeneficiaryFormClient from "@/components/past-beneficiaries/BeneficiaryFormClient";
import { requirePageAccess } from "@/lib/staff-auth";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Add Past Beneficiary — Student Center" };

// Fetches nothing of its own, so the session and the section's view permission
// are checked here rather than left to the proxy's cookie verification. See the
// note in /scholars/new.
export default async function NewBeneficiaryPage() {
  await requirePageAccess("beneficiaries.view");
  return <BeneficiaryFormClient />;
}
