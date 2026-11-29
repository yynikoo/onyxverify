import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // grammY and pg are server-only; keep them out of the client bundle.
  serverExternalPackages: ["pg"],
};

export default nextConfig;
