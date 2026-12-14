import type { MetadataRoute } from "next";

import { PET_ENCYCLOPEDIA_CATEGORIES } from "@/lib/breeds/encyclopedia-data";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://www.daydaypethk.com"
  ).replace(/\/+$/, "");

  const now = new Date();
  const staticRoutes = [
    { path: "", priority: 1.0, changeFrequency: "daily" as const },
    { path: "/breeds", priority: 0.9, changeFrequency: "weekly" as const },
    ...PET_ENCYCLOPEDIA_CATEGORIES.map((c) => ({
      path: `/breeds/${c.key}`,
      priority: 0.85,
      changeFrequency: "weekly" as const,
    })),
    { path: "/birds", priority: 0.8, changeFrequency: "weekly" as const },
    { path: "/golden-hours", priority: 0.85, changeFrequency: "monthly" as const },
    { path: "/reunited", priority: 0.8, changeFrequency: "daily" as const },
    { path: "/services", priority: 0.85, changeFrequency: "weekly" as const },
    { path: "/adopt", priority: 0.85, changeFrequency: "daily" as const },
    { path: "/shop", priority: 0.8, changeFrequency: "daily" as const },
    { path: "/coupons", priority: 0.8, changeFrequency: "daily" as const },
    { path: "/articles", priority: 0.85, changeFrequency: "weekly" as const },
    { path: "/merchant", priority: 0.75, changeFrequency: "monthly" as const },
    { path: "/about", priority: 0.6, changeFrequency: "monthly" as const },
    { path: "/privacy", priority: 0.4, changeFrequency: "yearly" as const },
    { path: "/terms", priority: 0.4, changeFrequency: "yearly" as const },
  ];

  return staticRoutes.map((route) => ({
    url: `${baseUrl}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
