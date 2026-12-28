// Illustrations du site. Les composants ne référencent que ces constantes,
// jamais un chemin de fichier : une nouvelle photo se déclare ici, puis se
// branche là où elle doit servir.
//
// Photos Unsplash (https://unsplash.com/license) : usage libre, commercial
// compris, sans attribution obligatoire. `source` garde l'adresse d'origine
// de chaque fichier, preuve de sa provenance. Toutes viennent de
// images.unsplash.com, qui ne sert que des photos sous licence Unsplash (les
// photos payantes « Unsplash+ » sont sur plus.unsplash.com). Téléchargées le
// 28/12/2026 en 2000 px de large.

type Illustration = {
  src: string;
  alt: string;
  source: string;
};

const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}`;

/** Grand open space de postes de travail. Expertise « Support informatique ». */
export const SUPPORT: Illustration = {
  src: "/Image/illustrations/support-open-space.jpg",
  alt: "Grand open space où des équipes travaillent sur leurs postes informatiques",
  source: unsplash("1504384308090-c894fdcc538d"),
};

/** Code sur l'écran d'un ordinateur portable. Expertise « Développement ». */
export const DEVELOPPEMENT: Illustration = {
  src: "/Image/illustrations/developpement-code.jpg",
  alt: "Code source affiché sur l'écran d'un ordinateur portable",
  source: unsplash("1555066931-4365d14bab8c"),
};

/** Cadenas sur un clavier. Expertise « Cybersécurité » et article associé. */
export const CYBERSECURITE: Illustration = {
  src: "/Image/illustrations/cybersecurite-cadenas.jpg",
  alt: "Cadenas posé sur le clavier rétroéclairé d'un ordinateur portable",
  source: unsplash("1614064641938-3bbee52942c7"),
};

/** Baies de serveurs câblées. Expertise « Infogérance & Cloud ». */
export const CLOUD: Illustration = {
  src: "/Image/illustrations/cloud-baies-serveurs.jpg",
  alt: "Baies de serveurs câblées dans un centre de données",
  source: unsplash("1558494949-ef010cbdcc31"),
};

/** Tableau de bord de supervision. Formation « Parcours support et supervision ». */
export const SUPERVISION: Illustration = {
  src: "/Image/illustrations/outillage-tableau-de-bord.jpg",
  alt: "Tableau de bord de supervision affiché sur un écran",
  source: unsplash("1551288049-bebda4e38f71"),
};

/** Table de travail vue de dessus. Formation « Ateliers outillage » et article associé. */
export const ATELIER: Illustration = {
  src: "/Image/illustrations/atelier-postes-de-travail.jpg",
  alt: "Vue de dessus d'une table de travail partagée : ordinateurs portables, casque et téléphones",
  source: unsplash("1519389950473-47ba0277781c"),
};

/** Mains qui réparent un appareil. Formation « Coaching gestes techniques ». */
export const GESTES_TECHNIQUES: Illustration = {
  src: "/Image/illustrations/gestes-techniques-reparation.jpg",
  alt: "Mains intervenant au tournevis sur la carte électronique d'un appareil ouvert",
  source: unsplash("1581092918056-0c4c3acd3789"),
};

/**
 * Ordinateur portable éclairé dans le noir. Fond de la section « Offres
 * d'emploi » : elle est noire et assombrit l'image, qui doit rester sombre.
 */
export const OFFRES: Illustration = {
  src: "/Image/illustrations/offres-ordinateur-nuit.jpg",
  alt: "Ordinateur portable entrouvert, éclairé dans l'obscurité",
  source: unsplash("1531297484001-80022131f5a1"),
};

/** Échange autour d'une table de réunion. Article sur l'infogérance. */
export const ECHANGE: Illustration = {
  src: "/Image/illustrations/echange-reunion.jpg",
  alt: "Échange autour d'une table de réunion, devant un ordinateur portable ouvert",
  source: unsplash("1517245386807-bb43f82c33c4"),
};
