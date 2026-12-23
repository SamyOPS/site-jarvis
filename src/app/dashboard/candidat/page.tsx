"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { forceClientSignOut } from "@/lib/client-auth";
import { browserSupabase } from "@/lib/supabase-browser";

export default function CandidatDashboardPage() {
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  /*
    Seule issue de la page pour un candidat : sans ce bouton, il ne pouvait pas se
    deconnecter — la page d'authentification le renvoyait ici tant que la session vivait.
    Meme deconnexion que les autres espaces ; le rechargement complet vide en plus tout
    etat garde en memoire pour le compte suivant.
  */
  const handleSignOut = async () => {
    if (!browserSupabase) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      await forceClientSignOut(browserSupabase);
      window.location.href = "/auth?logged_out=1";
    } catch (error) {
      // Pas de redirection sur echec : la session serait encore la, sous un faux
      // « deconnecte ».
      setSignOutError(error instanceof Error ? error.message : "Deconnexion impossible.");
      setSigningOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#0A1A2F]">
      <div className="mx-auto max-w-5xl px-4 py-10 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-semibold">Dashboard Candidat</h1>
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleSignOut()}
            disabled={signingOut || !browserSupabase}
            className="border-slate-300 text-[#0A1A2F]"
          >
            <LogOut className="mr-2 h-4 w-4" />
            {signingOut ? "Deconnexion..." : "Se deconnecter"}
          </Button>
        </div>
        {signOutError ? (
          <p role="alert" className="text-sm text-red-700">
            {signOutError}
          </p>
        ) : null}
        <p className="text-[#0A1A2F]/70">
          Espace candidat. Ajoute ici les candidatures, CV, suivi des offres et notifications.
        </p>
      </div>
    </div>
  );
}
