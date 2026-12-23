import { ApiError } from "@/lib/api-error";

/**
 * Validation des payloads de routes API.
 *
 * Ces helpers levent une `ApiError` 400 : le message decrit une saisie a corriger et doit
 * s'afficher. Ils levaient auparavant une `Error` simple, qui ressortait en 500 avec son
 * message ; depuis que `withActor` masque les erreurs imprevues derriere « Erreur
 * serveur. », une `Error` simple ferait disparaitre ce message de l'ecran.
 */

export function getRequiredString(value: unknown, label: string) {
  const normalized = String(value ?? "").trim();
  if (!normalized) {
    throw new ApiError(`Le champ "${label}" est obligatoire.`, 400);
  }
  return normalized;
}

export function getOptionalString(value: unknown) {
  const normalized = String(value ?? "").trim();
  return normalized || null;
}
