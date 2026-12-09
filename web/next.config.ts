import type { NextConfig } from "next";

const config: NextConfig = {
  // The shared config package ships TypeScript source.
  transpilePackages: ["@aevum-kit/aevum"],
  // Keep the floating dev badge from covering the bottom-left of the mobile UI.
  devIndicators: false,
};

export default config;
