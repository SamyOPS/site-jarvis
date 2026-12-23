/**
 * Erreur metier portant son code HTTP. Levee depuis un handler, elle ressort telle quelle
 * dans la reponse — le front lit ce message, il ne doit pas etre remplace par « Erreur
 * serveur. ».
 *
 * Dans son propre module, sans aucune dependance, pour que les validateurs partages
 * (`server-supabase`, `cra-entries`, `validation`...) puissent la lever : `api-handler`
 * importe `server-supabase`, l'inverse creerait un cycle d'imports. `api-handler` la
 * reexporte, les imports existants restent valides.
 */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}
