import type { NextConfig } from "next";
const nextConfig: NextConfig = { output: "standalone", transpilePackages: ["br-inova-design-system"], serverExternalPackages: ["oracledb"], poweredByHeader: false };
export default nextConfig;
