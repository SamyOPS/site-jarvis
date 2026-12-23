import type { MetadataRoute } from "next";

import { SITE_URL } from "@/features/vitrine/seo";

/*
  Tout le site public est ouvert aux moteurs. La console, la connexion et l'API n'ont
  rien a y faire : elles sont soit protegees, soit sans contenu a indexer.
*/
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard", "/auth", "/api"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
