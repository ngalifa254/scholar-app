import { getFormTemplates, getScholars, getApplicants, getManagedFormFiles } from "@/lib/db";
import ResourcesClient from "@/components/resources/ResourcesClient";

export const metadata = {
  title: "Resources — Student Center",
  description: "Scholarship documents, submissions, report cards and reference material.",
};

export default async function ResourcesPage() {
  const [templates, scholars, applicants, files] = await Promise.all([
    getFormTemplates(),
    getScholars(),
    getApplicants(),
    getManagedFormFiles(),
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
