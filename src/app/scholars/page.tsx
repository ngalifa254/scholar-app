import { getScholars } from "@/lib/db";
import { requireStaffSession } from "@/lib/staff-auth";
import ScholarsClient from "@/components/scholars/ScholarsClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Scholars — Student Center",
  description: "Current scholarship beneficiaries in Grades 10–12",
};

export default async function ScholarsPage() {
  const [scholars, session] = await Promise.all([getScholars(), requireStaffSession()]);
  return <ScholarsClient initialScholars={scholars} canBulkDelete={session.role === "superadmin"} />;
}
