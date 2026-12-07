import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lectores de PDF y Word: se cargan tal cual desde node_modules en el servidor (no se empaquetan).
  serverExternalPackages: ["unpdf", "mammoth"],
};

export default nextConfig;
