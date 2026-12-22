import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = "https://www.daydaypethk.com";

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin/",
          "/api/",
          "/auth/",
          "/login",
          "/messages",
          "/merchant",
          "/preview-lock",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
