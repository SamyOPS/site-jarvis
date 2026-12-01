"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, Search } from "lucide-react";

import { AvatarBubble } from "@/components/console/avatar-bubble";
import { AdminAccountStatusBadge, AdminRoleBadge } from "@/components/console/admin/admin-badges";
import { AdminUserPanel } from "@/components/console/admin/admin-user-panel";
import {
  formatLastSignIn,
  isAwaitingValidation,
  isProfileActionable,
  isRecentlyActive,
} from "@/features/dashboard/admin/helpers";
import type { AdminUserActions, AdminUserView } from "@/features/dashboard/admin/types";

/**
 * Filtres de la liste. « À valider » vient en tete : c'est ce qu'on vient faire le plus
 * souvent ici. « Autres » reunit candidats et professionnels, peu nombreux.
 */
const FILTERS = [
  { value: "tous", label: "Tous", match: () => true },
  { value: "a-valider", label: "À valider", match: isAwaitingValidation },
  { value: "collaborateurs", label: "Collaborateurs", match: (user: AdminUserView) => user.role === "salarie" },
  { value: "rh", label: "RH", match: (user: AdminUserView) => user.role === "rh" },
  { value: "admins", label: "Administrateurs", match: (user: AdminUserView) => user.role === "admin" },
  {
    value: "autres",
    label: "Autres",
    match: (user: AdminUserView) => !["salarie", "rh", "admin"].includes(user.role ?? ""),
  },
] as const;

type FilterValue = (typeof FILTERS)[number]["value"];

function isFilterValue(value: string | null): value is FilterValue {
  return FILTERS.some((filter) => filter.value === value);
}

function matchesSearch(user: AdminUserView, query: string) {
  if (!query) return true;
  const haystack = `${user.fullName ?? ""} ${user.email} ${user.companyName ?? ""}`.toLowerCase();
  return haystack.includes(query);
}

/**
 * Liste des comptes : recherche, filtres, tableau. Un clic sur une ligne ouvre le panneau
 * du compte, qui porte TOUTES les actions — l'ancienne page en alignait une dizaine sur
 * chaque carte, illisibles a la longue.
 *
 * Le filtre et le compte ouvert vivent dans l'URL (`?filtre=a-valider`, `?u=<id>`) : le
 * tableau de bord y renvoie directement, et le bouton Retour fait ce qu'on attend.
 */
export function AdminUsers({
  users,
  currentUserId,
  actions,
}: {
  users: AdminUserView[];
  currentUserId: string | null;
  actions: AdminUserActions;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState("");

  const filterParam = searchParams.get("filtre");
  const filter: FilterValue = isFilterValue(filterParam) ? filterParam : "tous";
  const openUserId = searchParams.get("u");
  const openUser = users.find((user) => user.id === openUserId) ?? null;

  const updateParams = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.map((option) => [option.value, users.filter((user) => option.match(user)).length]),
      ) as Record<FilterValue, number>,
    [users],
  );

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const active = FILTERS.find((option) => option.value === filter) ?? FILTERS[0];
    return users
      .filter((user) => active.match(user) && matchesSearch(user, query))
      .sort((a, b) => (a.fullName || a.email).localeCompare(b.fullName || b.email, "fr"));
  }, [filter, search, users]);

  return (
    <>
      <section className="rounded-app-card border border-app-line bg-app-surface">
        <div className="flex flex-col gap-3 border-b border-app-line p-4 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1 lg:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-app-text-muted"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nom, e-mail ou société..."
              aria-label="Rechercher un compte par nom, e-mail ou société"
              className="h-9 w-full rounded-app-control border border-app-line bg-app-field pl-9 pr-3 text-app-sm text-app-text placeholder:text-app-text-muted focus-visible:outline-app"
            />
          </div>

          <div
            role="group"
            aria-label="Filtrer les comptes"
            className="flex flex-wrap items-center gap-1 rounded-app-control border border-app-line p-1"
          >
            {FILTERS.map((option) => {
              const selected = filter === option.value;
              const count = counts[option.value];
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateParams({ filtre: option.value === "tous" ? null : option.value })}
                  className={`inline-flex items-center gap-1.5 rounded-app-control px-3 py-1 text-app-sm transition-colors focus-visible:outline-app ${
                    selected
                      ? "bg-app-surface-hover font-medium text-app-text"
                      : "text-app-text-secondary hover:text-app-text"
                  }`}
                >
                  {option.label}
                  {option.value === "a-valider" && count > 0 ? (
                    <span className="rounded-full bg-pending-soft px-1.5 text-app-xs font-medium text-pending">
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <span className="shrink-0 text-app-sm text-app-text-muted lg:ml-auto">
            {rows.length} compte{rows.length > 1 ? "s" : ""}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-app-sm">
            <thead>
              <tr className="border-b border-app-line text-left text-app-xs text-app-text-muted">
                <th scope="col" className="px-4 py-3 font-medium">
                  Utilisateur
                </th>
                {/* Sur telephone, ces trois colonnes passent sous le nom : un tableau plus
                    large que l'ecran elargissait toute la page, panneau lateral compris. */}
                <th scope="col" className="hidden px-4 py-3 font-medium sm:table-cell">
                  Type
                </th>
                <th scope="col" className="hidden px-4 py-3 font-medium sm:table-cell">
                  Validation
                </th>
                <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">
                  Dernière connexion
                </th>
                <th scope="col" className="w-10 px-4 py-3">
                  <span className="sr-only">Ouvrir</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-app-sm text-app-text-muted">
                    {filter === "a-valider" && !search
                      ? "Aucun compte en attente de validation."
                      : "Aucun compte ne correspond."}
                  </td>
                </tr>
              ) : (
                rows.map((user) => {
                  const online = isRecentlyActive(user.activity);
                  const isSelf = user.id === currentUserId;
                  return (
                    <tr
                      key={user.id}
                      onClick={() => updateParams({ u: user.id })}
                      className="cursor-pointer border-b border-app-line transition-colors last:border-b-0 hover:bg-app-surface-hover"
                    >
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-3">
                          <AvatarBubble avatarUrl={user.avatarUrl} name={user.fullName ?? ""} email={user.email} size={32} />
                          <span className="min-w-0">
                            {/* Le bouton porte le nom : la ligne entiere est cliquable a la souris,
                                lui l'est au clavier. */}
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                updateParams({ u: user.id });
                              }}
                              className="block max-w-full truncate text-left font-medium text-app-text hover:underline focus-visible:outline-app"
                            >
                              {user.fullName || user.email}
                              {isSelf ? <span className="ml-1.5 text-app-xs font-normal text-app-text-muted">(vous)</span> : null}
                            </button>
                            {user.fullName ? (
                              <span className="block truncate text-app-xs text-app-text-muted">{user.email}</span>
                            ) : null}
                            <span className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden">
                              <AdminRoleBadge role={user.role} />
                              {isProfileActionable(user.role) ? (
                                <AdminAccountStatusBadge role={user.role} status={user.professionalStatus} />
                              ) : null}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        <AdminRoleBadge role={user.role} />
                      </td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        <AdminAccountStatusBadge role={user.role} status={user.professionalStatus} />
                      </td>
                      <td className="hidden px-4 py-3 text-app-text-secondary md:table-cell">
                        <span className="flex items-center gap-2">
                          {online ? (
                            <>
                              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-validated" />
                              <span className="sr-only">En ligne : </span>
                            </>
                          ) : null}
                          {formatLastSignIn(user.activity)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-app-text-muted">
                        <ChevronRight aria-hidden="true" className="h-4 w-4" />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <AdminUserPanel
        user={openUser}
        isSelf={openUser?.id === currentUserId}
        actions={actions}
        onClose={() => updateParams({ u: null })}
      />
    </>
  );
}
