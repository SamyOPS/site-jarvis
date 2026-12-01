"use client";

import { useMemo, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";

import { AdminOfferStatusBadge } from "@/components/console/admin/admin-badges";
import { OfferFormFields } from "@/components/dashboard/offers/offer-form-fields";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { formatDateLabel, OFFER_STATUSES } from "@/features/dashboard/admin/helpers";
import type { AdminOfferEditFormState } from "@/features/dashboard/admin/types";
import type { JobOffer } from "@/domain/offers";

const FIELD =
  "rounded-app-control border-app-line bg-app-field text-app-sm text-app-text placeholder:text-app-text-muted focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:outline-app";
const LABEL = "text-app-sm font-medium text-app-text";

const EMPTY_FORM: AdminOfferEditFormState = {
  title: "",
  description: "",
  location: "",
  contract_type: "",
  company_name: "",
  department: "",
  work_mode: "",
  experience_level: "",
  salary_min: "",
  salary_max: "",
  tech_stack: "",
  status: "published",
};

function formFromOffer(offer: JobOffer): AdminOfferEditFormState {
  return {
    title: offer.title ?? "",
    description: offer.description ?? "",
    location: offer.location ?? "",
    contract_type: offer.contract_type ?? "",
    company_name: offer.company_name ?? "",
    department: offer.department ?? "",
    work_mode: offer.work_mode ?? "",
    experience_level: offer.experience_level ?? "",
    salary_min: offer.salary_min?.toString() ?? "",
    salary_max: offer.salary_max?.toString() ?? "",
    tech_stack: offer.tech_stack?.join(", ") ?? "",
    status: offer.status ?? "published",
  };
}

const FILTERS = [{ value: "toutes", label: "Toutes" }, ...OFFER_STATUSES.map((status) => ({ value: status.value, label: `${status.label}s` }))];

/** Edition en cours : `null` = panneau ferme, `id: null` = nouvelle offre. */
type Editor = { id: string | null; form: AdminOfferEditFormState } | null;

/**
 * Offres d'emploi : tableau, filtres par statut, et un panneau lateral pour creer ou
 * modifier une offre. L'ancienne page empilait la liste, un formulaire d'edition deplie
 * DANS la liste et un formulaire de creation toujours ouvert en dessous.
 */
export function AdminOffers({
  offers,
  saving,
  busyOfferId,
  onSave,
  onDelete,
}: {
  offers: JobOffer[];
  saving: boolean;
  busyOfferId: string | null;
  /** Rend `true` si l'offre a ete enregistree : le panneau se ferme alors. */
  onSave: (offerId: string | null, form: AdminOfferEditFormState) => Promise<boolean>;
  onDelete: (offer: JobOffer) => void | Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("toutes");
  const [editor, setEditor] = useState<Editor>(null);

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return offers.filter(
      (offer) =>
        (filter === "toutes" || offer.status === filter) &&
        `${offer.title} ${offer.company_name ?? ""} ${offer.location ?? ""}`.toLowerCase().includes(query),
    );
  }, [filter, offers, search]);

  const setForm: Dispatch<SetStateAction<AdminOfferEditFormState>> = (update) =>
    setEditor((current) =>
      current ? { ...current, form: typeof update === "function" ? update(current.form) : update } : current,
    );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor) return;
    const saved = await onSave(editor.id, editor.form);
    if (saved) setEditor(null);
  };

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
              placeholder="Titre, entreprise ou lieu..."
              aria-label="Rechercher une offre"
              className="h-9 w-full rounded-app-control border border-app-line bg-app-field pl-9 pr-3 text-app-sm text-app-text placeholder:text-app-text-muted focus-visible:outline-app"
            />
          </div>

          <div
            role="group"
            aria-label="Filtrer par statut"
            className="flex flex-wrap items-center gap-1 rounded-app-control border border-app-line p-1"
          >
            {FILTERS.map((option) => {
              const selected = filter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFilter(option.value)}
                  className={`rounded-app-control px-3 py-1 text-app-sm transition-colors focus-visible:outline-app ${
                    selected ? "bg-app-surface-hover font-medium text-app-text" : "text-app-text-secondary hover:text-app-text"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <Button type="button" size="sm" className="lg:ml-auto" onClick={() => setEditor({ id: null, form: EMPTY_FORM })}>
            <Plus aria-hidden="true" className="mr-1.5 h-4 w-4" />
            Nouvelle offre
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-app-sm">
            <thead>
              <tr className="border-b border-app-line text-left text-app-xs text-app-text-muted">
                <th scope="col" className="px-4 py-3 font-medium">Offre</th>
                <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">Lieu</th>
                <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">Contrat</th>
                <th scope="col" className="px-4 py-3 font-medium">Statut</th>
                <th scope="col" className="hidden px-4 py-3 font-medium lg:table-cell">Publiée le</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-app-sm text-app-text-muted">
                    {offers.length === 0 ? "Aucune offre pour l'instant." : "Aucune offre ne correspond."}
                  </td>
                </tr>
              ) : (
                rows.map((offer) => {
                  const busy = busyOfferId === offer.id;
                  return (
                    <tr key={offer.id} className="border-b border-app-line last:border-b-0 hover:bg-app-surface-hover">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setEditor({ id: offer.id, form: formFromOffer(offer) })}
                          className="block text-left font-medium text-app-text hover:underline focus-visible:outline-app"
                        >
                          {offer.title}
                        </button>
                        {offer.company_name ? (
                          <span className="block text-app-xs text-app-text-muted">{offer.company_name}</span>
                        ) : null}
                      </td>
                      <td className="hidden px-4 py-3 text-app-text-secondary md:table-cell">{offer.location || "—"}</td>
                      <td className="hidden px-4 py-3 text-app-text-secondary md:table-cell">{offer.contract_type || "—"}</td>
                      <td className="px-4 py-3">
                        <AdminOfferStatusBadge status={offer.status} />
                      </td>
                      <td className="hidden px-4 py-3 text-app-text-secondary lg:table-cell">{formatDateLabel(offer.published_at)}</td>
                      <td className="px-4 py-3">
                        <span className="flex justify-end gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Modifier ${offer.title}`}
                            disabled={busy}
                            className="h-8 w-8"
                            onClick={() => setEditor({ id: offer.id, form: formFromOffer(offer) })}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Supprimer ${offer.title}`}
                            disabled={busy}
                            className="h-8 w-8 text-rejected hover:bg-rejected-soft hover:text-rejected"
                            onClick={() => void onDelete(offer)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Sheet open={editor !== null} onOpenChange={(open) => (open ? null : setEditor(null))}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto border-app-line bg-app-surface p-0 text-app-text sm:max-w-xl"
        >
          {editor ? (
            <form onSubmit={(event) => void submit(event)} className="flex min-h-full flex-col">
              <div className="px-6 pb-4 pt-8">
                <SheetTitle className="text-app-lg font-semibold text-app-text">
                  {editor.id ? "Modifier l'offre" : "Nouvelle offre"}
                </SheetTitle>
                <SheetDescription className="mt-1 text-app-sm text-app-text-secondary">
                  Seuls le titre et la description sont obligatoires.
                </SheetDescription>
              </div>

              <div className="flex-1 space-y-4 border-t border-app-line px-6 py-5">
                <div className="space-y-2">
                  <label htmlFor="admin-offer-status" className={LABEL}>
                    Statut
                  </label>
                  <select
                    id="admin-offer-status"
                    value={editor.form.status}
                    onChange={(event) => setForm((form) => ({ ...form, status: event.target.value }))}
                    className={`h-10 w-full border px-3 ${FIELD}`}
                  >
                    {OFFER_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-app-xs text-app-text-muted">
                    Seules les offres publiées apparaissent sur le site.
                  </p>
                </div>

                <OfferFormFields
                  form={editor.form}
                  setForm={setForm}
                  idPrefix="admin-"
                  showCompanyName
                  inputClassName={FIELD}
                  labelClassName={LABEL}
                />
              </div>

              <div className="sticky bottom-0 flex justify-end gap-2 border-t border-app-line bg-app-surface px-6 py-4">
                <Button type="button" variant="outline" onClick={() => setEditor(null)}>
                  Annuler
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Enregistrement..." : editor.id ? "Enregistrer" : "Créer l'offre"}
                </Button>
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
