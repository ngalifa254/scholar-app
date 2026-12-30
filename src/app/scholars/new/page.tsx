import ScholarFormClient from "@/components/scholars/ScholarFormClient";
import { requirePageAccess } from "@/lib/staff-auth";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Add Scholar — Student Center" };

// The page fetches nothing, so nothing here consulted `admins/{uid}` before:
// the proxy's cookie check was the whole of it, and a cookie outlives a
// deleted team record by up to five days. requirePageAccess closes that, and
// turns anyone without `scholars.view` back at the same time -- see the note
// in /applicants/new for why it is the view permission and not scholars.create.
export default async function NewScholarPage() {
  await requirePageAccess("scholars.view");
  return <ScholarFormClient />;
}
