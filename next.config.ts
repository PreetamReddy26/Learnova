import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // End-to-end tests build into their own directory so they never overwrite the
  // .next folder a running `npm run dev` is using (that collision corrupts it).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: {
    root: __dirname,
  },
}

export default nextConfig
