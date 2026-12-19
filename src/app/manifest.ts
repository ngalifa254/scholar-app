import type { MetadataRoute } from "next";

// Served at /manifest.webmanifest. Next links it from every page automatically.
// Staff install Student Center through Chrome/Edge "Install as app", so this is
// what gives the installed window its name, icon and colours.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Wahome Foundation Student Center",
    short_name: "Student Center",
    description:
      "Wahome Foundation scholarship tool: track applicants, score them, and manage scholars and past beneficiaries.",
    start_url: "/",
    display: "standalone",
    // --sidebar-bg and --primary from globals.css.
    background_color: "#EEF5E6",
    theme_color: "#17523A",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // Opaque and inset to the 80% safe circle, so Android's mask cannot clip it.
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
