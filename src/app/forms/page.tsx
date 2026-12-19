import { redirect } from "next/navigation";

/** Forms was renamed to Resources. Kept so an old bookmark still works. */
export default function FormsPage() {
  redirect("/resources");
}
