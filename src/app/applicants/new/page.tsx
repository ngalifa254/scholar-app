import NewApplicantWizard from "@/components/applicants/NewApplicantWizard";
import { requirePageAccess } from "@/lib/staff-auth";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "New applicant — Student Center" };

// The wizard is a client component, so this page exists to check the session on
// the server before it renders. It used to be the client component itself,
// which meant the proxy's cookie verification was the only gate: a cookie
// outlives a deleted `admins` record by up to five days, and nothing on the
// page ever asked whether the uid still had access.
//
// `applicants.create`, the permission `createApplicant` itself now checks, so
// the form and the action it submits to agree: nobody reaches a form whose
// submit would be refused.
export default async function NewApplicantPage() {
  await requirePageAccess("applicants.create");
  return <NewApplicantWizard />;
}
