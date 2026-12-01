import { CircleAlert, CircleCheck, CircleX } from "lucide-react";

import { isProfileActionable, offerStatusLabel, roleLabel } from "@/features/dashboard/admin/helpers";

const BADGE = "inline-flex shrink-0 items-center gap-1 rounded-app-control border px-2 py-1 text-app-xs font-medium";

/**
 * Type de compte. Seuls les comptes a privileges (RH, administrateur) sont mis en avant ;
 * les autres restent neutres — le type est une information, pas un statut.
 */
export function AdminRoleBadge({ role }: { role: string | null }) {
  const highlighted = role === "admin" || role === "rh";
  return (
    <span
      className={`${BADGE} ${
        highlighted
          ? "border-app-accent-soft bg-app-accent-soft text-app-accent-fg"
          : "border-app-line text-app-text-secondary"
      }`}
    >
      {roleLabel(role)}
    </span>
  );
}

/**
 * Statut de validation du compte, avec la palette des statuts de la console : ambre pour
 * ce qui attend une decision, vert pour valide, rouge pour refuse. Icone ET libelle, jamais
 * la couleur seule.
 *
 * Sans objet pour un candidat ou un administrateur : un tiret plutot qu'un statut qui ne
 * leur ouvre ni ne leur ferme rien.
 */
export function AdminAccountStatusBadge({
  role,
  status,
}: {
  role: string | null;
  status: string | null;
}) {
  if (!isProfileActionable(role)) {
    return <span className="text-app-text-muted">—</span>;
  }
  if (status === "verified") {
    return (
      <span className={`${BADGE} border-validated-line bg-validated-soft text-validated`}>
        <CircleCheck aria-hidden="true" className="h-3 w-3" />
        Validé
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className={`${BADGE} border-rejected-line bg-rejected-soft text-rejected`}>
        <CircleX aria-hidden="true" className="h-3 w-3" />
        Refusé
      </span>
    );
  }
  return (
    <span className={`${BADGE} border-pending-line bg-pending-soft text-pending`}>
      <CircleAlert aria-hidden="true" className="h-3 w-3" />
      À valider
    </span>
  );
}

/** Statut d'une offre : publiee en vert, brouillon en ambre, archivee en neutre. */
export function AdminOfferStatusBadge({ status }: { status: string | null }) {
  const className =
    status === "published"
      ? "border-validated-line bg-validated-soft text-validated"
      : status === "draft"
        ? "border-pending-line bg-pending-soft text-pending"
        : "border-app-line text-app-text-secondary";
  return <span className={`${BADGE} ${className}`}>{offerStatusLabel(status)}</span>;
}
