import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { ApiError } from "@/lib/api-error";
import {
  getAccessTokenFromRequest,
  getAuthorizedActor,
  isAuthorizedActorError,
  type ActorUser,
  type AuthorizedProfile,
} from "@/lib/server-supabase";

// Definie dans son propre module (voir api-error.ts) ; reexportee ici pour que les
// nombreux `import { ApiError } from "@/lib/api-handler"` restent valides.
export { ApiError };

export type ActorContext = {
  adminClient: SupabaseClient;
  user: ActorUser;
  profile: AuthorizedProfile;
  request: Request;
};

type WithActorOptions = {
  /**
   * Message du 401 quand aucun jeton n'accompagne la requete. Chaque route garde le sien
   * (« Session RH manquante. », « Session admin manquante. »...) : ces textes s'affichent
   * a l'ecran, les uniformiser est une decision produit, pas un effet de bord de
   * factorisation.
   */
  missingSession?: string;
};

/**
 * Enveloppe d'un handler de route authentifiee.
 *
 * Remplace le preambule recopie dans 26 fichiers : extraction du jeton, garde 401,
 * autorisation par role, et le `catch` final qui retombe en 500.
 *
 * Le contrat de reponse est preserve au caractere pres : memes codes, memes messages.
 * C'est le point critique de cette factorisation — le front construit ses messages
 * d'erreur a partir du corps de la reponse.
 */
export function withActor<TRouteContext = unknown>(
  roles: string[],
  handler: (actor: ActorContext, routeContext: TRouteContext) => Promise<Response>,
  options?: WithActorOptions,
) {
  return async (request: Request, routeContext: TRouteContext): Promise<Response> => {
    try {
      const accessToken = getAccessTokenFromRequest(request);
      if (!accessToken) {
        return NextResponse.json(
          { error: options?.missingSession ?? "Session manquante." },
          { status: 401 },
        );
      }

      const authorized = await getAuthorizedActor(accessToken, roles);
      if (isAuthorizedActorError(authorized)) {
        return NextResponse.json({ error: authorized.error }, { status: authorized.status });
      }

      return await handler(
        {
          adminClient: authorized.adminClient,
          user: authorized.user,
          profile: authorized.profile,
          request,
        },
        routeContext,
      );
    } catch (error) {
      if (error instanceof ApiError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      /*
        Tout le reste est imprevu : erreur SQL, configuration absente, bug. Son message
        decrit l'interieur du serveur (tables, contraintes, variables) et n'a rien a faire
        a l'ecran. Il part dans les journaux, l'utilisateur recoit un message generique.
        Un message destine a l'utilisateur doit donc etre leve en `ApiError`.
      */
      console.error("[api] erreur inattendue", request.method, request.url, error);
      return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
    }
  };
}

/**
 * Rend les donnees d'une reponse Supabase, ou leve son message d'erreur.
 *
 * Le statut par defaut est 400, celui que les routes rendaient deja pour une erreur de
 * requete — un 500 masquerait le message aupres de l'utilisateur.
 */
export function unwrap<T>(
  result: { data: T; error: { message: string } | null },
  status = 400,
): T {
  if (result.error) {
    throw new ApiError(result.error.message, status);
  }
  return result.data;
}

/** Leve une erreur 400 si la valeur est absente ou vide. */
export function required<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined || value === "") {
    throw new ApiError(message, 400);
  }
  return value;
}
