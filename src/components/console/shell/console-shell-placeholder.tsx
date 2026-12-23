"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { sidebarCollapsedPreference } from "@/lib/console-preferences";

/**
 * Cadre VIDE du shell console, rendu tant que l'acces a l'espace n'est pas confirme.
 *
 * `ConsoleShell` ne peut pas servir d'attente : des son montage il annonce la presence en
 * ligne et charge l'identite et les preferences du compte. Un compte d'un autre role,
 * arrive sur la mauvaise page, declenchait ainsi des appels qui ne le concernaient pas
 * avant meme d'etre redirige.
 *
 * Ce cadre reprend les memes dimensions — barre laterale a sa largeur memorisee, barre
 * superieure, colonne de contenu — sans rien y mettre : quand le vrai shell le remplace,
 * la page se remplit au lieu de sauter. Il ne lit aucune donnee de compte et n'appelle
 * aucune API.
 */
export function ConsoleShellPlaceholder({ children }: { children: ReactNode }) {
  const collapsed = useSyncExternalStore(
    sidebarCollapsedPreference.subscribe,
    sidebarCollapsedPreference.getSnapshot,
    sidebarCollapsedPreference.getServerSnapshot,
  );

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-app-canvas font-app text-app-text">
      <div
        aria-hidden="true"
        className={cn(
          "hidden shrink-0 border-r border-app-line bg-app-surface lg:block",
          collapsed ? "w-app-sidebar-collapsed" : "w-app-sidebar",
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <div aria-hidden="true" className="h-app-topbar shrink-0 border-b border-app-line" />
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-app-content px-4 py-6 lg:px-8 lg:py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
