import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
// The try-on: the same address as the API's VTO_BASE_URL (tryon.primzee.com once that domain is set up).
const vtoUrl = process.env.NEXT_PUBLIC_VTO_URL ?? "https://vto.imailcode.workers.dev";
// Images staff upload in PRIMZEE Admin: linked at the API's public address (the one the browser uses), and allowed
// at the internal one too (API_URL) in case a link was made from there.
const media = [...new Set([apiUrl, process.env.API_URL ?? apiUrl])].map((u) => new URL(u));

// A nonce-based CSP would turn off the static shell (Partial Prerendering), so this is the documented
// "without nonces" policy, locked to our own origins plus the API, CDN and try-on.
const contentSecurityPolicy = [
  "default-src 'self'",
  // Google and Apple sign-in load their own scripts and frames.
  `script-src 'self' 'unsafe-inline' ${vtoUrl} https://accounts.google.com https://appleid.cdn-apple.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://accounts.google.com",
  `img-src 'self' data: blob: https://cdn.primzee.com ${media.map((m) => m.origin).join(" ")}`,
  "font-src 'self'",
  `connect-src 'self' ${apiUrl} ${vtoUrl} https://accounts.google.com https://appleid.apple.com`,
  `frame-src ${vtoUrl} https://accounts.google.com https://appleid.apple.com`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  // Version skew: set per release (CI passes the commit). A tab still running the previous release then gets a full
  // reload on its next click, instead of asking for files that are gone and showing "This page couldn't load".
  deploymentId: process.env.DEPLOYMENT_VERSION || undefined,
  cacheComponents: true,
  partialPrefetching: true,
  output: "standalone", // small Docker image: only the files the server needs
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "cdn.primzee.com" },
      ...media.map((m) => ({
        protocol: m.protocol.slice(0, -1) as "http" | "https",
        hostname: m.hostname,
        port: m.port,
        pathname: "/media/**",
      })),
    ],
    formats: ["image/avif", "image/webp"], // AVIF at 65 looks like WebP at 75 and is half its size or less
    qualities: [65],
    deviceSizes: [640, 828, 1080, 1400], // our photos are 1000 to 1400 wide: a larger size is the same file again
    maximumDiskCacheSize: 1_000_000_000, // the server's disk is shared; the least used photos go first
    // Locally the API (and its uploads) is on localhost, which Next blocks by default; production uses the CDN.
    dangerouslyAllowLocalIP: media.some((m) => ["localhost", "127.0.0.1"].includes(m.hostname)),
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: `camera=(self "${vtoUrl}"), microphone=(), geolocation=(self)` },
        ],
      },
    ];
  },
};

export default nextConfig;
