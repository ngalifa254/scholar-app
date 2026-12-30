import { getFormTemplates, getScholars, getApplicants, getManagedFormFiles } from "@/lib/db";
import { requirePageAccess } from "@/lib/staff-auth";
import ResourcesClient from "@/components/resources/ResourcesClient";

export const metadata = {
  title: "Resources — Student Center",
  description: "Scholarship documents, submissions, report cards and reference material.",
};

export default async function ResourcesPage() {
  // getStaffSession is cached per request, so this costs no extra read.
  const [templates, scholars, applicants, files] = await Promise.all([
    getFormTemplates(),
    getScholars(),
    getApplicants(),
    getManagedFormFiles(),
    requirePageAccess("resources.view"),
  ]);
  return (
    <ResourcesClient
      initialForms={templates}
      scholars={scholars}
      applicants={applicants}
      initialFiles={files}
    />
  );
}
