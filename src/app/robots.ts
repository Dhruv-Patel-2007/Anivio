import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const origin = (
    process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/auth/",
        "/mod",
        "/me/",
        "/notifications",
        "/problem",
        "/search",
        "/u/*/watchlist",
        "/c/*/submit",
      ],
    },
    sitemap: origin + "/sitemap.xml",
  };
}
