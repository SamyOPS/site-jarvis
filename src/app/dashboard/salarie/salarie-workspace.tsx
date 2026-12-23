"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import type { LeaveRequestPayload } from "@/components/dashboard/salarie/leave-request-editor";
import { ConsoleLoadingSkeleton } from "@/components/console/feedback/loading-skeleton";
import { ConsoleShell } from "@/components/console/shell/console-shell";
import { ConsoleShellPlaceholder } from "@/components/console/shell/console-shell-placeholder";
import { SalarieDocumentsSection } from "@/components/dashboard/salarie-documents-section";
import { SalarieOffersSection } from "@/components/dashboard/salarie-offers-section";
import { SalarieOverviewSection } from "@/components/dashboard/salarie-overview-section";
import type { ConsoleNotification } from "@/components/console/shell/console-notifications";
import {
  ConsoleResultDialog,
  type ConsoleResult,
} from "@/components/console/feedback/result-dialog";
import { StatusNotice } from "@/components/dashboard/status-notice";
import { Button } from "@/components/ui/button";
import { useDocumentFolders } from "@/features/dashboard/documents/use-document-folders";
import { useDocumentPreview } from "@/features/dashboard/documents/use-document-preview";
import { createAuthorizedFetch, getFreshAccessToken } from "@/lib/dashboard-api";
import { useSalarieBilling } from "@/features/account/use-salarie-billing";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  buildCalendarCells,
  craEntryHours,
  formatCraEntryDateLabel,
  shiftMonthInputValue,
  sortCraEntries,
  WEEKDAY_LABELS,
} from "@/domain/cra";
import { useCraEditor } from "@/features/dashboard/cra/use-cra-editor";
import { useDocumentFilters } from "@/features/dashboard/documents/document-filters";
import type { SalarieWorkspaceRouteProps } from "@/features/dashboard/salarie/navigation";
import type {
  CraSummaryRow,
  SalarieDocumentRow as DocumentRow,
  SalarieRequestRow as RequestRow,
} from "@/features/dashboard/salarie/types";
import type { TimeUnit } from "@/domain/common";
import { isPayslipDocumentLabel, normalizeDocumentLabel } from "@/domain/documents";
import type {
  DocumentRequestStatus,
  DocumentStatus,
  DocumentTypeRow,
} from "@/domain/documents";
import { displayNameFromMetadata, type ProfileRow } from "@/domain/profiles";
import { formatDate, formatMonth, normalizeJoinOne } from "@/lib/dashboard-formatters";
import { browserSupabase as supabase } from "@/lib/supabase-browser";
import { forceClientSignOut, safeGetClientSession } from "@/lib/client-auth";
import { resetAppearanceHydration } from "@/features/account/appearance-store";
import { resetAccountIdentity } from "@/features/account/identity-store";

function toInvoiceAmount(value: string) {
  return value.trim() === "" ? 0 : Number(value);
}

const weekdayLabels = WEEKDAY_LABELS;

const defaultRouteProps: SalarieWorkspaceRouteProps = {
  currentSection: "overview",
  currentSubSection: "offres_toutes",
};

type SalarieDashboardCache = {
  profileId: string;
  timestamp: number;
  documentTypes: DocumentTypeRow[];
  requests: RequestRow[];
  documents: DocumentRow[];
  applicationsCount: number;
  offersCount: number;
  hasCv: boolean;
};

const SALARIE_DASHBOARD_CACHE_TTL_MS = 2 * 60 * 1000;
let salarieDashboardCache: SalarieDashboardCache | null = null;

/*
  Dernier profil dont le role salarie a ete verifie dans cet onglet. Chaque page du menu
  remonte l'espace : sans ce souvenir, le shell attendait a CHAQUE clic l'aller-retour de
  verification du profil (cadre vide). Repris seulement pour le meme utilisateur que la
  session locale ; la verification repart en arriere-plan et renvoie vers /auth si le
  compte a perdu son acces entre-temps.
*/
let salarieVerifiedProfile: ProfileRow | null = null;

export default function SalarieWorkspace({
  currentSection = defaultRouteProps.currentSection,
  currentSubSection = defaultRouteProps.currentSubSection,
  craFactureTab,
}: SalarieWorkspaceRouteProps) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [documentTypes, setDocumentTypes] = useState<DocumentTypeRow[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const documentFilters = useDocumentFilters();
  const [applicationsCount, setApplicationsCount] = useState(0);
  const [offersCount, setOffersCount] = useState(0);
  const [hasCv, setHasCv] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingRequestId, setUploadingRequestId] = useState<string | null>(null);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [uploadDialogMode, setUploadDialogMode] = useState<"default" | "cra_facture">("default");
  const [selectedRequestId, setSelectedRequestId] = useState("");
  const [uploadDocumentTypeId, setUploadDocumentTypeId] = useState("");
  const [uploadPeriodMonth, setUploadPeriodMonth] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [commentDialogOpen, setCommentDialogOpen] = useState(false);
  const [selectedCommentDocument, setSelectedCommentDocument] = useState<{ fileName: string; comment: string } | null>(null);
  const [savingDocumentId, setSavingDocumentId] = useState<string | null>(null);
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const callSalarieApi = useMemo(() => createAuthorizedFetch("salarie"), []);
  /*
    Profil de facturation et entreprises clientes. Cet ecran n'en lit plus que ce dont le
    CRA a besoin — les missions et l'unite de repli du profil : leur REGLAGE a rejoint la
    page de parametres, qui s'appuie sur le meme hook.
  */
  const {
    billingProfileForm,
    billingProfileReady,
    loadBillingProfile,
    missions,
    loadMissions,
  } = useSalarieBilling({
    fallbackEmail: profile?.email,
    onMessage: setActionMessage,
  });
  const {
    folders,
    trashedFolders,
    currentFolderId,
    setCurrentFolderId,
    folderPath,

    createFolder,
    renameFolder,
    deleteFolder,
    restoreFolder,
    purgeFolder,
    moveDocumentToFolder,
    moveDocumentToRoot,
  } = useDocumentFolders<DocumentRow>({
    ownerUserId: profile?.id,
    callApi: callSalarieApi,
    onMessage: setActionMessage,
    onDocumentMoved: (document, folderId) =>
      setDocuments((current) =>
        current.map((row) => (row.id === document.id ? { ...row, folderId } : row)),
      ),
    showTrash: currentSubSection === "docs_corbeille",
  });
  const {
    viewingDocumentId,
    downloadingDocumentId,
    handleViewDocument,
    handleDownloadDocument,
  } = useDocumentPreview<DocumentRow>(setActionMessage);
  const [craItems, setCraItems] = useState<CraSummaryRow[]>([]);
  const [selectedCraId, setSelectedCraId] = useState<string | null>(null);
  /**
   * Resultat de la generation d'un CRA ou d'une facture, au centre de l'ecran.
   *
   * Meme raison que cote RH : l'action dure, produit un document, et son bouton est loin du
   * haut de page ou s'affichent les messages en ligne.
   */
  const [generationResult, setGenerationResult] = useState<ConsoleResult | null>(null);

  const [craGenerating, setCraGenerating] = useState(false);
  const [invoiceGenerating, setInvoiceGenerating] = useState(false);
  const [leaveGenerating, setLeaveGenerating] = useState(false);

  const applyDashboardCache = useCallback((cache: SalarieDashboardCache) => {
    setDocumentTypes(cache.documentTypes);
    setRequests(cache.requests);
    setDocuments(cache.documents);
    setApplicationsCount(cache.applicationsCount);
    setOffersCount(cache.offersCount);
    setHasCv(cache.hasCv);
  }, []);

  /*
    Numero du dernier chargement lance. Plusieurs chargements peuvent se croiser
    (rafraichissement silencieux sur cache, rechargement apres un depot...) : seule la
    reponse du plus recent a le droit d'ecrire l'etat, sinon une reponse lente ecraserait
    des donnees plus fraiches.
  */
  const loadSequenceRef = useRef(0);

  const loadDashboardData = useCallback(async (profileId: string) => {
    if (!supabase) return;
    const sequence = ++loadSequenceRef.current;

    const [documentTypesRes, requestsRes, documentsRes, applicationsRes, offersRes, cvRes] = await Promise.all([
      supabase
        .from("document_types")
        .select("id,label,requires_period,allowed_uploader_roles")
        .eq("active", true)
        .order("label", { ascending: true }),
      supabase
        .from("document_requests")
        .select("id,status,due_at,period_month,note,document_type:document_types(id,label)")
        .eq("employee_id", profileId)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false }),
      supabase
        .from("employee_documents")
        .select("id,status,file_name,created_at,updated_at,size_bytes,period_month,review_comment,storage_bucket,storage_path,folder_id,deleted_at,uploader_role,document_type:document_types(id,label),uploader:profiles!employee_documents_uploaded_by_fkey(full_name,email),folder:document_folders(id,deleted_at)")
        .eq("employee_id", profileId)
        .order("created_at", { ascending: false }),
      supabase.from("applications").select("id", { count: "exact", head: true }).eq("candidate_id", profileId),
      supabase.from("job_offers").select("id", { count: "exact", head: true }).eq("status", "published"),
      supabase.from("profile_cvs").select("user_id").eq("user_id", profileId).maybeSingle(),
    ]);

    if (sequence !== loadSequenceRef.current) return;
    if (documentTypesRes.error || requestsRes.error || documentsRes.error || applicationsRes.error || offersRes.error || cvRes.error) {
      throw new Error(documentTypesRes.error?.message ?? requestsRes.error?.message ?? documentsRes.error?.message ?? applicationsRes.error?.message ?? offersRes.error?.message ?? cvRes.error?.message ?? "Erreur de chargement");
    }

    const documentUploaderNamesByDocumentId = new Map<string, string>();
    const documentIds = (documentsRes.data ?? [])
      .map((row) => (row as { id: string }).id)
      .filter(Boolean);
    // Jeton redemande ici, au moment de l'appel : un jeton capture au montage expire au
    // bout d'une heure, alors que la page reste ouverte bien plus longtemps.
    const accessToken = documentIds.length ? await getFreshAccessToken() : null;
    if (accessToken) {
      const uploadersResponse = await fetch("/api/salarie/documents/uploaders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ documentIds }),
      });
      if (uploadersResponse.ok) {
        const uploadersPayload = (await uploadersResponse.json().catch(() => null)) as
          | { items?: { documentId: string; uploaderName: string }[] }
          | null;
        for (const item of uploadersPayload?.items ?? []) {
          documentUploaderNamesByDocumentId.set(item.documentId, item.uploaderName);
        }
      }
    }

    const mappedDocumentTypes = ((documentTypesRes.data ?? []) as {
      id: string;
      label: string;
      requires_period: boolean | null;
      allowed_uploader_roles: string[] | null;
    }[])
      .map((row) => ({
        id: row.id,
        label: row.label,
        requiresPeriod: Boolean(row.requires_period),
        allowedUploaderRoles: row.allowed_uploader_roles ?? [],
      }))
      .filter((row) => row.allowedUploaderRoles.length === 0 || row.allowedUploaderRoles.includes("salarie"));

    const mappedRequests = (requestsRes.data ?? []).map((row: {
      id: string;
      status: DocumentRequestStatus;
      due_at: string | null;
      period_month: string | null;
      note: string | null;
      document_type: { id: string; label: string } | { id: string; label: string }[] | null;
    }) => {
      const documentType = normalizeJoinOne(row.document_type);
      return {
        id: row.id,
        documentTypeId: documentType?.id ?? "",
        status: row.status,
        dueAt: row.due_at,
        periodMonth: row.period_month,
        note: row.note,
        typeLabel: documentType?.label ?? "Document",
      } satisfies RequestRow;
    });

    const mappedDocuments = (documentsRes.data ?? []).map((row: {
      id: string;
      status: DocumentStatus;
      file_name: string;
      created_at: string | null;
      updated_at: string | null;
      size_bytes: number | null;
      period_month: string | null;
      review_comment: string | null;
      storage_bucket: string | null;
      storage_path: string | null;
      folder_id: string | null;
      deleted_at: string | null;
      uploader_role: string | null;
      folder: { id: string; deleted_at: string | null } | { id: string; deleted_at: string | null }[] | null;
      document_type: { id: string; label: string } | { id: string; label: string }[] | null;
      uploader: { full_name: string | null; email: string | null } | { full_name: string | null; email: string | null }[] | null;
    }) => {
      const documentType = normalizeJoinOne(row.document_type);
      const uploader = normalizeJoinOne(row.uploader);
      const folder = normalizeJoinOne(row.folder);
      return {
        id: row.id,
        documentTypeId: documentType?.id ?? "",
        folderId: row.folder_id,
        folderDeletedAt: folder?.deleted_at ?? null,
        deletedAt: row.deleted_at,
        uploaderRole: row.uploader_role,
        status: row.status,
        uploadedByName:
          uploader?.full_name ??
          uploader?.email ??
          documentUploaderNamesByDocumentId.get(row.id) ??
          "Utilisateur",
        fileName: row.file_name,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        periodMonth: row.period_month,
        sizeBytes: row.size_bytes,
        reviewComment: row.review_comment,
        typeLabel: documentType?.label ?? "Document",
        storageBucket: row.storage_bucket ?? "employee-documents",
        storagePath: row.storage_path ?? "",
      } satisfies DocumentRow;
    });

    const nextCache: SalarieDashboardCache = {
      profileId,
      timestamp: Date.now(),
      documentTypes: mappedDocumentTypes,
      requests: mappedRequests,
      documents: mappedDocuments,
      applicationsCount: applicationsRes.count ?? 0,
      offersCount: offersRes.count ?? 0,
      hasCv: Boolean((cvRes.data as { user_id?: string } | null)?.user_id),
    };

    if (sequence !== loadSequenceRef.current) return;
    applyDashboardCache(nextCache);
    salarieDashboardCache = nextCache;
  }, [applyDashboardCache]);

  /*
    Montage : session, verification du role, puis donnees. L'effet ne depend plus d'aucun
    etat qu'il ecrit lui-meme — il dependait du jeton de session, qu'il posait, et se
    relancait donc une seconde fois, rechargeant tout en double. `cancelled` ecarte les
    reponses arrivees apres demontage.
  */
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;
    const load = async () => {
      setError(null);
      const { session, error: sessionError } = await safeGetClientSession(client);
      if (cancelled) return;
      if (sessionError) {
        setError(sessionError.message);
        return;
      }
      if (!session) {
        router.push("/auth");
        return;
      }
      setUser(session.user);
      const rememberedProfile =
        salarieVerifiedProfile?.id === session.user.id ? salarieVerifiedProfile : null;
      if (rememberedProfile) {
        setProfile(rememberedProfile);
        if (
          salarieDashboardCache?.profileId === rememberedProfile.id &&
          Date.now() - salarieDashboardCache.timestamp < SALARIE_DASHBOARD_CACHE_TTL_MS
        ) {
          applyDashboardCache(salarieDashboardCache);
        }
      }
      const { data: profileData, error: profileError } = await client.from("profiles").select("id,email,full_name,role,professional_status").eq("id", session.user.id).single();
      if (cancelled) return;
      if (profileError || !profileData || profileData.role !== "salarie" || profileData.professional_status !== "verified") {
        salarieVerifiedProfile = null;
        router.push("/auth");
        return;
      }
      salarieVerifiedProfile = profileData;
      setProfile(profileData);

      const now = Date.now();
      const canUseCache =
        salarieDashboardCache?.profileId === profileData.id &&
        now - (salarieDashboardCache?.timestamp ?? 0) < SALARIE_DASHBOARD_CACHE_TTL_MS;
      if (canUseCache && salarieDashboardCache) {
        applyDashboardCache(salarieDashboardCache);
        void loadDashboardData(profileData.id).catch(() => {});
        return;
      }
      setLoading(true);
      try {
        await loadDashboardData(profileData.id);
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Erreur de chargement");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [applyDashboardCache, loadDashboardData, router]);

  const loadCraItems = useCallback(async () => {
    const payload = (await callSalarieApi("/api/salarie/cra")) as { items?: CraSummaryRow[] };
    setCraItems(payload.items ?? []);
  }, [callSalarieApi]);

  const loadCraDetail = useCallback(async (craId: string) => {
    const payload = (await callSalarieApi(`/api/salarie/cra/${craId}`)) as {
      cra?: {
        id: string;
        period_month: string;
        notes: string | null;
        paid_leave_days?: number | null;
        sick_leave_days?: number | null;
        exceptional_leave_days?: number | null;
        unpaid_leave_days?: number | null;
      };
      entries?: {
        work_date: string;
        mission_id: string | null;
        absence_type: string | null;
        day_quantity: number | null;
        hours: number | null;
        label: string | null;
        time_slots: { start: string; end: string; label: string }[] | null;
        overtime_hours: number | null;
        night_overtime_hours: number | null;
      }[];
    };
    if (!payload.cra) {
      throw new Error("CRA introuvable.");
    }

    setSelectedCraId(payload.cra.id);
    setCraCalendarMonth(payload.cra.period_month.slice(0, 7));
    setCraNotes(payload.cra.notes ?? "");
    // Les compteurs d'absence de `cra_records` ne sont plus rechargés : ils se déduisent
    // des lignes d'absence du calendrier, qui arrivent avec les entrées.
    setCraEntries(
      sortCraEntries(
        (payload.entries ?? []).map((entry) => ({
          workDate: entry.work_date,
          // Vide pour un CRA anterieur au multi-entreprises : la ligne retombe alors sur
          // l'unite du profil de facturation.
          missionId: entry.mission_id ?? "",
          absenceType: entry.absence_type ?? "",
          dayQuantity: entry.day_quantity === null || entry.day_quantity === undefined
            ? ""
            : String(entry.day_quantity),
          // Vide pour un CRA saisi en journees : craEntryHours retombe alors sur
          // l'equivalent de la quantite de jours.
          hours: entry.hours === null || entry.hours === undefined ? "" : String(entry.hours),
          label: entry.label ?? "",
          timeSlots: entry.time_slots ?? [],
          overtimeHours: entry.overtime_hours ? String(entry.overtime_hours) : "",
          nightOvertimeHours: entry.night_overtime_hours ? String(entry.night_overtime_hours) : "",
        })),
      ),
    );
  }, [callSalarieApi]);

  const uploadDocument = useCallback(async (args: {
    file: File;
    documentTypeId: string;
    periodMonth: string | null;
    linkedRequestId?: string;
  }) => {
    if (!profile) return;

    const formData = new FormData();
    formData.append("file", args.file);
    formData.append("documentTypeId", args.documentTypeId);
    if (args.periodMonth) formData.append("periodMonth", args.periodMonth);
    if (currentFolderId) formData.append("folderId", currentFolderId);
    if (args.linkedRequestId) formData.append("linkedRequestId", args.linkedRequestId);

    try {
      await callSalarieApi("/api/salarie/documents/upload", {
        method: "POST",
        body: formData,
      });
      setActionMessage("Document depose avec succes.");
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Depot impossible.");
    }
    await loadDashboardData(profile.id);
  }, [callSalarieApi, currentFolderId, loadDashboardData, profile]);

  const resetUploadDialog = useCallback(() => {
    setUploadDialogMode("default");
    setSelectedRequestId("");
    setUploadDocumentTypeId("");
    setUploadPeriodMonth("");
    setUploadFile(null);
  }, []);

  const openUploadDialog = useCallback((requestId?: string) => {
    const request = requestId ? requests.find((item) => item.id === requestId) ?? null : null;
    setUploadDialogMode("default");
    setSelectedRequestId(request?.id ?? "");
    setUploadDocumentTypeId(request?.documentTypeId ?? "");
    setUploadPeriodMonth(request?.periodMonth ? request.periodMonth.slice(0, 7) : "");
    setUploadFile(null);
    setActionMessage(null);
    setUploadDialogOpen(true);
  }, [requests]);

  const renameDocument = useCallback(async (document: DocumentRow) => {
    if (document.status === "validated") {
      setActionMessage("Ce document est valide par le RH et ne peut plus etre modifie.");
      return;
    }

    const nextName = window.prompt("Nouveau nom du fichier", document.fileName);
    if (!nextName?.trim() || nextName.trim() === document.fileName.trim()) return;

    setSavingDocumentId(document.id);
    setActionMessage(null);

    // Par l'API et non par une mise a jour directe de `employee_documents` : la base
    // n'accorde aucune ecriture sur cette table au navigateur. L'ancienne mise a jour
    // PostgREST n'a jamais abouti, faute de policy d'ecriture.
    let renamedFileName = nextName.trim();
    try {
      const payload = (await callSalarieApi(
        `/api/salarie/documents/${encodeURIComponent(document.id)}/rename`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: renamedFileName }),
        },
      )) as { document?: { id: string; file_name: string } } | null;
      // Le serveur peut normaliser le nom : c'est le sien qui fait foi.
      renamedFileName = payload?.document?.file_name ?? renamedFileName;
    } catch (renameError) {
      setActionMessage(renameError instanceof Error ? renameError.message : "Renommage impossible.");
      setSavingDocumentId(null);
      return;
    }

    setDocuments((current) =>
      current.map((row) =>
        row.id === document.id
          ? {
            ...row,
            fileName: renamedFileName,
            updatedAt: new Date().toISOString(),
          }
          : row,
      ),
    );
    setSavingDocumentId(null);
    setActionMessage("Document renomme.");
  }, [callSalarieApi]);

  const openCommentDialog = useCallback((document: Pick<DocumentRow, "fileName" | "reviewComment">) => {
    if (!document.reviewComment) return;
    setSelectedCommentDocument({ fileName: document.fileName, comment: document.reviewComment });
    setCommentDialogOpen(true);
  }, []);

  const handleRequestSelection = useCallback((requestId: string) => {
    const request = requests.find((item) => item.id === requestId) ?? null;
    setSelectedRequestId(requestId);
    if (request) {
      setUploadDocumentTypeId(request.documentTypeId);
      setUploadPeriodMonth(request.periodMonth ? request.periodMonth.slice(0, 7) : "");
      return;
    }
    setUploadDocumentTypeId("");
    setUploadPeriodMonth("");
  }, [requests]);

  const handleUploadSubmit = useCallback(async () => {
    if (!uploadDocumentTypeId || !uploadFile) {
      setActionMessage("Choisis un type de document et un fichier avant de deposer.");
      return;
    }

    const linkedRequest = requests.find((request) => request.id === selectedRequestId) ?? null;
    const selectedType = documentTypes.find((type) => type.id === uploadDocumentTypeId) ?? null;
    if (selectedType?.requiresPeriod && !uploadPeriodMonth) {
      setActionMessage("Ce type de document demande une periode.");
      return;
    }

    const normalizedPeriodMonth = uploadPeriodMonth ? `${uploadPeriodMonth}-01` : null;
    setUploadingRequestId(linkedRequest?.id ?? "manual");
    setActionMessage(null);
    await uploadDocument({
      file: uploadFile,
      documentTypeId: uploadDocumentTypeId,
      periodMonth: normalizedPeriodMonth,
      linkedRequestId: linkedRequest?.id,
    });
    setUploadingRequestId(null);
    setUploadDialogOpen(false);
    resetUploadDialog();
  }, [documentTypes, requests, resetUploadDialog, selectedRequestId, uploadDocument, uploadDocumentTypeId, uploadFile, uploadPeriodMonth]);

  const handleDeleteDocument = useCallback(async (document: DocumentRow) => {
    if (!profile) return;
    if (document.status === "validated") {
      setActionMessage("Ce document est valide par le RH et ne peut plus etre supprime.");
      return;
    }
    if (!window.confirm(`Deplacer le document "${document.fileName}" dans la corbeille ?`)) {
      return;
    }

    setDeletingDocumentId(document.id);
    setActionMessage(null);

    try {
      await callSalarieApi(`/api/salarie/documents/${encodeURIComponent(document.id)}/trash`, {
        method: "POST",
      });
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Suppression du document impossible.");
      setDeletingDocumentId(null);
      return;
    }

    setActionMessage("Document deplace dans la corbeille.");
    setDeletingDocumentId(null);
    await loadDashboardData(profile.id);
  }, [callSalarieApi, loadDashboardData, profile]);

  const handleRestoreDocument = useCallback(async (document: DocumentRow) => {
    if (!profile) return;

    setDeletingDocumentId(document.id);
    setActionMessage(null);

    // Meme raison que le renommage : la sortie de corbeille est une ecriture, elle passe
    // par l'API.
    try {
      await callSalarieApi(`/api/salarie/documents/${encodeURIComponent(document.id)}/restore`, {
        method: "POST",
      });
    } catch (restoreError) {
      setActionMessage(
        restoreError instanceof Error ? restoreError.message : "Restauration du document impossible.",
      );
      setDeletingDocumentId(null);
      return;
    }

    setActionMessage("Document restaure.");
    setDeletingDocumentId(null);
    await loadDashboardData(profile.id);
  }, [callSalarieApi, loadDashboardData, profile]);

  const handlePurgeDocument = useCallback(async (document: DocumentRow) => {
    if (!supabase || !profile) return;
    if (!window.confirm(`Supprimer definitivement le document "${document.fileName}" ?`)) {
      return;
    }

    setDeletingDocumentId(document.id);
    setActionMessage(null);

    // La suppression passe par l'API : elle seule verifie que le document n'a pas ete valide
    // par le RH et qu'il est bien dans la corbeille. En supprimant la ligne et le fichier
    // directement ici, ces deux regles etaient contournees.
    try {
      await callSalarieApi(`/api/salarie/documents/${document.id}`, { method: "DELETE" });
    } catch (deleteError) {
      setActionMessage(
        deleteError instanceof Error ? deleteError.message : "Suppression definitive impossible.",
      );
      setDeletingDocumentId(null);
      return;
    }

    setActionMessage("Document supprime definitivement.");
    setDeletingDocumentId(null);
    await loadDashboardData(profile.id);
  }, [callSalarieApi, loadDashboardData, profile]);

  // Unite de repli, issue du profil de facturation : elle ne sert plus qu'aux CRA
  // anterieurs au multi-entreprises, dont les lignes n'ont pas de mission.
  const fallbackTimeUnit: TimeUnit =
    billingProfileForm.timeUnit === "hour" ? "hour" : "day";

  /**
   * Moteur de saisie du CRA, partage avec l'espace RH. Les noms rendus sont ceux qui
   * vivaient ici : le reste du fichier n'a pas eu a changer.
   */
  const craEditor = useCraEditor({
    missions,
    fallbackTimeUnit,
    // Remettre l'editeur a zero deselectionne aussi le CRA charge depuis l'historique.
    onReset: useCallback(() => setSelectedCraId(null), []),
  });
  const {
    craCalendarMonth,
    setCraCalendarMonth,
    craNotes,
    setCraNotes,
    craEntries,
    setCraEntries,
    invoiceSettings,
    setInvoiceSettings,
    activeMissionId,
    activeAbsenceType,
    craPeriodMonth,
    craTimeUnit,
    missionUnitOf,
    craEntriesByDate,
    craDraftTotalDays,
    craDraftTotalHours,
    craAbsenceTotals,
    craMissions,
    craInvoiceLines,
    selectMission,
    selectAbsence,
    resetCraEditor,
    handleCraCalendarMonthChange,
    cycleCraWorkDate,
    setCraEntryHours,
    setCraEntryTimeSlots,
    setCraEntryDayQuantity,
    removeCraWorkDate,
    applyCraHoursToAllEntries,
    fillCraWorkingDays,
    clearCraEntries,
    updateCraEntry,
  } = craEditor;

  const handleSelectCra = useCallback(
    async (craId: string) => {
      try {
        setActionMessage(null);
        await loadCraDetail(craId);
      } catch (error) {
        setActionMessage(error instanceof Error ? error.message : "Chargement du CRA impossible.");
      }
    },
    [loadCraDetail],
  );

  const upsertCraRecord = useCallback(async () => {
    if (!billingProfileReady) {
      throw new Error("Renseigne d'abord ton profil de facturation.");
    }

    // Les compteurs d'absence ne sont plus envoyes : le serveur les deduit des jours
    // pointes sur le calendrier, ils ne peuvent donc pas diverger du detail.
    const payload = {
      periodMonth: craPeriodMonth,
      notes: craNotes,
      entries: craEntries.filter((entry) => entry.workDate.trim()).map((entry) => {
        if (entry.absenceType) {
          return {
            workDate: entry.workDate,
            absenceType: entry.absenceType,
            dayQuantity: Number(entry.dayQuantity || 0),
            label: entry.label,
          };
        }
        const isHourly = missionUnitOf(entry.missionId) === "hour";
        return {
          workDate: entry.workDate,
          missionId: entry.missionId || null,
          // Une seule des deux quantites part : celle de l'unite de la mission. Une ligne
          // saisie en journees garde `hours` a NULL en base, et inversement.
          dayQuantity: isHourly ? null : Number(entry.dayQuantity || 0),
          hours: isHourly ? craEntryHours(entry) : null,
          label: entry.label,
          // Detail horaire : seulement pour une journee horaire detaillee. Le serveur en
          // deduit les heures.
          ...(isHourly && entry.timeSlots.length ? { timeSlots: entry.timeSlots } : {}),
          // Heures sup : declaratives, envoyees seulement si saisies.
          ...(entry.overtimeHours.trim()
            ? { overtimeHours: entry.overtimeHours, nightOvertimeHours: entry.nightOvertimeHours }
            : {}),
        };
      }),
    };

    const response = (await callSalarieApi(
      selectedCraId ? `/api/salarie/cra/${selectedCraId}` : "/api/salarie/cra",
      {
        method: selectedCraId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    )) as { cra?: { id: string } };

    await loadCraItems();

    if (!response.cra?.id) {
      throw new Error("Enregistrement du CRA impossible.");
    }

    await loadCraDetail(response.cra.id);
    return response.cra.id;
  }, [billingProfileReady, callSalarieApi, craEntries, craNotes, craPeriodMonth, loadCraDetail, loadCraItems, missionUnitOf, selectedCraId]);

  const handleGenerateCraPdf = useCallback(async () => {
    try {
      setCraGenerating(true);
      setActionMessage(null);
      const craId = await upsertCraRecord();
      await callSalarieApi(`/api/salarie/cra/${craId}/generate-pdf`, {
        method: "POST",
      });
      await Promise.all([loadCraItems(), profile ? loadDashboardData(profile.id) : Promise.resolve()]);
      setGenerationResult({
        tone: "success",
        title: "CRA généré",
        message: "Le PDF a été généré et ajouté à tes documents.",
      });
    } catch (error) {
      setGenerationResult({
        tone: "error",
        title: "CRA non généré",
        message:
          error instanceof Error ? error.message : "Génération du PDF CRA impossible.",
      });
    } finally {
      setCraGenerating(false);
    }
  }, [callSalarieApi, loadCraItems, loadDashboardData, profile, upsertCraRecord]);

  const handleGenerateInvoicePdf = useCallback(() => {
    const payload = {
      periodMonth: craPeriodMonth,
      // `hours` et `missionId` sont indispensables : sans eux, la generation echouait pour
      // toute mission facturee a l'heure, parseCraEntries exigeant les heures.
      // Les absences sont ecartees : elles ne se facturent pas.
      entries: craEntries.filter((entry) => entry.workDate.trim() && !entry.absenceType).map((entry) => {
        const isHourly = missionUnitOf(entry.missionId) === "hour";
        return {
          workDate: entry.workDate,
          missionId: entry.missionId || null,
          // Une seule des deux quantites part : celle de l'unite de la mission.
          dayQuantity: isHourly ? null : Number(entry.dayQuantity || 0),
          hours: isHourly ? craEntryHours(entry) : null,
          label: entry.label,
        };
      }),
      discountGranted: invoiceSettings.discountGranted,
      vatEnabled: invoiceSettings.vatEnabled,
      amountAlreadyPaid: toInvoiceAmount(invoiceSettings.amountAlreadyPaid),
      fraisKm: toInvoiceAmount(invoiceSettings.fraisKm),
      fraisRepas: toInvoiceAmount(invoiceSettings.fraisRepas),
      fraisNuitee: toInvoiceAmount(invoiceSettings.fraisNuitee),
    };

    const run = async () => {
      try {
        setInvoiceGenerating(true);
        setActionMessage(null);
        await callSalarieApi("/api/salarie/factures/generate-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        await (profile ? loadDashboardData(profile.id) : Promise.resolve());
        setGenerationResult({
          tone: "success",
          title: "Facture générée",
          message: "Le PDF a été généré et ajouté à tes documents.",
        });
      } catch (error) {
        setGenerationResult({
          tone: "error",
          title: "Facture non générée",
          message:
            error instanceof Error ? error.message : "Génération de la facture impossible.",
        });
      } finally {
        setInvoiceGenerating(false);
      }
    };

    void run();
  }, [callSalarieApi, craEntries, craPeriodMonth, invoiceSettings, loadDashboardData, missionUnitOf, profile]);

  const handleGenerateLeavePdf = useCallback(
    async (payload: LeaveRequestPayload) => {
      try {
        setLeaveGenerating(true);
        setActionMessage(null);
        await callSalarieApi("/api/salarie/conge/generate-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        await (profile ? loadDashboardData(profile.id) : Promise.resolve());
        setActionMessage("Demande de congé generee et ajoutee aux documents.");
      } catch (error) {
        setActionMessage(error instanceof Error ? error.message : "Generation de la demande de congé impossible.");
      } finally {
        setLeaveGenerating(false);
      }
    },
    [callSalarieApi, loadDashboardData, profile],
  );

  const pendingRequests = useMemo(() => requests.filter((request) => ["pending", "rejected", "expired"].includes(request.status)), [requests]);

  /**
   * Notifications de la cloche : ce que le RH attend du salarie.
   *
   * Symetrique du cote RH, et DERIVEES de la meme facon — il n'existe pas de table de
   * notifications. Un document rejete passe avant les autres : il attend un nouveau depot,
   * et le salarie n'en est prevenu par aucun autre canal.
   */
  const consoleNotifications = useMemo<ConsoleNotification[]>(
    () =>
      [...pendingRequests]
        .sort((left, right) => {
          const weight = (status: string) => (status === "rejected" ? 0 : 1);
          return weight(left.status) - weight(right.status);
        })
        .slice(0, 6)
        .map((request) => ({
          id: request.id,
          title:
            request.status === "rejected"
              ? `${request.typeLabel} refuse`
              : `${request.typeLabel} a deposer`,
          description: request.note ?? null,
          createdAtLabel: request.dueAt ? `Echeance du ${formatDate(request.dueAt)}` : null,
          href: "/dashboard/salarie/documents/a-deposer",
        })),
    [pendingRequests],
  );
  const selectedUploadType = useMemo(
    () => documentTypes.find((documentType) => documentType.id === uploadDocumentTypeId) ?? null,
    [documentTypes, uploadDocumentTypeId],
  );
  const selectedUploadRequest = useMemo(
    () => requests.find((request) => request.id === selectedRequestId) ?? null,
    [requests, selectedRequestId],
  );
  const craFactureDocumentTypes = useMemo(
    () =>
      documentTypes.filter((documentType) => {
        const normalizedLabel = normalizeDocumentLabel(documentType.label);
        return normalizedLabel.includes("cra") || normalizedLabel.includes("facture");
      }),
    [documentTypes],
  );
  const availableUploadDocumentTypes = uploadDialogMode === "cra_facture" ? craFactureDocumentTypes : documentTypes;
  const folderList = useMemo(
    () => [...folders].sort((left, right) => left.name.localeCompare(right.name, "fr")),
    [folders],
  );
  const activeDocuments = useMemo(
    () => documents.filter((document) => !document.deletedAt && !document.folderDeletedAt),
    [documents],
  );
  const trashedDocuments = useMemo(
    () => documents.filter((document) => Boolean(document.deletedAt)),
    [documents],
  );
  const filteredDocuments = useMemo(() => {
    if (currentSubSection === "docs_cra_facture") {
      return activeDocuments.filter((document) => {
        const normalizedLabel = normalizeDocumentLabel(document.typeLabel);
        return normalizedLabel.includes("cra") || normalizedLabel.includes("facture");
      });
    }
    if (currentSubSection === "docs_fiches_paie") {
      return activeDocuments.filter((document) => isPayslipDocumentLabel(document.typeLabel));
    }
    if (currentSubSection === "docs_tous") {
      if (!currentFolderId) {
        return activeDocuments.filter(
          (document) => (document.folderId ?? null) === null || document.uploaderRole === "rh",
        );
      }
      return activeDocuments.filter(
        (document) => (document.folderId ?? null) === currentFolderId && document.uploaderRole !== "rh",
      );
    }
    return activeDocuments;
  }, [activeDocuments, currentFolderId, currentSubSection]);

  const documentTypeOptions = useMemo(
    () => {
      const options = new Set(filteredDocuments.map((document) => document.typeLabel));
      if (currentSubSection === "docs_tous" || currentSubSection === "docs_corbeille") {
        options.add("Dossier");
      }
      return Array.from(options).sort((left, right) => left.localeCompare(right, "fr"));
    },
    [currentSubSection, filteredDocuments],
  );
  const documentPeriodOptions = useMemo(
    () => Array.from(new Set(filteredDocuments.map((document) => document.periodMonth ?? "__none__"))).sort((left, right) => left.localeCompare(right)),
    [filteredDocuments],
  );
  const visibleDocuments = useMemo(
    () => documentFilters.apply(filteredDocuments),
    [documentFilters, filteredDocuments],
  );
  const documentFilterOptions = useMemo(
    () => ({
      type: documentTypeOptions.map((value) => ({ value, label: value })),
      period: documentPeriodOptions.map((value) => ({
        value,
        label: value === "__none__" ? "Sans periode" : formatMonth(value),
      })),
      status: [
        { value: "pending", label: "En attente" },
        { value: "validated", label: "Valide" },
        { value: "rejected", label: "Refuse" },
      ],
      owner: [],
    }),
    [documentPeriodOptions, documentTypeOptions],
  );
  const documentsCardTitle =
    currentSubSection === "docs_a_deposer"
      ? "Documents a deposer"
      : currentSubSection === "docs_fiches_paie"
        ? "Mes fiches de paie"
        : currentSubSection === "docs_cra_facture"
          ? "CRA & Facture"
          : currentSubSection === "docs_conge"
            ? "Demande de congé"
            : currentSubSection === "docs_corbeille"
              ? "Corbeille"
              : "Mes documents";
  const showFolderTrash = currentSubSection === "docs_corbeille";
  const selectedCraSummary = useMemo(
    () => craItems.find((item) => item.id === selectedCraId) ?? null,
    [craItems, selectedCraId],
  );
  /** Une date peut desormais porter plusieurs entreprises. */
  const craCalendarCells = useMemo(() => buildCalendarCells(craCalendarMonth), [craCalendarMonth]);
  const displayName = useMemo(
    () =>
      displayNameFromMetadata(user?.user_metadata) ??
      profile?.full_name ??
      profile?.email ??
      "utilisateur",
    [profile?.email, profile?.full_name, user?.user_metadata],
  );

  const handleSignOut = useCallback(async () => {
    if (!supabase) return;
    setUser(null);
    setProfile(null);
    // Les preferences et l'identite sont propres au compte : on ne les laisse pas
    // en place pour celui qui se connectera ensuite dans le meme onglet.
    resetAppearanceHydration();
    resetAccountIdentity();
    await forceClientSignOut(supabase);
    router.push("/auth?logged_out=1");
  }, [router]);

  useEffect(() => {
    if (!profile) return;

    // Le profil de facturation ne sert plus ici qu'a l'ecran CRA : les parametres ont
    // leur propre page, qui charge ce dont elle a besoin.
    if (currentSubSection === "docs_cra_facture") {
      void loadBillingProfile().catch((error) => {
        setActionMessage(error instanceof Error ? error.message : "Chargement du profil de facturation impossible.");
      });
      // Les missions portent l'entreprise, le tarif et l'unite : la page CRA en a besoin.
      void loadMissions();
    }

    if (currentSubSection === "docs_cra_facture") {
      void loadCraItems().catch((error) => {
        setActionMessage(error instanceof Error ? error.message : "Chargement des CRA impossible.");
      });
    }
  }, [currentSection, currentSubSection, loadBillingProfile, loadCraItems, loadMissions, profile]);

  /*
    Tant que le role salarie n'est pas confirme, le shell n'est PAS rendu : il annonce la
    presence en ligne et charge l'identite des son montage, ce qu'un compte d'un autre role
    arrive ici par erreur ne doit pas declencher. Un cadre vide tient la place, pour que la
    page ne saute pas quand le shell arrive.
  */
  if (!profile) {
    return (
      <ConsoleShellPlaceholder>
        {!supabase || error ? (
          <StatusNotice
            tone="error"
            title="Erreur"
            message={error ?? "Configuration Supabase manquante."}
          />
        ) : (
          <ConsoleLoadingSkeleton
            label="Chargement des données..."
            showStats={currentSection === "overview"}
          />
        )}
      </ConsoleShellPlaceholder>
    );
  }

  return (
    <ConsoleShell
      role="salarie"
      email={profile?.email ?? user?.email ?? "-"}
      displayName={displayName}
      onSignOut={handleSignOut}
      hidePageHeader
      notifications={consoleNotifications}
    >
      {/*
        Le contenu est MASQUE — et non demonte — pendant le premier chargement : le
        squelette prend sa place juste dessous. Le garder monte evite de recreer tous les
        etats des sections quand les donnees arrivent, et `display:none` le retire aussi
        de l'arbre d'accessibilite, donc rien n'est lu deux fois.
      */}
      <div className={loading ? "hidden" : "space-y-4"}>
          {(!supabase || error) && (
            <StatusNotice
              tone="error"
              title="Erreur"
              message={error ?? "Configuration Supabase manquante."}
            />
          )}

          {actionMessage && !error && <StatusNotice message={actionMessage} />}

          {currentSection === "overview" && (
            <SalarieOverviewSection
              pendingRequestsCount={pendingRequests.length}
              documentsCount={activeDocuments.length}
              validatedDocumentsCount={activeDocuments.filter((document) => document.status === "validated").length}
              pendingRequests={pendingRequests}
              action={
                <Button type="button" variant="outline" size="sm" onClick={() => openUploadDialog()}>
                  Deposer un document
                </Button>
              }
            />
          )}          {currentSection === "documents" && (
            <SalarieDocumentsSection
              storageScope={user?.id ?? profile?.id ?? null}
              currentSubSection={currentSubSection}
              documentsCardTitle={documentsCardTitle}
              craFactureTab={craFactureTab}
              billingProfileReady={billingProfileReady}
              selectedCraId={selectedCraId}
              selectedCraSummary={selectedCraSummary}
              craItems={craItems}
              onSelectCra={handleSelectCra}
              resetCraEditor={resetCraEditor}
              onGenerateCraPdf={handleGenerateCraPdf}
              onGenerateInvoicePdf={handleGenerateInvoicePdf}
              craGenerating={craGenerating}
              invoiceGenerating={invoiceGenerating}
              leaveGenerating={leaveGenerating}
              onGenerateLeavePdf={handleGenerateLeavePdf}
              craCalendarMonth={craCalendarMonth}
              craPeriodMonth={craPeriodMonth}
              onCraCalendarMonthChange={handleCraCalendarMonthChange}
              shiftMonthInputValue={shiftMonthInputValue}
              craDraftTotalDays={craDraftTotalDays}
              craNotes={craNotes}
              onCraNotesChange={setCraNotes}
              invoice={invoiceSettings}
              onInvoiceChange={setInvoiceSettings}
              weekdayLabels={weekdayLabels}
              craCalendarCells={craCalendarCells}
              craEntriesByDate={craEntriesByDate}
              craEntries={craEntries}
              onCycleCraWorkDate={cycleCraWorkDate}
              onFillCraWorkingDays={fillCraWorkingDays}
              onClearCraEntries={clearCraEntries}
              craTimeUnit={craTimeUnit}
              craDraftTotalHours={craDraftTotalHours}
              onSetCraEntryHours={setCraEntryHours}
              onSetCraEntryTimeSlots={setCraEntryTimeSlots}
              onSetCraEntryDayQuantity={setCraEntryDayQuantity}
              onRemoveCraWorkDate={removeCraWorkDate}
              craMissions={craMissions}
              activeMissionId={activeMissionId}
              onSelectMission={selectMission}
              craInvoiceLines={craInvoiceLines}
              activeAbsenceType={activeAbsenceType}
              onSelectAbsence={selectAbsence}
              craAbsenceTotals={craAbsenceTotals}
              onApplyCraHoursToAllEntries={applyCraHoursToAllEntries}
              formatCraEntryDateLabel={formatCraEntryDateLabel}
              updateCraEntry={updateCraEntry}
              visibleDocuments={visibleDocuments}
              documentTypeFilter={documentFilters.type}
              documentPeriodFilter={documentFilters.period}
              documentStatusFilter={documentFilters.status}
              documentFilterOptions={documentFilterOptions}
              onDocumentTypeFilterChange={documentFilters.setType}
              onDocumentPeriodFilterChange={documentFilters.setPeriod}
              onDocumentStatusFilterChange={documentFilters.setStatus}
              onViewDocument={handleViewDocument}
              onDownloadDocument={handleDownloadDocument}
              onDeleteDocument={handleDeleteDocument}
              onRenameDocument={renameDocument}
              onOpenCommentDialog={openCommentDialog}
              viewingDocumentId={viewingDocumentId}
              downloadingDocumentId={downloadingDocumentId}
              deletingDocumentId={deletingDocumentId}
              savingDocumentId={savingDocumentId}
              pendingRequests={pendingRequests}
              openUploadDialog={openUploadDialog}
              currentFolderId={currentFolderId}
              folders={folderList}
              trashedFolders={trashedFolders}
              trashedDocuments={trashedDocuments}
              folderPath={folderPath}
              showFolderTrash={showFolderTrash}
              onNavigateFolder={setCurrentFolderId}
              onCreateFolder={createFolder}
              onMoveDocumentToFolder={moveDocumentToFolder}
              onMoveDocumentToRoot={moveDocumentToRoot}
              onRenameFolder={renameFolder}
              onDeleteFolder={deleteFolder}
              onRestoreFolder={restoreFolder}
              onPurgeFolder={purgeFolder}
              onRestoreDocument={handleRestoreDocument}
              onPurgeDocument={handlePurgeDocument}
            />
          )}

          {currentSection === "offres" && (
            <SalarieOffersSection
              offersCount={offersCount}
              applicationsCount={applicationsCount}
              hasCv={hasCv}
            />
          )}

      </div>

      {loading && (
        <ConsoleLoadingSkeleton
          label="Chargement des données..."
          showStats={currentSection === "overview"}
        />
      )}

      <ConsoleResultDialog
        result={generationResult}
        onClose={() => setGenerationResult(null)}
      />

      <Dialog
        open={uploadDialogOpen}
        onOpenChange={(open) => {
          setUploadDialogOpen(open);
          if (!open) resetUploadDialog();
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{uploadDialogMode === "cra_facture" ? "Creer mon CRA/Facture" : "Deposer un document"}</DialogTitle>
            <DialogDescription>
              {uploadDialogMode === "cra_facture"
                ? "Choisis un type CRA ou Facture puis ajoute le fichier a deposer."
                : "Le depot peut etre libre ou rattache a une demande RH ouverte."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="salarie-upload-request" className="text-sm font-medium">Demande RH</label>
              <select
                id="salarie-upload-request"
                value={selectedRequestId}
                onChange={(event) => handleRequestSelection(event.target.value)}
                className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
              >
                <option value="">Aucune demande specifique</option>
                {pendingRequests.map((request) => (
                  <option key={request.id} value={request.id}>
                    {request.typeLabel} | {formatMonth(request.periodMonth)} | {request.status}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="salarie-upload-type" className="text-sm font-medium">Type de document</label>
                <select
                  id="salarie-upload-type"
                  value={uploadDocumentTypeId}
                  onChange={(event) => setUploadDocumentTypeId(event.target.value)}
                  disabled={Boolean(selectedUploadRequest)}
                  className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm disabled:bg-slate-100"
                >
                  <option value="">Choisir un type</option>
                  {availableUploadDocumentTypes.map((documentType) => (
                    <option key={documentType.id} value={documentType.id}>{documentType.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="salarie-upload-period" className="text-sm font-medium">
                  Periode {selectedUploadType?.requiresPeriod ? "(obligatoire)" : "(optionnelle)"}
                </label>
                <input
                  id="salarie-upload-period"
                  type="month"
                  value={uploadPeriodMonth}
                  onChange={(event) => setUploadPeriodMonth(event.target.value)}
                  disabled={Boolean(selectedUploadRequest?.periodMonth)}
                  className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm disabled:bg-slate-100"
                />
              </div>
            </div>

            {selectedUploadRequest && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-[#0A1A2F]/80">
                <p className="font-medium">{selectedUploadRequest.typeLabel}</p>
                <p>Echeance: {formatDate(selectedUploadRequest.dueAt)}</p>
                <p>Note: {selectedUploadRequest.note ?? "-"}</p>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="salarie-upload-file" className="text-sm font-medium">Fichier</label>
              <input
                id="salarie-upload-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
                className="block w-full text-xs text-[#0A1A2F]/70 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-medium"
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setUploadDialogOpen(false); resetUploadDialog(); }}>
              Annuler
            </Button>
            <Button
              type="button"
              onClick={() => void handleUploadSubmit()}
              disabled={!uploadDocumentTypeId || !uploadFile || uploadingRequestId !== null}
            >
              {uploadingRequestId ? "Depot..." : "Deposer le document"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={commentDialogOpen}
        onOpenChange={(open) => {
          setCommentDialogOpen(open);
          if (!open) setSelectedCommentDocument(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Commentaire RH</DialogTitle>
            <DialogDescription>
              {selectedCommentDocument ? `Document : ${selectedCommentDocument.fileName}` : "Commentaire lie au document"}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm leading-6 text-[#0A1A2F]/85">
            {selectedCommentDocument?.comment ?? "Aucun commentaire RH."}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCommentDialogOpen(false);
                setSelectedCommentDocument(null);
              }}
            >
              Fermer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleShell>
  );
}
