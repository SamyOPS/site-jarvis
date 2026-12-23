"use client";

import { useEffect } from "react";

import "./globals.css";

/**
 * Dernier filet : erreur dans le layout racine lui-meme. Ce fichier REMPLACE alors ce
 * layout, d'ou ses propres <html> et <body>, et l'import de la feuille de styles.
 *
 * Aucun composant du site n'est monte ici (ni police, ni barre, ni pied de page) : tout
 * ce qui depend du layout a pu echouer avec lui. Pas d'export `metadata` non plus — un
 * composant client ne peut pas en declarer —, le titre passe par <title>.
 */
export default function GlobalError({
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
    <html lang="fr">
      <body className="bg-white text-zinc-900 antialiased">
        <title>Erreur — Jarvis Connect</title>
        <main className="flex min-h-dvh items-center px-6 py-24 sm:px-12">
          <div className="mx-auto w-full max-w-3xl">
            <h1 className="text-[clamp(2rem,6vw,4.5rem)] font-bold uppercase leading-[0.95] tracking-tight">
              Un problème est survenu
            </h1>
            <p className="mt-8 max-w-xl text-lg leading-relaxed text-zinc-600">
              Le site n&apos;a pas pu s&apos;afficher. Réessayez dans quelques instants ; si
              le problème persiste, écrivez-nous à{" "}
              <a
                href="mailto:am@jarvis-connect.fr"
                className="font-semibold text-zinc-900 underline underline-offset-2"
              >
                am@jarvis-connect.fr
              </a>
              .
            </p>
            {error.digest ? (
              <p className="mt-4 text-sm text-zinc-600">Référence : {error.digest}</p>
            ) : null}
            <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-4">
              <button
                type="button"
                onClick={() => unstable_retry()}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-zinc-900 px-8 py-3 text-sm font-semibold uppercase tracking-[0.2em] text-white transition-colors hover:bg-black"
              >
                Réessayer
              </button>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- <a> et non <Link> : le routeur a pu tomber avec le layout, un rechargement complet repart de zero. */}
              <a href="/" className="text-sm font-semibold text-zinc-900 underline underline-offset-4">
                Retour à l&apos;accueil
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
