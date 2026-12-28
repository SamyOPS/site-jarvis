import { SUPPORT } from "@/features/vitrine/images";

/**
 * Reperes de referencement communs au site public.
 *
 * `SITE_URL` sert de `metadataBase` (layout racine) : les adresses relatives des
 * metadonnees (canonique, images de partage) s'y resolvent en adresses absolues.
 */
export const SITE_URL = "https://www.jarvis-connect.fr";
export const SITE_NAME = "Jarvis Connect";

/**
 * Image des apercus de partage (Open Graph, X) quand une page n'en fournit pas.
 * Photo paysage 2000x1333 (435 Ko), sous les plafonds des reseaux sociaux.
 *
 * Photo d'illustration Unsplash : le texte alternatif decrit la scene sans la
 * presenter comme les equipes de Jarvis Connect.
 */
export const DEFAULT_SHARE_IMAGE = {
  url: SUPPORT.src,
  width: 2000,
  height: 1333,
  alt: SUPPORT.alt,
};
