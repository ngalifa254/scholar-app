import { redirect } from "next/navigation";
import { requireStaffSession } from "@/lib/staff-auth";
import { getTeamOverview } from "@/lib/team";
import TeamSettings from "@/components/team/TeamSettings";

export const metadata = {
  title: "Team — Student Center",
  description: "Add and remove people who can use the Student Center, and set their roles.",
};

export default async function TeamPage() {
  // Checked on the server: hiding the menu entry is not access control. Staff
  // land back on the dashboard; only a superadmin gets this far.
  const session = await requireStaffSession();
  if (!session.canManageTeam) redirect("/");

  const team = await getTeamOverview();
  return (
    <main className="flex-1 space-y-6 p-6 lg:p-8 max-w-3xl">
      <div>
        <h1 className="text-3xl font-bold">Team</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          People who can sign in to the Student Center, and what they may do.
        </p>
      </div>
      <TeamSettings team={team} />
    </main>
  );
}
