import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/lib/csp.mjs";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Self-contained server in .next/standalone for the Docker image.
  output: "standalone",
  // The API URL for the CSP's connect-src, inlined at build time like the client bundle's
  // NEXT_PUBLIC_API_URL. The proxy runs on the server, where NEXT_PUBLIC_* is otherwise read at
  // run time, and the Docker image sets it only while building.
  env: { CSP_API_URL: process.env.NEXT_PUBLIC_API_URL ?? "" },
  // On every response; the Content-Security-Policy itself is set per page by src/proxy.ts.
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

// `npm run build:demo` (NEXT_PUBLIC_DEMO=1): the public static demo for GitHub Pages, written to
// out/. No server, so no proxy, nonce or headers: scripts/demo-csp.mjs adds a CSP <meta> tag with
// script hashes to every page instead. See src/lib/demo.ts.
const DEMO_BASE_PATH = "/spending-category-classifier";
const demoConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  output: "export",
  basePath: DEMO_BASE_PATH,
  trailingSlash: true,
  images: { unoptimized: true },
  // Only .tsx files are routes or the proxy, which leaves out src/proxy.ts (a static export can't
  // run one).
  pageExtensions: ["tsx"],
  env: { DEMO_BASE_PATH },
  turbopack: {
    // Stand-ins with no API URL, no file upload and no corrections database.
    resolveAlias: {
      "@/lib/api": "./src/lib/api.demo.ts",
      "@/lib/labelsStore": "./src/lib/labelsStore.demo.ts",
    },
  },
};

export default process.env.NEXT_PUBLIC_DEMO === "1" ? demoConfig : nextConfig;
