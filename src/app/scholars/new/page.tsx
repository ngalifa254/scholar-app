import ScholarFormClient from "@/components/scholars/ScholarFormClient";
import { requirePageAccess } from "@/lib/staff-auth";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Add Scholar — Student Center" };

// The page fetches nothing, so nothing here consulted `admins/{uid}` before:
// the proxy's cookie check was the whole of it, and a cookie outlives a
// deleted team record by up to five days. requirePageAccess closes that, and
// turns back anyone without `scholars.create` -- the permission `createScholar`
// itself checks, so the form and its action agree.
export default async function NewScholarPage() {
  await requirePageAccess("scholars.create");
  return <ScholarFormClient />;
}
