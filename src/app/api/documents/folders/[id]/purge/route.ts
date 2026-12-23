import { NextResponse } from "next/server";

import {
  canManageOwner,
  collectSubtreeFolderIds,
  getAuthorizedDocumentsContext,
  type FolderNode,
} from "@/app/api/documents/_shared";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function chunkArray<T>(items: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}


export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await getAuthorizedDocumentsContext(request);
    if (auth instanceof NextResponse) return auth;

    const { id } = await context.params;
    const folderId = String(id ?? "").trim();
    if (!folderId) {
      return NextResponse.json({ error: "id requis." }, { status: 400 });
    }

    const { data: folder, error: folderError } = await auth.adminClient
      .from("document_folders")
      .select("id,owner_user_id,deleted_at")
      .eq("id", folderId)
      .single();
    if (folderError || !folder) {
      return NextResponse.json(
        { error: folderError?.message ?? "Dossier introuvable." },
        { status: 404 },
      );
    }

    const allowed = await canManageOwner(auth, folder.owner_user_id);
    if (!allowed) {
      return NextResponse.json({ error: "Acces refuse." }, { status: 403 });
    }
    if (!folder.deleted_at) {
      return NextResponse.json(
        { error: "Le dossier doit etre dans la corbeille avant suppression definitive." },
        { status: 400 },
      );
    }

    const { data: allFolders, error: allFoldersError } = await auth.adminClient
      .from("document_folders")
      .select("id,parent_id")
      .eq("owner_user_id", folder.owner_user_id);
    if (allFoldersError) {
      return NextResponse.json({ error: allFoldersError.message }, { status: 400 });
    }

    const subtreeFolderIds = collectSubtreeFolderIds(folderId, (allFolders ?? []) as FolderNode[], { deepestFirst: true });
    if (!subtreeFolderIds.length) {
      return NextResponse.json({ error: "Sous-arbre dossier introuvable." }, { status: 400 });
    }

    const { data: docs, error: docsError } = await auth.adminClient
      .from("employee_documents")
      .select(
        "id,employee_id,request_id,storage_bucket,storage_path,status,invoice_number,document_type_id",
      )
      .in("folder_id", subtreeFolderIds);
    if (docsError) {
      return NextResponse.json({ error: docsError.message }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    type PurgeCandidate = {
      id: string;
      employee_id: string | null;
      request_id: string | null;
      storage_bucket: string | null;
      storage_path: string | null;
      status: string | null;
      invoice_number: string | null;
      document_type_id: string | null;
    };

    /*
      Ce que la purge a le droit de DETRUIRE. Tout le reste du sous-arbre est seulement
      detache (`folder_id = null`) : le document survit, hors de tout dossier.

      - Documents d'autres salaries : un RH range ceux de ses collaborateurs dans ses propres
        dossiers (voir /api/documents/items/[id]/move), et la mise a la corbeille du dossier
        ne detache que les documents encore actifs. La purge d'un dossier ne detruit que les
        documents de son proprietaire.
      - Documents valides, ou factures numerotees : sans ce garde, deplacer une fiche de paie,
        un CRA valide ou une facture dans un dossier, puis mettre ce dossier a la corbeille et
        le purger, detruisait ce que les routes de suppression refusent de supprimer. Une
        facture numerotee ne disparait jamais : la serie doit rester continue.
      - Pour un RH, les types hors de son perimetre sur ce collaborateur : `canManageOwner`
        ne controle plus haut que l'affectation, pas le type.
    */
    const allowedTypeCache = new Map<string, boolean>();
    const canDestroyType = async (documentTypeId: string | null) => {
      const key = documentTypeId ?? "";
      if (!allowedTypeCache.has(key)) {
        allowedTypeCache.set(
          key,
          await canManageOwner(auth, folder.owner_user_id, documentTypeId ?? undefined),
        );
      }
      return allowedTypeCache.get(key) === true;
    };

    const destroyableDocs: PurgeCandidate[] = [];
    const detachedDocumentIds: string[] = [];
    for (const row of (docs ?? []) as PurgeCandidate[]) {
      const destroyable =
        row.employee_id === folder.owner_user_id &&
        row.status !== "validated" &&
        !row.invoice_number &&
        (await canDestroyType(row.document_type_id));
      if (destroyable) {
        destroyableDocs.push(row);
      } else {
        detachedDocumentIds.push(row.id);
      }
    }

    for (const idsChunk of chunkArray(detachedDocumentIds, 500)) {
      const { error: detachError } = await auth.adminClient
        .from("employee_documents")
        .update({ folder_id: null, updated_at: nowIso })
        .in("id", idsChunk);
      if (detachError) {
        return NextResponse.json({ error: detachError.message }, { status: 400 });
      }
    }

    const documentIds = destroyableDocs.map((row) => row.id);

    // Les fichiers partent avant les lignes qui les referencent. Dans l'ordre inverse, un
    // echec du storage laisse des fichiers orphelins que plus aucune ligne ne designe : ils
    // deviennent introuvables et impossibles a nettoyer.
    const storagePathsByBucket = new Map<string, string[]>();
    for (const row of destroyableDocs) {
      const bucket = String(row.storage_bucket ?? "employee-documents");
      const path = String(row.storage_path ?? "");
      if (!path) continue;
      const list = storagePathsByBucket.get(bucket) ?? [];
      list.push(path);
      storagePathsByBucket.set(bucket, list);
    }

    for (const [bucket, paths] of storagePathsByBucket.entries()) {
      for (const pathChunk of chunkArray(paths, 100)) {
        const { error: storageRemoveError } = await auth.adminClient.storage
          .from(bucket)
          .remove(pathChunk);
        if (storageRemoveError) {
          return NextResponse.json(
            { error: `Suppression des fichiers impossible : ${storageRemoveError.message}` },
            { status: 400 },
          );
        }
      }
    }

    if (documentIds.length) {
      const requestIds = Array.from(
        new Set(
          destroyableDocs
            .map((row) => row.request_id)
            .filter((value): value is string => Boolean(value)),
        ),
      );

      if (requestIds.length) {
        for (const idsChunk of chunkArray(requestIds, 500)) {
          const { error: requestsResetError } = await auth.adminClient
            .from("document_requests")
            .update({ status: "pending", updated_at: nowIso })
            .in("id", idsChunk);
          if (requestsResetError) {
            return NextResponse.json({ error: requestsResetError.message }, { status: 400 });
          }
        }
      }

      for (const idsChunk of chunkArray(documentIds, 500)) {
        const { error: eventsDeleteError } = await auth.adminClient
          .from("document_events")
          .delete()
          .in("document_id", idsChunk);
        if (eventsDeleteError) {
          return NextResponse.json({ error: eventsDeleteError.message }, { status: 400 });
        }
      }

      // Casser le lien cra_records.employee_document_id avant de hard-delete les documents.
      for (const idsChunk of chunkArray(documentIds, 500)) {
        const { error: craUnlinkError } = await auth.adminClient
          .from("cra_records")
          .update({ status: "draft", employee_document_id: null, updated_at: nowIso })
          .in("employee_document_id", idsChunk);
        if (craUnlinkError) {
          return NextResponse.json({ error: craUnlinkError.message }, { status: 400 });
        }
      }

      for (const idsChunk of chunkArray(documentIds, 500)) {
        const { error: documentsDeleteError } = await auth.adminClient
          .from("employee_documents")
          .delete()
          .in("id", idsChunk);
        if (documentsDeleteError) {
          return NextResponse.json({ error: documentsDeleteError.message }, { status: 400 });
        }
      }
    }

    for (const folderIdsChunk of chunkArray(subtreeFolderIds, 500)) {
      const { error: foldersDeleteError } = await auth.adminClient
        .from("document_folders")
        .delete()
        .in("id", folderIdsChunk);
      if (foldersDeleteError) {
        return NextResponse.json({ error: foldersDeleteError.message }, { status: 400 });
      }
    }

    return NextResponse.json({
      success: true,
      deletedFolders: subtreeFolderIds.length,
      deletedDocuments: documentIds.length,
      detachedDocuments: detachedDocumentIds.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur serveur." },
      { status: 500 },
    );
  }
}
