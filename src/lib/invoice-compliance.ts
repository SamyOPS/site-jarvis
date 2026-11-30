import type { SupabaseClient } from "@supabase/supabase-js";

import { ApiError } from "@/lib/api-handler";

/*
  Regles legales de la facture generee par le collaborateur
  (`api/salarie/factures/generate-pdf`). Le RH n'en genere plus depuis le 30/11/2026.
*/

/**
 * Identifiant de l'emetteur, obligatoire sur une facture (art. 242 nonies A du CGI) : SIREN
 * (9 chiffres) ou SIRET (14). Une facture sans lui n'est pas reguliere — on refuse de la
 * generer plutot que de l'imprimer sans.
 */
export function requireIssuerIdentifier(value: string | null | undefined, message: string) {
  const trimmed = (value ?? "").trim();
  if (!/^(\d{9}|\d{14})$/.test(trimmed.replace(/\s/g, ""))) {
    throw new ApiError(message, 400);
  }
  return trimmed;
}

/**
 * Adresse de l'emetteur, obligatoire elle aussi. Sans elle, la facture sortait avec un
 * « - » a la place de la rue.
 */
export function requireIssuerAddress(
  address: { line1: string | null | undefined; postalCode: string | null | undefined; city: string | null | undefined },
  message: string,
) {
  if (![address.line1, address.postalCode, address.city].every((part) => (part ?? "").trim())) {
    throw new ApiError(message, 400);
  }
}

const PARIS_YEAR =new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric" });

/**
 * Numero de la prochaine facture du collaborateur : JC-AAAA-NNNN.
 *
 * La loi exige une numerotation unique, fondee sur une sequence CHRONOLOGIQUE et CONTINUE.
 * Le numero suivait le mois du CRA (202611-01) : une facture de novembre emise en decembre
 * prenait un numero anterieur a celles deja emises. Et la facture generee par le RH
 * (retiree depuis) reprenait le mois seul (202611), reutilise a chaque generation.
 *
 * Le compteur vit en base (`invoice_number_counters`), une ligne par collaborateur, et
 * s'incremente en une seule instruction : deux generations simultanees ne peuvent pas
 * obtenir le meme numero. `NNNN` ne repart jamais a zero ; l'annee est celle de l'emission.
 * « JC » distingue cette serie — les factures adressees a Jarvis Connect — des autres
 * factures du collaborateur.
 *
 * A appeler juste avant de construire le PDF, une fois toutes les verifications passees :
 * un numero tire puis abandonne laisserait un trou dans la serie.
 */
export async function allocateInvoiceNumber(
  adminClient: SupabaseClient,
  employeeId: string,
  issueDate: Date,
) {
  const { data, error } = await adminClient.rpc("next_invoice_sequence", {
    p_employee_id: employeeId,
  });
  if (error || typeof data !== "number") {
    throw new ApiError(error?.message ?? "Numerotation de la facture impossible.", 400);
  }
  return `JC-${PARIS_YEAR.format(issueDate)}-${String(data).padStart(4, "0")}`;
}
