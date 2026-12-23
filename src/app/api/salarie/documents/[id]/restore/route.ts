import { NextResponse } from "next/server";

import { ApiError, unwrap, withActor } from "@/lib/api-handler";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Sortie de la corbeille d'un document du salarie. Pendant de ../trash.
 *
 * Le tableau de bord remettait `deleted_at` a null directement dans `employee_documents`
 * avec la cle anon ; les ecritures du navigateur sur cette table sont fermees, la
 * restauration passe donc par ici.
 *
 * Effets de la mise a la corbeille, et ce qu'on en defait :
 * - `deleted_at` : remis a null.
 * - Demande liee repassee de « uploaded » a « pending » : elle redevient « uploaded » — le
 *   statut que lui donne un depot (voir ../../upload) — si elle est toujours en attente et
 *   que le document attend lui-meme une revue. Un document refuse laisse sa demande telle
 *   quelle : la corbeille n'y avait pas touche.
 * - Lien CRA casse (`cra_records` repasse en brouillon, `employee_document_id` a null) : NON
 *   retabli. Le lien n'est plus connu, et le CRA a pu etre modifie ou regenere depuis ; le
 *   rattacher a l'aveugle risquerait de designer un PDF qui ne correspond plus. Le salarie
 *   regenere le PDF de son CRA s'il en a besoin.
 */
export const POST = withActor<RouteContext>(
  ["salarie"],
  async ({ adminClient, user, profile }, { params }) => {
    const { id } = await params;
    const documentId = String(id ?? "").trim();
    if (!documentId) {
      throw new ApiError("Document introuvable.", 404);
    }

    const document = unwrap(
      await adminClient
        .from("employee_documents")
        .select("id,employee_id,document_type_id,period_month,status,deleted_at,folder_id,file_name")
        .eq("id", documentId)
        .maybeSingle(),
    );
    if (!document) {
      throw new ApiError("Document introuvable.", 404);
    }
    if (document.employee_id !== profile.id) {
      throw new ApiError("Document non autorise.", 403);
    }
    if (!document.deleted_at) {
      throw new ApiError("Ce document n'est pas dans la corbeille.", 400);
    }

    // Un document dont le dossier est lui-meme a la corbeille (ou n'existe plus) resterait
    // invisible une fois restaure : il revient a la racine.
    let detachFromFolder = false;
    if (document.folder_id) {
      const folder = unwrap(
        await adminClient
          .from("document_folders")
          .select("id,deleted_at")
          .eq("id", document.folder_id)
          .maybeSingle(),
      );
      detachFromFolder = !folder || Boolean(folder.deleted_at);
    }

    const now = new Date().toISOString();
    unwrap(
      await adminClient
        .from("employee_documents")
        .update({
          deleted_at: null,
          updated_at: now,
          ...(detachFromFolder ? { folder_id: null } : {}),
        })
        .eq("id", document.id)
        .eq("employee_id", profile.id),
    );

    // Inverse exact de la remise en attente faite par ../trash : memes criteres, statuts
    // echanges. `.is()` pour une periode nulle — PostgREST ne matche pas NULL avec `.eq`.
    // Non bloquant, comme le suivi d'un depot : le document est deja restaure.
    if (document.status === "pending" && document.document_type_id) {
      const periodMonth = document.period_month ?? null;
      const requestQuery = adminClient
        .from("document_requests")
        .update({ status: "uploaded", updated_at: now })
        .eq("employee_id", document.employee_id)
        .eq("document_type_id", document.document_type_id)
        .eq("status", "pending");

      const { error: requestError } = await (periodMonth === null
        ? requestQuery.is("period_month", null)
        : requestQuery.eq("period_month", periodMonth));
      if (requestError) {
        console.error("[salarie] demande liee non mise a jour", document.id, requestError.message);
      }
    }

    // Trace non bloquante : le document est deja restaure, un echec du journal ne doit pas
    // faire croire le contraire. Type « updated », deja en usage pour ce journal.
    const { error: eventError } = await adminClient.from("document_events").insert({
      document_id: document.id,
      actor_id: user.id,
      event_type: "updated",
      payload: {
        restored_from_trash: true,
        file_name: document.file_name,
        detached_from_folder: detachFromFolder,
      },
    });
    if (eventError) {
      console.error("[salarie] journal de restauration impossible", document.id, eventError.message);
    }

    return NextResponse.json({ document: { id: document.id } });
  },
  { missingSession: "Session salarie manquante." },
);
