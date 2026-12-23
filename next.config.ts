import type { NextConfig } from "next";
import { BASE_PATH } from "./src/lib/base-path";

const nextConfig: NextConfig = {
  // The app is served inside the Wahome Foundation website, under
  // /admin/scholarships, by a Firebase Hosting rewrite. Next prefixes its own
  // links, redirects and assets with this; see src/lib/base-path.ts for what it
  // does not prefix and where that is handled by hand.
  basePath: BASE_PATH,
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
