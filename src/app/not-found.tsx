import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { KICKER, PILL_PRIMARY, TEXT_LINK, TRACE } from "@/components/auth/auth-styles";
import Footer from "@/components/vitrine/footer";
import Menu from "@/components/vitrine/menu";
import { SKIP_TARGET_ID, SkipLink } from "@/components/vitrine/skip-link";
import { VITRINE_FONT_VARS } from "@/features/vitrine/fonts";

export const metadata: Metadata = {
  title: "Page introuvable",
};

/**
 * Page 404 de tout le site : adresse inconnue, ou `notFound()` d'une offre ou d'un
 * article disparus. Meme habillage que les offres d'emploi, hors du groupe (vitrine) :
 * barre du haut et pied de page de la vitrine, qui fonctionnent sans son layout.
 */
export default function NotFound() {
  return (
    <>
      {/* Geist en style direct, comme sur les offres : `font-sans` est fige sur Inter. */}
      <div
        className={`${VITRINE_FONT_VARS} min-h-dvh bg-white text-zinc-900`}
        style={{ fontFamily: "var(--font-geist-sans)" }}
      >
        <SkipLink />
        <Menu />

        <main id={SKIP_TARGET_ID} className="px-6 pb-24 pt-32 sm:px-12 sm:pb-32 sm:pt-40">
          <div className="mx-auto w-full max-w-6xl">
            <h1>
              <span className={KICKER}>Erreur 404</span>
              <span className="mt-4 block text-[clamp(2.5rem,9vw,7rem)] font-bold uppercase leading-[0.95] tracking-tight">
                Page introuvable
              </span>
            </h1>
            <p className="mt-8 max-w-xl font-quote text-xl leading-snug text-zinc-600 sm:text-2xl">
              Cette page n&apos;existe pas ou n&apos;est plus en ligne. L&apos;offre ou
              l&apos;article que vous cherchiez a peut-être été retiré.
            </p>
            <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-4">
              <Link href="/" className={PILL_PRIMARY}>
                Retour à l&apos;accueil
              </Link>
              <Link href="/offres" className={TEXT_LINK}>
                <span>Voir les offres d&apos;emploi</span>
                <ArrowRight
                  aria-hidden
                  className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none"
                />
                <span aria-hidden className={TRACE} />
              </Link>
            </div>
          </div>
        </main>
      </div>

      <Footer variant="light" />
    </>
  );
}
