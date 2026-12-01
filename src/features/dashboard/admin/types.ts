import type { JobOfferFormState } from "@/domain/offers";
import type { ProfileRow } from "@/domain/profiles";

export type AdminProfileRow = ProfileRow & {
  company_name: string | null;
};

export type AdminAssignmentUser = {
  id: string;
  email: string;
  full_name: string | null;
};

export type AdminRhAssignmentsByRh = Record<string, string[]>;

export type AdminDocumentType = {
  id: string;
  label: string;
  code: string | null;
};

// rhId -> employeeId -> allowed document type ids.
// An empty (or missing) array means no restriction: all document types allowed.
export type AdminRhTypeRestrictionsByRh = Record<string, Record<string, string[]>>;

// employeeId -> allowed document type ids, for the currently selected RH.
export type AdminRhTypeRestrictions = Record<string, string[]>;

export type AdminUserActivityRow = {
  userId: string;
  lastSignInAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  emailConfirmedAt: string | null;
};

export type AdminOfferEditFormState = JobOfferFormState & {
  status: string;
};

/** Un compte tel que l'affiche la console administrateur : profil + activite de connexion. */
export type AdminUserView = {
  id: string;
  email: string;
  fullName: string | null;
  role: string | null;
  professionalStatus: string | null;
  companyName: string | null;
  /** URL publique de la photo, ou `null` pour les initiales. */
  avatarUrl: string | null;
  activity?: AdminUserActivityRow;
};

/** Actions sur un compte, portees par le workspace (appels serveur, confirmations). */
export type AdminUserActions = {
  onStatusChange: (user: AdminUserView, status: "pending" | "verified" | "rejected") => void | Promise<void>;
  onRoleChange: (user: AdminUserView, role: string) => void | Promise<void>;
  /** Rend `true` si le mot de passe a ete change. */
  onResetPassword: (user: AdminUserView, password: string) => Promise<boolean>;
  onDelete: (user: AdminUserView) => void | Promise<void>;
  /** Compte sur lequel une action est en cours : ses boutons sont desactives. */
  busyUserId: string | null;
};
