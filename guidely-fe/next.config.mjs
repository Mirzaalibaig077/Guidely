/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emit a self-contained server bundle at .next/standalone. Keeps the
  // production Docker image small and boots faster. Works with dynamic
  // routes, SSR, and route handlers.
  output: "standalone",

  images: {
    remotePatterns: [
      // Local dev backend
      {
        protocol: "http",
        hostname: "localhost",
        port: "8000",
        pathname: "/uploads/**",
      },
      // Production: same-origin. Backend media is served under /uploads/*
      // and /static/* via the host nginx reverse proxy.
      {
        protocol: "https",
        hostname: process.env.NEXT_PUBLIC_IMAGE_HOST ?? "api.gui.daticsai.com",
        pathname: "/uploads/**",
      },
      {
        protocol: "https",
        hostname: process.env.NEXT_PUBLIC_IMAGE_HOST ?? "api.gui.daticsai.com",
        pathname: "/static/**",
      },
      // If media is served directly from S3, uncomment and set the bucket host:
      // {
      //   protocol: "https",
      //   hostname: "your-bucket-name.s3.amazonaws.com",
      //   pathname: "/**",
      // },
    ],
  },

  /**
   * Security headers.
   *
   * The app shell (dashboard, editor) is locked to SAMEORIGIN so it can't be
   * iframed by third parties. The public /demo/[token] player intentionally
   * allows framing so demos can be embedded on customer sites — swap the
   * `*` in frame-ancestors for an allowlist to restrict which origins can
   * embed.
   */
  async headers() {
    return [
      {
        source: "/((?!demo/).*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/demo/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
    ];
  },
};

export default nextConfig;
