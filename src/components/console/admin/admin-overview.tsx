"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { AvatarBubble } from "@/components/console/avatar-bubble";
import { AdminRoleBadge } from "@/components/console/admin/admin-badges";
import { ConsoleStatRow } from "@/components/console/overview/stat-row";
import { Button } from "@/components/ui/button";
import {
  formatRelativeTime,
  isAwaitingValidation,
  signedInWithin,
} from "@/features/dashboard/admin/helpers";
import type { AdminUserActions, AdminUserView } from "@/features/dashboard/admin/types";

const USERS_HREF = "/dashboard/admin/utilisateurs";

function Panel({
  title,
  description,
  link,
  children,
}: {
  title: string;
  description: string;
  link?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-app-card border border-app-line bg-app-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-app-md font-semibold text-app-text">{title}</h2>
          <p className="mt-1 text-app-sm text-app-text-secondary">{description}</p>
        </div>
        {link ? (
          <Link
            href={link.href}
            className="shrink-0 text-app-sm font-medium text-app-accent-fg hover:underline focus-visible:outline-app"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-app-sm text-app-text-muted">{children}</p>;
}

/** Ligne d'une liste : identite a gauche, le reste a droite. */
function PersonRow({ user, aside }: { user: AdminUserView; aside: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <AvatarBubble avatarUrl={user.avatarUrl} name={user.fullName ?? ""} email={user.email} size={32} />
      <Link
        href={`${USERS_HREF}?u=${encodeURIComponent(user.id)}`}
        className="min-w-0 flex-1 rounded-app-control focus-visible:outline-app"
      >
        <span className="block truncate text-app-sm font-medium text-app-text hover:underline">
          {user.fullName || user.email}
        </span>
        {user.fullName ? (
          <span className="block truncate text-app-xs text-app-text-muted">{user.email}</span>
        ) : null}
      </Link>
      <div className="flex shrink-0 items-center gap-2">{aside}</div>
    </li>
  );
}

/**
 * Tableau de bord de l'administrateur : ce qui attend une decision d'abord, puis l'etat
 * des comptes. Les comptes a valider se traitent directement ici, sans passer par la liste.
 */
export function AdminOverview({
  users,
  publishedOffersCount,
  unassignedEmployees,
  actions,
}: {
  users: AdminUserView[];
  publishedOffersCount: number;
  /** Collaborateurs suivis par aucun RH : personne ne leur demande leurs documents. */
  unassignedEmployees: AdminUserView[];
  actions: AdminUserActions;
}) {
  const awaiting = users.filter(isAwaitingValidation);
  const activeThisWeek = users.filter((user) => signedInWithin(user.activity, 7)).length;
  const latest = users
    .filter((user) => user.activity?.createdAt)
    .sort(
      (a, b) =>
        new Date(b.activity?.createdAt ?? 0).getTime() - new Date(a.activity?.createdAt ?? 0).getTime(),
    )
    .slice(0, 6);

  return (
    <div className="space-y-2">
      <ConsoleStatRow
        stats={[
          {
            label: "Comptes à valider",
            value: <span className={awaiting.length > 0 ? "text-pending" : undefined}>{awaiting.length}</span>,
            href: `${USERS_HREF}?filtre=a-valider`,
          },
          { label: "Utilisateurs", value: users.length, href: USERS_HREF },
          { label: "Connectés cette semaine", value: activeThisWeek, href: USERS_HREF },
          { label: "Offres publiées", value: publishedOffersCount, href: "/dashboard/admin/offres" },
        ]}
      />

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
        <Panel
          title="À valider"
          description="Comptes qui n'ont pas encore accès à leur espace."
          link={awaiting.length > 5 ? { href: `${USERS_HREF}?filtre=a-valider`, label: "Tout voir" } : undefined}
        >
          {awaiting.length === 0 ? (
            <Empty>Aucun compte en attente. Tout est à jour.</Empty>
          ) : (
            <ul className="divide-y divide-app-line">
              {awaiting.slice(0, 5).map((user) => {
                const busy = actions.busyUserId === user.id;
                return (
                  <PersonRow
                    key={user.id}
                    user={user}
                    aside={
                      <>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          className="h-8 px-3"
                          onClick={() => void actions.onStatusChange(user, "verified")}
                        >
                          Valider
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          className="h-8 px-3"
                          onClick={() => void actions.onStatusChange(user, "rejected")}
                        >
                          Refuser
                        </Button>
                      </>
                    }
                  />
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Derniers comptes créés" description="Les inscriptions les plus récentes.">
          {latest.length === 0 ? (
            <Empty>Aucun compte pour l'instant.</Empty>
          ) : (
            <ul className="divide-y divide-app-line">
              {latest.map((user) => (
                <PersonRow
                  key={user.id}
                  user={user}
                  aside={
                    <span className="flex flex-col items-end gap-1">
                      <AdminRoleBadge role={user.role} />
                      <span className="text-app-xs text-app-text-muted">
                        {formatRelativeTime(new Date(user.activity?.createdAt ?? 0).getTime())}
                      </span>
                    </span>
                  }
                />
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Collaborateurs sans RH"
          description="Aucun RH ne les suit : personne ne leur demande leurs documents."
          link={unassignedEmployees.length > 0 ? { href: "/dashboard/admin/affectations", label: "Affecter" } : undefined}
        >
          {unassignedEmployees.length === 0 ? (
            <Empty>Tous les collaborateurs ont un RH.</Empty>
          ) : (
            <ul className="divide-y divide-app-line">
              {unassignedEmployees.slice(0, 6).map((user) => (
                <PersonRow key={user.id} user={user} aside={null} />
              ))}
              {unassignedEmployees.length > 6 ? (
                <li className="pt-3 text-app-sm text-app-text-muted">
                  Et {unassignedEmployees.length - 6} autre{unassignedEmployees.length - 6 > 1 ? "s" : ""}.
                </li>
              ) : null}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
