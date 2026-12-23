import { NextResponse } from "next/server";

import { ApiError, unwrap, withActor } from "@/lib/api-handler";

type RouteContext = { params: Promise<{ id: string }> };

/** Longueur maximale d'un nom de document. */
const MAX_FILE_NAME_LENGTH = 200;

/**
 * Renommage d'un document par le salarie.
 *
 * Le tableau de bord ecrivait `file_name` directement dans `employee_documents` avec la cle
 * anon. Les ecritures du navigateur sur cette table sont fermees : la modification passe
 * par ici, avec les memes regles que la modification complete (PATCH ../) — proprietaire
 * seulement, et plus rien ne bouge une fois le document valide par le RH.
 *
 * Seul le nom affiche change : le fichier stocke garde son chemin.
 */
export const POST = withActor<RouteContext>(
  ["salarie"],
  async ({ adminClient, profile, request }, { params }) => {
    const { id } = await params;
    const documentId = String(id ?? "").trim();
    if (!documentId) {
      throw new ApiError("Document introuvable.", 404);
    }

    const body = (await request.json().catch(() => null)) as { fileName?: unknown } | null;
    const fileName = typeof body?.fileName === "string" ? body.fileName.trim() : "";
    if (!fileName) {
      throw new ApiError("Le nom du document est obligatoire.", 400);
    }
    if (fileName.length > MAX_FILE_NAME_LENGTH) {
      throw new ApiError(
        `Nom de document trop long (${MAX_FILE_NAME_LENGTH} caracteres maximum).`,
        400,
      );
    }

    const document = unwrap(
      await adminClient
        .from("employee_documents")
        .select("id,employee_id,status")
        .eq("id", documentId)
        .maybeSingle(),
    );
    if (!document) {
      throw new ApiError("Document introuvable.", 404);
    }
    if (document.employee_id !== profile.id) {
      throw new ApiError("Document non autorise.", 403);
    }
    if (document.status === "validated") {
      throw new ApiError("Ce document est valide et ne peut plus etre modifie.", 400);
    }

    const updated = unwrap(
      await adminClient
        .from("employee_documents")
        .update({ file_name: fileName, updated_at: new Date().toISOString() })
        .eq("id", documentId)
        .eq("employee_id", profile.id)
        .select("id,file_name")
        .maybeSingle(),
    );
    if (!updated) {
      throw new ApiError("Document introuvable.", 404);
    }

    return NextResponse.json({ document: { id: updated.id, file_name: updated.file_name } });
  },
  { missingSession: "Session salarie manquante." },
);
