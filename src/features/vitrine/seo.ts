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
 * Photo paysage 2560x1707 (280 Ko), sous les plafonds des reseaux sociaux.
 */
export const DEFAULT_SHARE_IMAGE = {
  url: "/Image/techniciens_support.jpg",
  width: 2560,
  height: 1707,
  alt: "Techniciens du support informatique de Jarvis Connect devant leurs écrans",
};
