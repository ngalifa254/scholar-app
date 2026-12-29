import { getFormTemplates, getScholars, getApplicants, getManagedFormFiles } from "@/lib/db";
import { requireStaffSession } from "@/lib/staff-auth";
import ResourcesClient from "@/components/resources/ResourcesClient";

export const metadata = {
  title: "Resources — Student Center",
  description: "Scholarship documents, submissions, report cards and reference material.",
};

export default async function ResourcesPage() {
  // getStaffSession is cached per request, so this costs no extra read.
  const [templates, scholars, applicants, files, session] = await Promise.all([
    getFormTemplates(),
    getScholars(),
    getApplicants(),
    getManagedFormFiles(),
    requireStaffSession(),
  ]);
  return (
    <ResourcesClient
      initialForms={templates}
      scholars={scholars}
      applicants={applicants}
      initialFiles={files}
      isSuperadmin={session.role === "superadmin"}
    />
  );
}
