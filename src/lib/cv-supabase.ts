import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";

let cachedClient: SupabaseClient | null = null;

export function getCvSupabaseClient(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const url = process.env.SUPABASE_CV_URL;
  const serviceKey = process.env.SUPABASE_CV_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error("Variables SUPABASE_CV_URL / SUPABASE_CV_SERVICE_ROLE_KEY manquantes.");
  }

  cachedClient = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return cachedClient;
}

/** Offre d'emploi publiee, telle que l'affichent /offres et /offres/[id]. */
export type PublishedJobOffer = {
  id: string;
  title: string;
  company_name: string | null;
  client: string | null;
  location: string | null;
  contract_type: string | null;
  description: string | null;
  status: string | null;
  created_at: string;
};

export const JOB_OFFER_COLUMNS =
  "id,title,company_name,client,location,contract_type,description,status,created_at";

/*
 * Liste des offres publiees, gardee une minute dans le cache de donnees de Next.
 *
 * /offres lit ses filtres dans l'URL (`searchParams`) : la page est donc rendue a CHAQUE
 * visite, et son `revalidate = 60` ne s'appliquait a rien — le projet JarvisCV etait
 * interroge a chaque affichage. Le cache porte maintenant sur la donnee elle-meme.
 *
 * Une erreur est LEVEE et non renvoyee : `unstable_cache` ne garde pas un appel qui
 * echoue, la panne n'est donc pas figee une minute dans le cache.
 */
const readPublishedOffers = unstable_cache(
  async (): Promise<PublishedJobOffer[]> => {
    const { data, error } = await getCvSupabaseClient()
      .from("appels_offres")
      .select(JOB_OFFER_COLUMNS)
      .eq("status", "published")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);
    return (data ?? []) as PublishedJobOffer[];
  },
  ["cv:published-job-offers"],
  { revalidate: 60, tags: ["job-offers"] },
);

/**
 * Offres publiees, de la plus recente a la plus ancienne. `failed` distingue « aucune
 * offre » de « base injoignable » ; le detail de la panne reste dans les journaux du
 * serveur, jamais dans la page.
 */
export async function listPublishedOffers(): Promise<{
  offers: PublishedJobOffer[];
  failed: boolean;
}> {
  try {
    return { offers: await readPublishedOffers(), failed: false };
  } catch (error) {
    console.error("[offres] lecture des offres impossible :", error);
    return { offers: [], failed: true };
  }
}
