import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";
import { getAllActiveSlugs } from "@/server/queries/unit";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = publicEnv.NEXT_PUBLIC_BASE_URL;
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/motor`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8,
    },
  ];

  let slugs: string[] = [];
  try {
    slugs = await getAllActiveSlugs();
  } catch {
    slugs = [];
  }

  const unitRoutes: MetadataRoute.Sitemap = slugs.map((slug) => ({
    url: `${baseUrl}/motor/${slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  return [...staticRoutes, ...unitRoutes];
}
