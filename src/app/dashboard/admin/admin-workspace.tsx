"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { CircleCheck, CircleX, X } from "lucide-react";

import { ConsoleShell } from "@/components/console/shell/console-shell";
import type { ConsoleNotification } from "@/components/console/shell/console-notifications";
import { ConsoleLoadingSkeleton } from "@/components/console/feedback/loading-skeleton";
import {
  ConsoleConfirmDialog,
  type ConsoleConfirmRequest,
} from "@/components/console/feedback/confirm-dialog";
import { AdminOverview } from "@/components/console/admin/admin-overview";
import { AdminUsers } from "@/components/console/admin/admin-users";
import { AdminAssignments } from "@/components/console/admin/admin-assignments";
import { AdminOffers } from "@/components/console/admin/admin-offers";
import { forceClientSignOut, safeGetClientSession } from "@/lib/client-auth";
import { browserSupabase as supabase } from "@/lib/supabase-browser";
import { buildUniqueOfferSlug } from "@/domain/slug";
import { displayNameFromMetadata } from "@/domain/profiles";
import type { JobOffer } from "@/domain/offers";
import { runAdminAction } from "@/features/dashboard/admin/run-admin-action";
import { isAwaitingValidation, roleLabel } from "@/features/dashboard/admin/helpers";
import type {
  AdminAssignmentUser,
  AdminDocumentType,
  AdminOfferEditFormState,
  AdminRhAssignmentsByRh,
  AdminRhTypeRestrictions,
  AdminRhTypeRestrictionsByRh,
  AdminUserActions,
  AdminUserActivityRow,
  AdminUserView,
} from "@/features/dashboard/admin/types";

export type AdminSection = "overview" | "users" | "assignments" | "offers";

type ProfileRecord = {
  id: string;
  email: string;
  full_name: string | null;
  role: string | null;
  professional_status: string | null;
  company_name: string | null;
  avatar_url: string | null;
};

type Notice = { tone: "success" | "error"; message: string } | null;

const PROFILE_COLUMNS = "id,email,full_name,role,professional_status,company_name,avatar_url";
const OFFER_COLUMNS =
  "id,title,company_name,status,location,contract_type,description,department,work_mode,experience_level,salary_min,salary_max,tech_stack,published_at";

const DESCRIPTIONS: Record<AdminSection, string> = {
  overview: "Ce qui attend ta décision, puis l'état des comptes.",
  users: "Tous les comptes. Clique sur un compte pour le valider, changer son type ou le gérer.",
  assignments: "Choisis les collaborateurs dont chaque RH gère les documents.",
  offers: "Les offres d'emploi. Seules les offres publiées apparaissent sur le site.",
};

const STATUS_DONE: Record<"pending" | "verified" | "rejected", string> = {
  verified: "validé : il a maintenant accès à son espace",
  rejected: "refusé",
  pending: "remis en attente",
};

/**
 * Espace administrateur, dans la console.
 *
 * Remplace la page unique /dashboard, qui empilait profil, comptes, affectations, offres et
 * notes techniques. La logique metier est celle de l'ancienne page — memes routes serveur
 * (/api/admin/...), memes gardes ; seuls l'organisation en pages et la presentation
 * changent. Une section par route : /dashboard/admin, /utilisateurs, /affectations, /offres.
 */
export function AdminWorkspace({ section }: { section: AdminSection }) {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] = useState<ProfileRecord | null>(null);
  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const [activityByUserId, setActivityByUserId] = useState<Record<string, AdminUserActivityRow>>({});
  const [offers, setOffers] = useState<JobOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConsoleConfirmRequest | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [rhs, setRhs] = useState<AdminAssignmentUser[]>([]);
  const [employees, setEmployees] = useState<AdminAssignmentUser[]>([]);
  const [documentTypes, setDocumentTypes] = useState<AdminDocumentType[]>([]);
  const [assignmentsByRh, setAssignmentsByRh] = useState<AdminRhAssignmentsByRh>({});
  const [restrictionsByRh, setRestrictionsByRh] = useState<AdminRhTypeRestrictionsByRh>({});
  const [selectedRhId, setSelectedRhId] = useState("");
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [selectedRestrictions, setSelectedRestrictions] = useState<AdminRhTypeRestrictions>({});
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const [assignmentSaving, setAssignmentSaving] = useState(false);

  const [offerSaving, setOfferSaving] = useState(false);
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);

  /*
    Le jeton capture au chargement expire au bout d'une heure alors que la page reste
    ouverte : on le redemande au moment de chaque appel — Supabase le rafraichit s'il a
    expire.
  */
  const getFreshAccessToken = useCallback(async () => {
    if (!supabase) return null;
    const { session } = await safeGetClientSession(supabase);
    return session?.access_token ?? null;
  }, []);

  const loadAssignments = useCallback(async (accessToken: string) => {
    setAssignmentLoading(true);
    const response = await fetch("/api/admin/rh-collaborators", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
      rhs?: AdminAssignmentUser[];
      employees?: AdminAssignmentUser[];
      documentTypes?: AdminDocumentType[];
      assignments?: AdminRhAssignmentsByRh;
      restrictions?: AdminRhTypeRestrictionsByRh;
    } | null;
    setAssignmentLoading(false);
    if (!response.ok) {
      setNotice({ tone: "error", message: payload?.error ?? "Chargement des affectations impossible." });
      return;
    }
    setRhs(payload?.rhs ?? []);
    setEmployees(payload?.employees ?? []);
    setDocumentTypes(payload?.documentTypes ?? []);
    setAssignmentsByRh(payload?.assignments ?? {});
    setRestrictionsByRh(payload?.restrictions ?? {});
  }, []);

  const loadActivity = useCallback(async (accessToken: string) => {
    const response = await fetch("/api/admin/users/activity", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
      items?: AdminUserActivityRow[];
    } | null;
    if (!response.ok) {
      setNotice({ tone: "error", message: payload?.error ?? "Chargement de l'activité des comptes impossible." });
      return;
    }
    setActivityByUserId(Object.fromEntries((payload?.items ?? []).map((item) => [item.userId, item])));
  }, []);

  useEffect(() => {
    if (!supabase) {
      setNotice({ tone: "error", message: "Configuration Supabase manquante." });
      setLoading(false);
      return;
    }
    const client = supabase;
    let cancelled = false;

    const load = async () => {
      const { session } = await safeGetClientSession(client);
      if (!session) {
        router.push("/auth");
        return;
      }

      const { data: profile } = await client
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", session.user.id)
        .single();
      if (cancelled) return;
      if (!profile || profile.role !== "admin") {
        router.push("/auth");
        return;
      }
      setUser(session.user);
      setAdminProfile(profile as ProfileRecord);

      // Tout part en parallele : l'ancienne page enchainait ces chargements un par un.
      const [profilesResult, offersResult] = await Promise.all([
        client.from("profiles").select(PROFILE_COLUMNS).order("email", { ascending: true }),
        client.from("job_offers").select(OFFER_COLUMNS).order("published_at", { ascending: false, nullsFirst: false }),
        loadAssignments(session.access_token),
        loadActivity(session.access_token),
      ]);
      if (cancelled) return;

      if (profilesResult.error || offersResult.error) {
        setNotice({
          tone: "error",
          message: profilesResult.error?.message ?? offersResult.error?.message ?? "Chargement impossible.",
        });
      }
      setProfiles((profilesResult.data ?? []) as ProfileRecord[]);
      setOffers((offersResult.data ?? []) as JobOffer[]);
      setLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [loadActivity, loadAssignments, router]);

  /* ---------------------------------------------------------------- Comptes */

  const avatarUrlOf = useCallback((path: string | null) => {
    if (!path || !supabase) return null;
    return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  }, []);

  const users: AdminUserView[] = useMemo(
    () =>
      profiles.map((profile) => ({
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
        role: profile.role,
        professionalStatus: profile.professional_status,
        companyName: profile.company_name,
        avatarUrl: avatarUrlOf(profile.avatar_url),
        activity: activityByUserId[profile.id],
      })),
    [activityByUserId, avatarUrlOf, profiles],
  );

  const updateProfile = (id: string, patch: Partial<ProfileRecord>) =>
    setProfiles((previous) => previous.map((profile) => (profile.id === id ? { ...profile, ...patch } : profile)));

  const nameOf = (target: AdminUserView) => target.fullName || target.email;

  const changeStatus = async (target: AdminUserView, status: "pending" | "verified" | "rejected") => {
    setBusyUserId(target.id);
    setNotice(null);
    // Ce statut ouvre l'acces aux routes metier : il passe par la route admin, qui valide
    // la valeur et interdit de modifier son propre compte.
    const result = await runAdminAction(
      getFreshAccessToken,
      `/api/admin/users/${encodeURIComponent(target.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalStatus: status }),
      },
      {
        expiredSession: "Session expirée. Reconnecte-toi pour changer un statut de compte.",
        failure: "Changement de statut impossible",
      },
    );
    setBusyUserId(null);
    if (!result.ok) {
      setNotice({ tone: "error", message: result.message });
      return;
    }
    updateProfile(target.id, { professional_status: status });
    setNotice({ tone: "success", message: `Compte de ${nameOf(target)} ${STATUS_DONE[status]}.` });
  };

  const applyRole = async (target: AdminUserView, role: string) => {
    setBusyUserId(target.id);
    setNotice(null);
    const result = await runAdminAction(
      getFreshAccessToken,
      `/api/admin/users/${encodeURIComponent(target.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      },
      {
        expiredSession: "Session expirée. Reconnecte-toi pour changer un type de compte.",
        failure: "Changement de type de compte impossible",
      },
    );
    setBusyUserId(null);
    if (!result.ok) {
      setNotice({ tone: "error", message: result.message });
      return;
    }
    updateProfile(target.id, { role });
    setNotice({ tone: "success", message: `${nameOf(target)} est maintenant : ${roleLabel(role)}.` });
    // Les listes RH / collaborateurs des affectations viennent d'une autre requete.
    await loadAssignments(result.accessToken);
  };

  const changeRole = (target: AdminUserView, role: string) => {
    if (role === (target.role ?? "")) return;
    // Seul changement qui ouvre tout le back-office : confirmation explicite.
    if (role === "admin") {
      setConfirmRequest({
        title: "Donner les droits administrateur ?",
        description: `${nameOf(target)} aura accès à la gestion de tous les comptes, des affectations et des offres.`,
        confirmLabel: "Donner les droits",
        tone: "danger",
        onConfirm: () => applyRole(target, role),
      });
      return;
    }
    void applyRole(target, role);
  };

  const resetPassword = async (target: AdminUserView, password: string) => {
    setBusyUserId(target.id);
    setNotice(null);
    const result = await runAdminAction<{ error?: string; warning?: string | null }>(
      getFreshAccessToken,
      `/api/admin/users/${encodeURIComponent(target.id)}/password`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      },
      {
        expiredSession: "Session expirée. Reconnecte-toi pour réinitialiser un mot de passe.",
        failure: "Réinitialisation du mot de passe impossible",
      },
    );
    setBusyUserId(null);
    if (!result.ok) {
      setNotice({ tone: "error", message: result.message });
      return false;
    }
    // La fermeture des sessions peut echouer alors que le mot de passe est bien change : on
    // le dit, plutot qu'un succes qui laisserait croire l'acces coupe.
    const warning = result.payload?.warning;
    setNotice(
      warning
        ? { tone: "error", message: `Mot de passe de ${nameOf(target)} changé, mais ${warning}` }
        : {
            tone: "success",
            message: `Mot de passe de ${nameOf(target)} changé, ses sessions ouvertes sont fermées.`,
          },
    );
    return true;
  };

  const deleteUser = (target: AdminUserView) => {
    setConfirmRequest({
      title: "Supprimer ce compte ?",
      description: `Le compte de ${nameOf(target)} (${target.email}) sera supprimé définitivement. Cette action est irréversible.`,
      confirmLabel: "Supprimer le compte",
      tone: "danger",
      onConfirm: async () => {
        setBusyUserId(target.id);
        setNotice(null);
        const result = await runAdminAction(
          getFreshAccessToken,
          `/api/admin/users/${encodeURIComponent(target.id)}`,
          { method: "DELETE" },
          {
            expiredSession: "Session expirée. Reconnecte-toi pour supprimer un compte.",
            failure: "Suppression du compte impossible",
          },
        );
        setBusyUserId(null);
        if (!result.ok) {
          setNotice({ tone: "error", message: result.message });
          return;
        }
        setProfiles((previous) => previous.filter((profile) => profile.id !== target.id));
        setRhs((previous) => previous.filter((rh) => rh.id !== target.id));
        setEmployees((previous) => previous.filter((employee) => employee.id !== target.id));
        setAssignmentsByRh((previous) =>
          Object.fromEntries(
            Object.entries(previous)
              .filter(([rhId]) => rhId !== target.id)
              .map(([rhId, ids]) => [rhId, ids.filter((id) => id !== target.id)]),
          ),
        );
        setNotice({ tone: "success", message: `Compte de ${nameOf(target)} supprimé.` });
      },
    });
  };

  const userActions: AdminUserActions = {
    onStatusChange: changeStatus,
    onRoleChange: changeRole,
    onResetPassword: resetPassword,
    onDelete: deleteUser,
    busyUserId,
  };

  /* ----------------------------------------------------------- Affectations */

  // Premier RH choisi d'office ; un RH disparu (type change, compte supprime) est remplace.
  useEffect(() => {
    if (!rhs.length) {
      setSelectedRhId("");
      return;
    }
    if (!rhs.some((rh) => rh.id === selectedRhId)) setSelectedRhId(rhs[0].id);
  }, [rhs, selectedRhId]);

  const resetAssignmentDraft = useCallback(() => {
    setSelectedEmployeeIds(selectedRhId ? (assignmentsByRh[selectedRhId] ?? []) : []);
    setSelectedRestrictions(selectedRhId ? (restrictionsByRh[selectedRhId] ?? {}) : {});
  }, [assignmentsByRh, restrictionsByRh, selectedRhId]);

  useEffect(() => {
    resetAssignmentDraft();
  }, [resetAssignmentDraft]);

  const toggleEmployee = (employeeId: string) => {
    setSelectedEmployeeIds((previous) => {
      if (!previous.includes(employeeId)) return [...previous, employeeId];
      // Un collaborateur retire perd aussi ses restrictions de types.
      setSelectedRestrictions((restrictions) => {
        if (!(employeeId in restrictions)) return restrictions;
        const next = { ...restrictions };
        delete next[employeeId];
        return next;
      });
      return previous.filter((id) => id !== employeeId);
    });
  };

  const toggleType = (employeeId: string, documentTypeId: string) => {
    setSelectedRestrictions((previous) => {
      const current = previous[employeeId] ?? [];
      const next = current.includes(documentTypeId)
        ? current.filter((id) => id !== documentTypeId)
        : [...current, documentTypeId];
      return { ...previous, [employeeId]: next };
    });
  };

  const saveAssignments = async () => {
    if (!selectedRhId) return;
    setAssignmentSaving(true);
    setNotice(null);
    const result = await runAdminAction(
      getFreshAccessToken,
      "/api/admin/rh-collaborators",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rhId: selectedRhId,
          employeeIds: selectedEmployeeIds,
          restrictions: selectedRestrictions,
        }),
      },
      {
        expiredSession: "Session expirée. Reconnecte-toi pour enregistrer les affectations.",
        failure: "Enregistrement des affectations impossible",
      },
    );
    setAssignmentSaving(false);
    if (!result.ok) {
      setNotice({ tone: "error", message: result.message });
      return;
    }
    const persistedRestrictions = Object.fromEntries(
      selectedEmployeeIds
        .map((id) => [id, selectedRestrictions[id] ?? []] as const)
        .filter(([, typeIds]) => typeIds.length > 0),
    );
    setAssignmentsByRh((previous) => ({ ...previous, [selectedRhId]: selectedEmployeeIds }));
    setRestrictionsByRh((previous) => ({ ...previous, [selectedRhId]: persistedRestrictions }));
    const rh = rhs.find((item) => item.id === selectedRhId);
    setNotice({ tone: "success", message: `Affectations de ${rh?.full_name || rh?.email || "ce RH"} enregistrées.` });
  };

  const unassignedEmployees = useMemo(() => {
    const assigned = new Set(Object.values(assignmentsByRh).flat());
    return users.filter((candidate) => candidate.role === "salarie" && !assigned.has(candidate.id));
  }, [assignmentsByRh, users]);

  /* ----------------------------------------------------------------- Offres */

  const saveOffer = async (offerId: string | null, form: AdminOfferEditFormState) => {
    if (!supabase || !adminProfile) return false;
    setOfferSaving(true);
    setNotice(null);

    const fields = {
      title: form.title,
      description: form.description,
      location: form.location || null,
      contract_type: form.contract_type || null,
      company_name: form.company_name || null,
      department: form.department || null,
      work_mode: form.work_mode || null,
      experience_level: form.experience_level || null,
      salary_min: form.salary_min ? Number(form.salary_min) : null,
      salary_max: form.salary_max ? Number(form.salary_max) : null,
      tech_stack: form.tech_stack
        ? form.tech_stack.split(",").map((item) => item.trim()).filter(Boolean)
        : null,
      status: form.status || "published",
    };

    if (offerId) {
      const previous = offers.find((offer) => offer.id === offerId);
      // Une offre publiee pour la premiere fois recoit sa date de publication.
      const publishedAt =
        fields.status === "published" && !previous?.published_at ? new Date().toISOString() : previous?.published_at ?? null;
      const { error } = await supabase
        .from("job_offers")
        .update({ ...fields, published_at: publishedAt })
        .eq("id", offerId);
      setOfferSaving(false);
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return false;
      }
      setOffers((list) =>
        list.map((offer) => (offer.id === offerId ? { ...offer, ...fields, published_at: publishedAt } : offer)),
      );
      setNotice({ tone: "success", message: `Offre « ${fields.title} » enregistrée.` });
      return true;
    }

    const { data, error } = await supabase
      .from("job_offers")
      .insert({
        ...fields,
        slug: buildUniqueOfferSlug(fields.title),
        company_name: fields.company_name ?? adminProfile.company_name ?? null,
        created_by: adminProfile.id,
        published_at: fields.status === "published" ? new Date().toISOString() : null,
      })
      .select(OFFER_COLUMNS)
      .single();
    setOfferSaving(false);
    if (error) {
      setNotice({ tone: "error", message: error.message });
      return false;
    }
    if (data) setOffers((list) => [data as JobOffer, ...list]);
    setNotice({ tone: "success", message: `Offre « ${fields.title} » créée.` });
    return true;
  };

  const deleteOffer = (offer: JobOffer) => {
    setConfirmRequest({
      title: "Supprimer cette offre ?",
      description: `L'offre « ${offer.title} » sera supprimée définitivement. Pour la retirer du site sans la perdre, passe-la plutôt en « Archivée ».`,
      confirmLabel: "Supprimer l'offre",
      tone: "danger",
      onConfirm: async () => {
        if (!supabase) return;
        setBusyOfferId(offer.id);
        setNotice(null);
        const { error } = await supabase.from("job_offers").delete().eq("id", offer.id);
        setBusyOfferId(null);
        if (error) {
          setNotice({ tone: "error", message: error.message });
          return;
        }
        setOffers((list) => list.filter((item) => item.id !== offer.id));
        setNotice({ tone: "success", message: `Offre « ${offer.title} » supprimée.` });
      },
    });
  };

  /* ------------------------------------------------------------------ Rendu */

  const handleSignOut = async () => {
    if (!supabase) return;
    await forceClientSignOut(supabase);
    window.location.href = "/auth?logged_out=1";
  };

  // La cloche de la barre superieure : les comptes qui attendent une validation.
  const notifications: ConsoleNotification[] = users.filter(isAwaitingValidation).map((target) => ({
    id: target.id,
    title: nameOf(target),
    description: `Compte ${roleLabel(target.role).toLowerCase()} à valider`,
    href: `/dashboard/admin/utilisateurs?u=${encodeURIComponent(target.id)}`,
  }));

  const displayName =
    adminProfile?.full_name || displayNameFromMetadata(user?.user_metadata) || adminProfile?.email || "Administrateur";

  return (
    <ConsoleShell
      role="admin"
      displayName={displayName}
      email={adminProfile?.email ?? user?.email ?? "-"}
      onSignOut={handleSignOut}
      pageDescription={DESCRIPTIONS[section]}
      notifications={notifications}
    >
      <div className={loading ? "hidden" : "space-y-4"}>
        {notice ? (
          <div
            role={notice.tone === "error" ? "alert" : "status"}
            className={`flex items-start gap-3 rounded-app-card border px-4 py-3 text-app-sm ${
              notice.tone === "error"
                ? "border-rejected-line bg-rejected-soft text-rejected"
                : "border-validated-line bg-validated-soft text-validated"
            }`}
          >
            {notice.tone === "error" ? (
              <CircleX aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <p className="flex-1">{notice.message}</p>
            <button
              type="button"
              aria-label="Fermer le message"
              onClick={() => setNotice(null)}
              className="shrink-0 rounded-app-control opacity-70 hover:opacity-100 focus-visible:outline-app"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {section === "overview" ? (
          <AdminOverview
            users={users}
            publishedOffersCount={offers.filter((offer) => offer.status === "published").length}
            unassignedEmployees={unassignedEmployees}
            actions={userActions}
          />
        ) : null}

        {section === "users" ? (
          <AdminUsers users={users} currentUserId={user?.id ?? null} actions={userActions} />
        ) : null}

        {section === "assignments" ? (
          <AdminAssignments
            rhs={rhs}
            employees={employees}
            documentTypes={documentTypes}
            assignmentsByRh={assignmentsByRh}
            restrictionsByRh={restrictionsByRh}
            selectedRhId={selectedRhId}
            selectedEmployeeIds={selectedEmployeeIds}
            selectedRestrictions={selectedRestrictions}
            loading={assignmentLoading}
            saving={assignmentSaving}
            onSelectRh={setSelectedRhId}
            onToggleEmployee={toggleEmployee}
            onToggleType={toggleType}
            onReset={resetAssignmentDraft}
            onSave={saveAssignments}
          />
        ) : null}

        {section === "offers" ? (
          <AdminOffers
            offers={offers}
            saving={offerSaving}
            busyOfferId={busyOfferId}
            onSave={saveOffer}
            onDelete={deleteOffer}
          />
        ) : null}
      </div>

      {loading ? (
        <ConsoleLoadingSkeleton label="Chargement des données..." showStats={section === "overview"} />
      ) : null}

      <ConsoleConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
    </ConsoleShell>
  );
}
