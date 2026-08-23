import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Repo ini punya dua lockfile (root untuk web utama, admin/ untuk panel ini).
  // Tanpa ini Next menebak root workspace-nya folder repo dan memperingatkan tiap
  // build; jejak file yang dikumpulkan untuk output juga jadi lebih luas dari
  // yang perlu.
  outputFileTracingRoot: process.cwd(),
  images: {
    // Sama dengan next.config.ts web utama: avatar user datang dari Discord CDN
    // atau Dicebear, media dari Cloudinary/Supabase Storage.
    remotePatterns: [
      { protocol: "https", hostname: "aovrjliwjbfmwajhjwvb.supabase.co" },
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "api.dicebear.com" },
      { protocol: "https", hostname: "cdn.discordapp.com" },
    ],
  },
};

export default nextConfig;
