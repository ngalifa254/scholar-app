import { ArrowUpRight, Users } from "lucide-react";
import { requirePageAccess } from "@/lib/staff-auth";

export const metadata = {
  title: "Team & roles — Student Center",
  description: "Where to add, remove and re-role the people who can sign in.",
};

// The dashboard's Settings is a view inside the app rather than a route of its
// own, so this points at the dashboard and names the two steps from there.
const DASHBOARD_URL = "https://wahomefoundation.com/admin";

/**
 * A signpost, not a screen.
 *
 * Student Center used to carry its own copy of the team list, writing to the
 * shared `admins` collection through two server actions of its own. The
 * website dashboard has the same list under Settings -> Team & roles, and that
 * one also shows what each role may do and keeps the log of every change to
 * either -- so two screens were editing one collection, and only one of them
 * recorded it. This page gives up the duplicate and sends people there.
 *
 * Still behind `team.manage`: pointing someone at a screen they would be
 * refused is worse than not offering it, and the avatar menu hides the entry
 * on the same permission.
 */
export default async function TeamPage() {
  await requirePageAccess("team.manage");

  return (
    <main className="flex-1 space-y-6 p-6 lg:p-8 max-w-2xl">
      <div>
        <h1 className="text-3xl font-bold">Team &amp; roles</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Managed from the website admin dashboard.
        </p>
      </div>

      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex items-start gap-3">
          <Users aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="space-y-3 text-sm">
            <p>
              Student Center and the website dashboard share one team list, so there is one
              place to edit it: the dashboard, under{" "}
              <strong className="font-semibold">Settings &rarr; Team &amp; roles</strong>, reached
              from the account menu. Adding someone there lets them sign in here too.
            </p>
            <p className="text-muted-foreground">
              That screen also shows what each role may do and the log of every change to the
              team or to a role, which this page never kept.
            </p>
            <a
              href={DASHBOARD_URL}
              className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm"
            >
              Open the admin dashboard
              <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
