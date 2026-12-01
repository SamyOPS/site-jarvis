"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import { AvatarBubble } from "@/components/console/avatar-bubble";
import { ConsoleConfirmDialog, type ConsoleConfirmRequest } from "@/components/console/feedback/confirm-dialog";
import { Button } from "@/components/ui/button";
import type {
  AdminAssignmentUser,
  AdminDocumentType,
  AdminRhAssignmentsByRh,
  AdminRhTypeRestrictions,
  AdminRhTypeRestrictionsByRh,
} from "@/features/dashboard/admin/types";

function sameSet(a: string[], b: string[]) {
  return a.length === b.length && a.every((value) => b.includes(value));
}

/** Le brouillon differe-t-il de ce qui est enregistre pour ce RH ? */
function isDirty(
  employeeIds: string[],
  restrictions: AdminRhTypeRestrictions,
  savedIds: string[],
  savedRestrictions: AdminRhTypeRestrictions,
) {
  if (!sameSet(employeeIds, savedIds)) return true;
  return employeeIds.some((id) => !sameSet(restrictions[id] ?? [], savedRestrictions[id] ?? []));
}

const nameOf = (user: AdminAssignmentUser) => user.full_name || user.email;

/**
 * Affectations : quel RH suit quels collaborateurs, et, au besoin, pour quels types de
 * documents seulement.
 *
 * L'equipe RH a gauche, les collaborateurs du RH choisi a droite. Rien n'est enregistre
 * avant « Enregistrer » ; la barre d'enregistrement n'apparait que s'il y a quelque chose
 * a enregistrer, et changer de RH avec des modifications en cours demande confirmation.
 */
export function AdminAssignments({
  rhs,
  employees,
  documentTypes,
  assignmentsByRh,
  restrictionsByRh,
  selectedRhId,
  selectedEmployeeIds,
  selectedRestrictions,
  loading,
  saving,
  onSelectRh,
  onToggleEmployee,
  onToggleType,
  onReset,
  onSave,
}: {
  rhs: AdminAssignmentUser[];
  employees: AdminAssignmentUser[];
  documentTypes: AdminDocumentType[];
  assignmentsByRh: AdminRhAssignmentsByRh;
  restrictionsByRh: AdminRhTypeRestrictionsByRh;
  selectedRhId: string;
  selectedEmployeeIds: string[];
  selectedRestrictions: AdminRhTypeRestrictions;
  loading: boolean;
  saving: boolean;
  onSelectRh: (rhId: string) => void;
  onToggleEmployee: (employeeId: string) => void;
  onToggleType: (employeeId: string, documentTypeId: string) => void;
  onReset: () => void;
  onSave: () => void | Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [confirmRequest, setConfirmRequest] = useState<ConsoleConfirmRequest | null>(null);

  const selectedRh = rhs.find((rh) => rh.id === selectedRhId) ?? null;
  const dirty = selectedRhId
    ? isDirty(
        selectedEmployeeIds,
        selectedRestrictions,
        assignmentsByRh[selectedRhId] ?? [],
        restrictionsByRh[selectedRhId] ?? {},
      )
    : false;

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    // Les collaborateurs suivis d'abord : c'est l'etat qu'on vient relire. L'ordre suit ce
    // qui est ENREGISTRE, pas les cases cochees en direct — sinon une ligne sauterait sous
    // le curseur au moment du clic.
    const saved = assignmentsByRh[selectedRhId] ?? [];
    return employees
      .filter((employee) => `${employee.full_name ?? ""} ${employee.email}`.toLowerCase().includes(query))
      .sort((a, b) => {
        const assignedDelta = Number(saved.includes(b.id)) - Number(saved.includes(a.id));
        return assignedDelta || nameOf(a).localeCompare(nameOf(b), "fr");
      });
  }, [assignmentsByRh, employees, search, selectedRhId]);

  const selectRh = (rhId: string) => {
    if (rhId === selectedRhId) return;
    if (!dirty) {
      setExpanded([]);
      onSelectRh(rhId);
      return;
    }
    setConfirmRequest({
      title: "Abandonner les modifications ?",
      description: `Les changements faits pour ${selectedRh ? nameOf(selectedRh) : "ce RH"} ne sont pas enregistrés.`,
      confirmLabel: "Abandonner",
      tone: "danger",
      onConfirm: () => {
        setExpanded([]);
        onReset();
        onSelectRh(rhId);
      },
    });
  };

  if (!loading && rhs.length === 0) {
    return (
      <section className="rounded-app-card border border-app-line bg-app-surface p-8 text-center">
        <p className="text-app-md font-semibold text-app-text">Aucun compte RH</p>
        <p className="mt-2 text-app-sm text-app-text-secondary">
          Donne le type « RH » à un compte depuis{" "}
          <Link href="/dashboard/admin/utilisateurs" className="font-medium text-app-accent-fg hover:underline">
            Utilisateurs
          </Link>{" "}
          pour pouvoir lui affecter des collaborateurs.
        </p>
      </section>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <section className="rounded-app-card border border-app-line bg-app-surface p-2">
          <h2 className="px-3 pb-2 pt-3 text-app-xs font-semibold uppercase tracking-wide text-app-text-muted">
            Équipe RH
          </h2>
          <ul className="space-y-1">
            {rhs.map((rh) => {
              const selected = rh.id === selectedRhId;
              const count = (assignmentsByRh[rh.id] ?? []).length;
              return (
                <li key={rh.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectRh(rh.id)}
                    className={`flex w-full items-center gap-3 rounded-app-control px-3 py-2.5 text-left transition-colors focus-visible:outline-app ${
                      selected ? "bg-app-surface-hover" : "hover:bg-app-surface-hover"
                    }`}
                  >
                    <AvatarBubble name={rh.full_name ?? ""} email={rh.email} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-app-sm ${selected ? "font-semibold text-app-text" : "font-medium text-app-text"}`}>
                        {nameOf(rh)}
                      </span>
                      <span className="block truncate text-app-xs text-app-text-muted">
                        {count === 0 ? "Aucun collaborateur" : `${count} collaborateur${count > 1 ? "s" : ""}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="flex min-w-0 flex-col rounded-app-card border border-app-line bg-app-surface">
          <div className="border-b border-app-line p-5">
            <h2 className="text-app-md font-semibold text-app-text">
              {selectedRh ? `Collaborateurs suivis par ${nameOf(selectedRh)}` : "Collaborateurs"}
            </h2>
            <p className="mt-1 text-app-sm text-app-text-secondary">
              Coche les collaborateurs dont ce RH gère les documents. Il voit tous leurs types de
              documents, sauf si tu en restreins la liste.
            </p>
            <div className="relative mt-4 max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-app-text-muted"
              />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Rechercher un collaborateur..."
                aria-label="Rechercher un collaborateur"
                className="h-9 w-full rounded-app-control border border-app-line bg-app-field pl-9 pr-3 text-app-sm text-app-text placeholder:text-app-text-muted focus-visible:outline-app"
              />
            </div>
          </div>

          <ul className="divide-y divide-app-line">
            {rows.length === 0 ? (
              <li className="px-5 py-10 text-center text-app-sm text-app-text-muted">
                {employees.length === 0 ? "Aucun collaborateur." : "Aucun collaborateur ne correspond."}
              </li>
            ) : (
              rows.map((employee) => {
                const assigned = selectedEmployeeIds.includes(employee.id);
                const allowed = selectedRestrictions[employee.id] ?? [];
                const open = expanded.includes(employee.id);
                const disabled = loading || saving || !selectedRhId;
                return (
                  <li key={employee.id} className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <input
                        id={`assign-${employee.id}`}
                        type="checkbox"
                        checked={assigned}
                        disabled={disabled}
                        onChange={() => {
                          if (assigned) setExpanded((previous) => previous.filter((id) => id !== employee.id));
                          onToggleEmployee(employee.id);
                        }}
                        className="h-4 w-4 shrink-0 accent-app-accent"
                      />
                      <AvatarBubble name={employee.full_name ?? ""} email={employee.email} size={28} />
                      <label htmlFor={`assign-${employee.id}`} className="min-w-0 flex-1 cursor-pointer">
                        <span className="block truncate text-app-sm font-medium text-app-text">{nameOf(employee)}</span>
                        {employee.full_name ? (
                          <span className="block truncate text-app-xs text-app-text-muted">{employee.email}</span>
                        ) : null}
                        {assigned ? (
                          <span className="block text-app-xs text-app-text-secondary">
                            {allowed.length === 0
                              ? "Tous les documents"
                              : `${allowed.length} type${allowed.length > 1 ? "s" : ""} de document`}
                          </span>
                        ) : null}
                      </label>
                      {assigned ? (
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() =>
                            setExpanded((previous) =>
                              open ? previous.filter((id) => id !== employee.id) : [...previous, employee.id],
                            )
                          }
                          className="shrink-0 rounded-app-control px-2 py-1 text-app-xs font-medium text-app-accent-fg transition-colors hover:bg-app-surface-hover focus-visible:outline-app"
                        >
                          {open ? "Fermer" : "Restreindre"}
                        </button>
                      ) : null}
                    </div>

                    {assigned && open ? (
                      <div className="mt-3 rounded-app-control bg-app-surface-hover p-3 sm:ml-7">
                        <p className="text-app-xs text-app-text-secondary">
                          {allowed.length === 0
                            ? "Aucune restriction : ce RH voit tous les types de documents. Sélectionne-en pour limiter."
                            : "Ce RH ne verra et ne gérera que les types sélectionnés pour ce collaborateur."}
                        </p>
                        {documentTypes.length === 0 ? (
                          <p className="mt-2 text-app-xs text-app-text-muted">Aucun type de document actif.</p>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {documentTypes.map((documentType) => {
                              const active = allowed.includes(documentType.id);
                              return (
                                <button
                                  key={documentType.id}
                                  type="button"
                                  aria-pressed={active}
                                  disabled={disabled}
                                  onClick={() => onToggleType(employee.id, documentType.id)}
                                  className={`rounded-full border px-2.5 py-1 text-app-xs transition-colors focus-visible:outline-app ${
                                    active
                                      ? "border-app-accent bg-app-accent-soft font-medium text-app-accent-fg"
                                      : "border-app-line bg-app-surface text-app-text-secondary hover:text-app-text"
                                  }`}
                                >
                                  {documentType.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })
            )}
          </ul>

          {dirty ? (
            <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-app-line bg-app-surface px-5 py-3">
              <p className="text-app-sm text-app-text-secondary">
                <span className="font-medium text-app-text">
                  {selectedEmployeeIds.length} collaborateur{selectedEmployeeIds.length > 1 ? "s" : ""}
                </span>{" "}
                · modifications non enregistrées
              </p>
              <div className="ml-auto flex gap-2">
                <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onReset}>
                  Annuler
                </Button>
                <Button type="button" size="sm" disabled={saving} onClick={() => void onSave()}>
                  {saving ? "Enregistrement..." : "Enregistrer"}
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <ConsoleConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
    </>
  );
}
