import { redirect } from "next/navigation";

/**
 * The Settings page is gone. Its parts moved out: programme dates and scoring
 * weights to the "Programme & scoring" panel on Applicants, team management to
 * /team, and export to the header of each list. Kept as a redirect so an old
 * bookmark still lands somewhere useful.
 */
export default function SettingsPage() {
  redirect("/applicants");
}
