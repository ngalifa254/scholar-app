import type { MetadataRoute } from "next";
import { withBasePath } from "@/lib/base-path";

// Served at <basePath>/manifest.webmanifest. Next links it from every page
// automatically, and prefixes the basePath on that <link> tag. It does not
// prefix anything inside the body: per the manifest spec these are resolved
// against the manifest's own URL, and a root-relative path resolves against the
// origin, which under the website's /admin/scholarships mount would point at
// the website's root. So start_url and every icon src are prefixed by hand.
//
// Staff install Student Center through Chrome/Edge "Install as app", so this is
// what gives the installed window its name, icon and colours.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Wahome Foundation Student Center",
    short_name: "Student Center",
    description:
      "Wahome Foundation scholarship tool: track applicants, score them, and manage scholars and past beneficiaries.",
    start_url: withBasePath("/"),
    // Keeps the installed window inside the app's own path: a link to the rest
    // of wahomefoundation.com opens in the browser instead.
    scope: withBasePath("/"),
    display: "standalone",
    // --sidebar-bg and --primary from globals.css.
    background_color: "#EEF5E6",
    theme_color: "#17523A",
    icons: [
      { src: withBasePath("/icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: withBasePath("/icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
      // Opaque and inset to the 80% safe circle, so Android's mask cannot clip it.
      { src: withBasePath("/icon-maskable-512.png"), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
