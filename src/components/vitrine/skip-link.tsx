/**
 * Lien d'evitement « Aller au contenu » : premier arret de la tabulation, invisible tant
 * qu'il n'a pas le focus. Il saute la barre du haut (logo, contact, connexion, burger)
 * et mene au premier bloc de contenu de la page, qui porte `id={SKIP_TARGET_ID}`.
 *
 * Un simple <a> et non un <Link> : c'est une ancre de la page courante, le navigateur
 * deplace lui-meme le point de depart de la tabulation sur la cible.
 */
export const SKIP_TARGET_ID = "contenu";

export function SkipLink() {
  return (
    <a
      href={`#${SKIP_TARGET_ID}`}
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-zinc-900 focus:px-6 focus:py-3 focus:text-sm focus:font-semibold focus:text-white focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-zinc-900"
    >
      Aller au contenu
    </a>
  );
}
