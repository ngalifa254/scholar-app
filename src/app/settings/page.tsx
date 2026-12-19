import { getSettings } from "@/lib/db";
import { getTeamOverview } from "@/lib/team";
import SettingsClient from "@/components/settings/SettingsClient";

export const metadata = {
  title: "Settings — Student Center",
  description: "Manage programme settings, scoring weights, team access, and data exports.",
};

export default async function SettingsPage() {
  const [settings, team] = await Promise.all([getSettings(), getTeamOverview()]);
  return <SettingsClient initialSettings={settings} team={team} />;
}
