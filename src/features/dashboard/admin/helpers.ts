import type { AdminUserActivityRow } from "./types";

/**
 * Types de compte qu'un administrateur peut attribuer. Doit rester aligne sur
 * ASSIGNABLE_ROLES de /api/admin/users/[id], qui fait foi.
 */
export const ASSIGNABLE_ROLES = [
  { value: "salarie", label: "Collaborateur" },
  { value: "rh", label: "RH" },
  { value: "admin", label: "Administrateur" },
  { value: "professional", label: "Professionnel" },
  { value: "candidate", label: "Candidat" },
] as const;

const ROLE_LABELS: Record<string, string> = Object.fromEntries(
  ASSIGNABLE_ROLES.map((role) => [role.value, role.label]),
);

/** Libelle d'un type de compte. Une valeur inattendue en base s'affiche telle quelle. */
export function roleLabel(role: string | null) {
  if (!role) return "Inconnu";
  return ROLE_LABELS[role] ?? role;
}

export type ProfessionalStatus = "none" | "pending" | "verified" | "rejected";

/**
 * Le statut de validation n'a de sens que pour ces types de compte : c'est lui qui leur
 * ouvre les routes metier (le serveur refuse un compte non « verified »). Un candidat n'en
 * a pas besoin, et un administrateur en est exempte.
 */
export function isProfileActionable(role: string | null) {
  return role === "professional" || role === "salarie" || role === "rh";
}

/**
 * Compte qui attend une decision de l'administrateur : un type qui a besoin de validation,
 * ni valide ni refuse. « none » compte aussi — un tel compte n'a pas encore acces a son
 * espace, et c'est bien a l'administrateur de trancher.
 */
export function isAwaitingValidation(user: { role: string | null; professionalStatus: string | null }) {
  return (
    isProfileActionable(user.role) &&
    user.professionalStatus !== "verified" &&
    user.professionalStatus !== "rejected"
  );
}

function lastSignInTime(activity: AdminUserActivityRow | undefined) {
  if (!activity?.lastSignInAt) return null;
  const time = new Date(activity.lastSignInAt).getTime();
  return Number.isNaN(time) ? null : time;
}

/** Connexion de moins de 15 minutes : meme seuil que la console RH. */
export function isRecentlyActive(activity: AdminUserActivityRow | undefined) {
  const time = lastSignInTime(activity);
  return time !== null && Date.now() - time <= 15 * 60 * 1000;
}

/** Connexion dans les `days` derniers jours. */
export function signedInWithin(activity: AdminUserActivityRow | undefined, days: number) {
  const time = lastSignInTime(activity);
  return time !== null && Date.now() - time <= days * 86_400_000;
}

/**
 * Derniere connexion, lisible d'un coup d'oeil : relative quand elle est recente, datee
 * au-dela d'une semaine. L'ancienne page affichait la date et l'heure brutes du navigateur.
 */
export function formatLastSignIn(activity: AdminUserActivityRow | undefined) {
  const time = lastSignInTime(activity);
  if (time === null) return "Jamais connecté";
  return formatRelativeTime(time);
}

export function formatRelativeTime(time: number) {
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));
  if (minutes < 1) return "À l'instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days <= 7) return `Il y a ${days} j`;
  return new Date(time).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateLabel(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

/** Statuts d'une offre d'emploi, tels que stockes dans `job_offers.status`. */
export const OFFER_STATUSES = [
  { value: "published", label: "Publiée" },
  { value: "draft", label: "Brouillon" },
  { value: "archived", label: "Archivée" },
] as const;

export function offerStatusLabel(status: string | null) {
  return OFFER_STATUSES.find((option) => option.value === status)?.label ?? status ?? "—";
}
