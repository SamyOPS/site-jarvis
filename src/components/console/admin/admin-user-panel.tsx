"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { KeyRound, Loader2, Trash2 } from "lucide-react";

import { AvatarBubble } from "@/components/console/avatar-bubble";
import { AdminAccountStatusBadge, AdminRoleBadge } from "@/components/console/admin/admin-badges";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  ASSIGNABLE_ROLES,
  formatDateLabel,
  formatLastSignIn,
  isProfileActionable,
} from "@/features/dashboard/admin/helpers";
import type { AdminUserActions, AdminUserView } from "@/features/dashboard/admin/types";

const FIELD =
  "h-9 w-full rounded-app-control border border-app-line bg-app-field px-3 text-app-sm text-app-text placeholder:text-app-text-muted focus-visible:outline-app disabled:opacity-50";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-app-line px-6 py-5">
      <h3 className="text-app-xs font-semibold uppercase tracking-wide text-app-text-muted">{title}</h3>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function statusSentence(status: string | null) {
  if (status === "verified") return "Compte validé : l'accès à son espace est ouvert.";
  if (status === "rejected") return "Compte refusé : l'accès à son espace est fermé.";
  return "Ce compte attend ta validation : il n'a pas encore accès à son espace.";
}

/**
 * Panneau d'un compte, ouvert depuis la liste : tout ce qu'on peut faire sur un compte,
 * range par sujet — validation, type, activite, mot de passe, suppression.
 *
 * Les gardes affichees ici (son propre compte, un autre administrateur) ne sont que du
 * confort : le serveur refuse de toute facon ces operations.
 */
export function AdminUserPanel({
  user,
  isSelf,
  actions,
  onClose,
}: {
  user: AdminUserView | null;
  isSelf: boolean;
  actions: AdminUserActions;
  onClose: () => void;
}) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Rien de saisi ne survit au changement de compte ni a la fermeture du panneau.
  useEffect(() => {
    setPasswordOpen(false);
    setPassword("");
    setConfirmation("");
    setPasswordError(null);
  }, [user?.id]);

  const busy = user !== null && actions.busyUserId === user.id;
  const roleKnown = ASSIGNABLE_ROLES.some((role) => role.value === user?.role);
  const passwordLocked = isSelf || user?.role === "admin";

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    if (password.length < 8) {
      setPasswordError("Le mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (password !== confirmation) {
      setPasswordError("Les deux saisies sont différentes.");
      return;
    }
    setPasswordError(null);
    const changed = await actions.onResetPassword(user, password);
    if (changed) {
      setPasswordOpen(false);
      setPassword("");
      setConfirmation("");
    }
  };

  return (
    <Sheet
      open={user !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full overflow-y-auto border-app-line bg-app-surface p-0 text-app-text sm:max-w-md"
      >
        {user ? (
          <>
            <div className="flex items-start gap-4 px-6 pb-5 pt-8">
              <AvatarBubble avatarUrl={user.avatarUrl} name={user.fullName ?? ""} email={user.email} size={48} />
              <div className="min-w-0">
                <SheetTitle className="truncate text-app-lg font-semibold text-app-text">
                  {user.fullName || user.email}
                </SheetTitle>
                <SheetDescription className="truncate text-app-sm text-app-text-secondary">
                  {user.email}
                </SheetDescription>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <AdminRoleBadge role={user.role} />
                  {isProfileActionable(user.role) ? (
                    <AdminAccountStatusBadge role={user.role} status={user.professionalStatus} />
                  ) : null}
                  {busy ? <Loader2 aria-label="Enregistrement" className="h-4 w-4 animate-spin text-app-text-muted" /> : null}
                </div>
              </div>
            </div>

            {isProfileActionable(user.role) ? (
              <Section title="Validation du compte">
                <p className="text-app-sm text-app-text-secondary">{statusSentence(user.professionalStatus)}</p>
                <div className="flex flex-wrap gap-2">
                  {user.professionalStatus !== "verified" ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || isSelf}
                      onClick={() => void actions.onStatusChange(user, "verified")}
                    >
                      Valider le compte
                    </Button>
                  ) : null}
                  {user.professionalStatus !== "rejected" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || isSelf}
                      onClick={() => void actions.onStatusChange(user, "rejected")}
                    >
                      Refuser
                    </Button>
                  ) : null}
                  {user.professionalStatus === "verified" || user.professionalStatus === "rejected" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || isSelf}
                      onClick={() => void actions.onStatusChange(user, "pending")}
                    >
                      Remettre en attente
                    </Button>
                  ) : null}
                </div>
              </Section>
            ) : null}

            <Section title="Type de compte">
              <label htmlFor="admin-user-role" className="sr-only">
                Type de compte
              </label>
              <select
                id="admin-user-role"
                value={roleKnown ? (user.role as string) : ""}
                onChange={(event) => void actions.onRoleChange(user, event.target.value)}
                disabled={busy || isSelf}
                className={FIELD}
              >
                {/* Un type inattendu en base ne doit pas disparaitre de la liste. */}
                {roleKnown ? null : <option value="">{user.role ?? "Inconnu"}</option>}
                {ASSIGNABLE_ROLES.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </select>
              <p className="text-app-xs text-app-text-muted">
                {isSelf
                  ? "Tu ne peux pas changer le type de ton propre compte : tu perdrais l'accès à cette page."
                  : "Le type détermine l'espace auquel la personne accède."}
              </p>
            </Section>

            <Section title="Activité">
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-app-sm">
                <dt className="text-app-text-muted">Dernière connexion</dt>
                <dd className="text-app-text">{formatLastSignIn(user.activity)}</dd>
                <dt className="text-app-text-muted">Compte créé le</dt>
                <dd className="text-app-text">{formatDateLabel(user.activity?.createdAt)}</dd>
                <dt className="text-app-text-muted">E-mail confirmé</dt>
                <dd className="text-app-text">{user.activity?.emailConfirmedAt ? "Oui" : "Non"}</dd>
                {user.companyName ? (
                  <>
                    <dt className="text-app-text-muted">Société</dt>
                    <dd className="text-app-text">{user.companyName}</dd>
                  </>
                ) : null}
              </dl>
            </Section>

            <Section title="Mot de passe">
              {passwordLocked ? (
                <p className="text-app-sm text-app-text-secondary">
                  {isSelf
                    ? "Change ton propre mot de passe depuis tes paramètres."
                    : "Le mot de passe d'un administrateur se réinitialise par la procédure « mot de passe oublié »."}
                </p>
              ) : passwordOpen ? (
                <form className="space-y-3" onSubmit={(event) => void submitPassword(event)}>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Nouveau mot de passe (8 caractères minimum)"
                    aria-label="Nouveau mot de passe"
                    className={FIELD}
                    autoFocus
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    placeholder="Confirmation"
                    aria-label="Confirmer le nouveau mot de passe"
                    className={FIELD}
                  />
                  {passwordError ? <p className="text-app-sm text-rejected">{passwordError}</p> : null}
                  <p className="text-app-xs text-app-text-muted">
                    Les sessions ouvertes de ce compte seront fermées. Transmets le mot de passe par un
                    canal sûr : il ne sera plus affiché.
                  </p>
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={busy}>
                      Enregistrer
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setPasswordOpen(false)}>
                      Annuler
                    </Button>
                  </div>
                </form>
              ) : (
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setPasswordOpen(true)}>
                  <KeyRound aria-hidden="true" className="mr-2 h-4 w-4" />
                  Définir un nouveau mot de passe
                </Button>
              )}
            </Section>

            <Section title="Zone sensible">
              <p className="text-app-sm text-app-text-secondary">
                {isSelf
                  ? "Tu ne peux pas supprimer ton propre compte."
                  : "La suppression est définitive : le compte et son accès disparaissent."}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || isSelf}
                className="border-rejected-line text-rejected hover:bg-rejected-soft"
                onClick={() => void actions.onDelete(user)}
              >
                <Trash2 aria-hidden="true" className="mr-2 h-4 w-4" />
                Supprimer le compte
              </Button>
            </Section>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
