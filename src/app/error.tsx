"use client";

import Link from "next/link";
import { useEffect } from "react";

import { KICKER, PILL_PRIMARY, TEXT_LINK, TRACE } from "@/components/auth/auth-styles";

/**
 * Erreur imprevue dans une page. Le layout racine reste en place ; seul le contenu de
 * la page est remplace par ce message.
 *
 * Volontairement sobre : ni barre du haut ni pied de page, qui pourraient etre la cause
 * de l'erreur. Le detail n'est jamais affiche — en production, Next n'en transmet
 * d'ailleurs qu'un identifiant (`digest`), a rapprocher des journaux du serveur.
 */
export default function ErrorPage({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center bg-white px-6 py-24 text-zinc-900 sm:px-12">
      <div className="mx-auto w-full max-w-3xl">
        <h1>
          <span className={KICKER}>Erreur</span>
          <span className="mt-4 block text-[clamp(2rem,6vw,4.5rem)] font-bold uppercase leading-[0.95] tracking-tight">
            Un problème est survenu
          </span>
        </h1>
        <p className="mt-8 max-w-xl text-lg leading-relaxed text-zinc-600">
          La page n&apos;a pas pu s&apos;afficher. Réessayez dans quelques instants ; si le
          problème persiste, écrivez-nous à{" "}
          <a href="mailto:am@jarvis-connect.fr" className="font-semibold text-zinc-900 underline underline-offset-2">
            am@jarvis-connect.fr
          </a>
          .
        </p>
        {error.digest ? (
          <p className="mt-4 text-sm text-zinc-600">Référence : {error.digest}</p>
        ) : null}
        <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-4">
          <button type="button" onClick={() => unstable_retry()} className={PILL_PRIMARY}>
            Réessayer
          </button>
          <Link href="/" className={TEXT_LINK}>
            <span>Retour à l&apos;accueil</span>
            <span aria-hidden className={TRACE} />
          </Link>
        </div>
      </div>
    </main>
  );
}
