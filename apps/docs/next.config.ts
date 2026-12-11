import type { NextConfig } from "next";
import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

const config: NextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      { source: "/docs", destination: "/docs/cc/getting-started", permanent: false },
      { source: "/docs/getting-started/:path*", destination: "/docs/cc/getting-started/:path*", permanent: true },
      { source: "/docs/turtles/:path*", destination: "/docs/cc/turtles/:path*", permanent: true },
      { source: "/docs/ui/:path*", destination: "/docs/cc/ui/:path*", permanent: true },
      { source: "/docs/peripherals/:path*", destination: "/docs/cc/peripherals/:path*", permanent: true },
      {
        source: "/docs/programs/storage-brain/admins",
        destination: "/docs/programs/storage-brain#who-can-use-it",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/docs/:path*.md",
        destination: "/llms.mdx/docs/:path*.md",
      },
      {
        source: "/docs/:path*.txt",
        destination: "/llms.mdx/docs/:path*.txt",
      },
    ];
  },
};

export default withMDX(config);
