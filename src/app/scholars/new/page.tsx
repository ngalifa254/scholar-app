import ScholarFormClient from "@/components/scholars/ScholarFormClient";
import { requireStaffSession } from "@/lib/staff-auth";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Add Scholar — Student Center" };

// The page fetches nothing, so nothing here consulted `admins/{uid}` before:
// the proxy's cookie check was the whole of it, and a cookie outlives a
// deleted team record by up to five days. requireStaffSession closes that.
export default async function NewScholarPage() {
  await requireStaffSession();
  return <ScholarFormClient />;
}
