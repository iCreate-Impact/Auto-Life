import type { NextConfig } from "next";

/**
 * COOP/COEP make the page cross-origin isolated, which enables
 * SharedArrayBuffer for the render-state channel. The engine falls back to
 * transferable ArrayBuffers when isolation is unavailable.
 */
const nextConfig: NextConfig = {
  devIndicators: false,
  reactStrictMode: true,
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  transpilePackages: [
    "@auto-life/shared",
    "@auto-life/physics",
    "@auto-life/engine",
  ],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "Origin-Agent-Cluster", value: "?1" },
        ],
      },
    ];
  },
};

export default nextConfig;
