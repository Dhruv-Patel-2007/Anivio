import type { MetadataRoute } from "next";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = (
    process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");
  const groups = await q("select slug from communities");
  return [
    "",
    "/season",
    "/top",
    "/communities",
    "/feed",
    "/about",
    "/guidelines",
    "/terms",
    "/privacy",
    ...groups.map((c) => "/c/" + c.slug),
  ].map((path) => ({ url: origin + path }));
}
