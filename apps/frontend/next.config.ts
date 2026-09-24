import type { NextConfig } from "next";

/** Falls back to sane defaults when ALLOWED_DEV_ORIGINS isn't provided by the env file. */
function collectAllowedDevOrigins(): string[] {
  const defaults = ["localhost", "127.0.0.1", "158.255.74.198"];
  const fromEnv = (process.env.ALLOWED_DEV_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return [...new Set([...defaults, ...fromEnv])];
}

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: collectAllowedDevOrigins(),
  async rewrites() {
    const backendUrl = process.env.BACKEND_URL ?? "http://127.0.0.1:4100";
    return [
      { source: "/api/:path*", destination: `${backendUrl}/:path*` },
      { source: "/media/:path*", destination: `${backendUrl}/media/:path*` },
    ];
  },
};

export default nextConfig;
