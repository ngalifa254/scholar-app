import { notFound } from "next/navigation";
import { getApplicantById } from "@/lib/db";
import { requirePageAccess } from "@/lib/staff-auth";
import ApplicantDetailClient from "@/components/applicants/ApplicantDetailClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function ApplicantDetailPage({ params }: Props) {
  const { id } = await params;
  await requirePageAccess("applicants.view");
  const applicant = await getApplicantById(id);
  if (!applicant) notFound();
  return <ApplicantDetailClient applicant={applicant} />;
}
