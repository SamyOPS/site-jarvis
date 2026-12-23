import type { MetadataRoute } from "next";

import { SITE_URL } from "@/features/vitrine/seo";
import { listPublishedOffers } from "@/lib/cv-supabase";
import { NEWS_PATH, listPublishedNews } from "@/lib/news";

/*
  Regenere au plus une fois par heure : un article ou une offre publies y entrent sans
  redeploiement. Les deux lectures sont tolerantes aux pannes — une base injoignable
  donne un plan du site sans articles ou sans offres, jamais une erreur.
*/
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ articles }, { offers }] = await Promise.all([
    listPublishedNews(),
    listPublishedOffers(),
  ]);

  const pages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}${NEWS_PATH}`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/offres`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/mentions-legales`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/cgu`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/politique-de-confidentialite`, changeFrequency: "yearly", priority: 0.2 },
  ];

  const news: MetadataRoute.Sitemap = articles.map((article) => ({
    url: `${SITE_URL}${NEWS_PATH}/${article.slug}`,
    lastModified: article.published_at,
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  const jobs: MetadataRoute.Sitemap = offers.map((offer) => ({
    url: `${SITE_URL}/offres/${offer.id}`,
    lastModified: offer.created_at,
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  return [...pages, ...news, ...jobs];
}
