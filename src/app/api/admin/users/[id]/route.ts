import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { recordAdminAction } from "@/lib/admin-audit";
import { ApiError, withActor } from "@/lib/api-handler";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** Roles assignables depuis la page admin. Liste fermee, validee cote serveur. */
const ASSIGNABLE_ROLES = ["candidate", "professional", "salarie", "rh", "admin"] as const;
type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

function isAssignableRole(value: unknown): value is AssignableRole {
  return ASSIGNABLE_ROLES.includes(value as AssignableRole);
}

/**
 * Statuts de verification assignables. C'est le verrou qui separe un compte auto-declare d'un
 * compte reel : `getAuthorizedActor` exige `verified` pour toute route metier. Il etait
 * modifie directement depuis la page admin avec la cle anon.
 */
const ASSIGNABLE_PROFESSIONAL_STATUSES = ["none", "pending", "verified", "rejected"] as const;
type AssignableProfessionalStatus = (typeof ASSIGNABLE_PROFESSIONAL_STATUSES)[number];

function isAssignableProfessionalStatus(
  value: unknown,
): value is AssignableProfessionalStatus {
  return ASSIGNABLE_PROFESSIONAL_STATUSES.includes(value as AssignableProfessionalStatus);
}

const ADMIN_SESSION = { missingSession: "Session admin manquante." };

export const PATCH = withActor<RouteContext>(
  ["admin"],
  async (authorized, context) => {
    const { request } = authorized;

    const { id } = await context.params;
    const targetUserId = String(id ?? "").trim();
    if (!targetUserId) {
      throw new ApiError("Utilisateur cible invalide.", 400);
    }

    const body = (await request.json().catch(() => null)) as {
      role?: unknown;
      professionalStatus?: unknown;
    } | null;

    const hasRole = body?.role !== undefined;
    const hasProfessionalStatus = body?.professionalStatus !== undefined;

    if (!hasRole && !hasProfessionalStatus) {
      throw new ApiError("Aucune modification demandee.", 400);
    }
    if (hasRole && !isAssignableRole(body?.role)) {
      throw new ApiError("Type de compte invalide.", 400);
    }
    if (hasProfessionalStatus && !isAssignableProfessionalStatus(body?.professionalStatus)) {
      throw new ApiError("Statut de compte invalide.", 400);
    }
    const nextRole = hasRole ? (body?.role as AssignableRole) : null;
    const nextProfessionalStatus = hasProfessionalStatus
      ? (body?.professionalStatus as AssignableProfessionalStatus)
      : null;

    // Changer son propre role reviendrait a se retirer l'acces a cette page en un clic,
    // sans moyen de revenir en arriere depuis l'interface. Le statut de verification est
    // soumis a la meme regle : se passer en "rejected" fermerait aussi la porte.
    if (targetUserId === authorized.user.id) {
      throw new ApiError("Tu ne peux pas modifier ton propre compte.", 400);
    }

    const { data: targetProfile, error: targetError } = await authorized.adminClient
      .from("profiles")
      .select("id,role,email,professional_status")
      .eq("id", targetUserId)
      .maybeSingle();

    if (targetError) {
      throw new ApiError(targetError.message, 400);
    }
    if (!targetProfile) {
      throw new ApiError("Profil introuvable.", 404);
    }

    const roleChanges = nextRole !== null && targetProfile.role !== nextRole;
    const statusChanges =
      nextProfessionalStatus !== null &&
      targetProfile.professional_status !== nextProfessionalStatus;
    if (!roleChanges && !statusChanges) {
      return NextResponse.json({ success: true, profile: targetProfile });
    }

    /*
      Le role d'un AUTRE administrateur n'est jamais modifiable d'ici — meme regle que la
      reinitialisation de son mot de passe (voir ./password). Sans elle, un seul compte
      admin compromis retrogradait tous les autres puis restait seul maitre du back-office.
      La retrogradation d'un admin passe par la console Supabase, hors de l'application.
      Cette regle couvre aussi l'ancien garde « dernier administrateur ».
    */
    if (roleChanges && targetProfile.role === "admin") {
      throw new ApiError(
        "Le role d'un administrateur ne peut pas etre modifie depuis cette page.",
        403,
      );
    }

    // Les affectations RH sont volontairement conservees : elles restent sans effet tant
    // que le role n'est pas "rh", et redonner le role restitue le perimetre a l'identique.
    const { data: updatedProfile, error: updateError } = await authorized.adminClient
      .from("profiles")
      .update({
        ...(roleChanges ? { role: nextRole } : {}),
        ...(statusChanges ? { professional_status: nextProfessionalStatus } : {}),
      })
      .eq("id", targetUserId)
      .select("id,email,full_name,role,professional_status,company_name")
      .single();

    if (updateError || !updatedProfile) {
      throw new ApiError(updateError?.message ?? "Mise a jour du type de compte impossible.", 400);
    }

    /*
      Promotion admin : le rang est aussi pose dans `app_metadata`, que `getAuthorizedActor`
      exige en plus de `profiles.role`. Seule la cle de service peut l'ecrire — c'est ce qui
      empeche une ecriture frauduleuse dans `profiles` de suffire a devenir admin.

      GoTrue FUSIONNE `app_metadata` cle par cle (une valeur null retire la cle) : les cles
      existantes (`provider`, `providers`) sont conservees.

      Ecrit APRES le profil : si cette etape echoue, le profil est remis a son role
      precedent. Au pire (echec des deux), le compte porte le role admin sans le jeton
      correspondant et se voit tout refuser — l'echec reste ferme, jamais ouvert.
      Le nouvel admin n'a ses droits qu'a son prochain jeton (reconnexion, ou
      rafraichissement automatique dans l'heure).
    */
    if (roleChanges && nextRole === "admin") {
      const { error: metadataError } = await authorized.adminClient.auth.admin.updateUserById(
        targetUserId,
        { app_metadata: { role: "admin" } },
      );
      if (metadataError) {
        await authorized.adminClient
          .from("profiles")
          .update({
            role: targetProfile.role,
            professional_status: targetProfile.professional_status,
          })
          .eq("id", targetUserId);
        throw new ApiError(
          `Promotion administrateur impossible : ${metadataError.message}`,
          400,
        );
      }
    }

    if (roleChanges) {
      await recordAdminAction(authorized.adminClient, {
        actorId: authorized.user.id,
        actorEmail: authorized.profile.email,
        targetId: targetProfile.id,
        targetEmail: targetProfile.email,
        action: "role_change",
        details: { from: targetProfile.role, to: nextRole },
      });
    }
    if (statusChanges) {
      await recordAdminAction(authorized.adminClient, {
        actorId: authorized.user.id,
        actorEmail: authorized.profile.email,
        targetId: targetProfile.id,
        targetEmail: targetProfile.email,
        action: "professional_status_change",
        details: { from: targetProfile.professional_status, to: nextProfessionalStatus },
      });
    }

    return NextResponse.json({ success: true, profile: updatedProfile });
  },
  ADMIN_SESSION,
);

/** Erreur PostgREST « relation inexistante » : la table est optionnelle selon l'environnement. */
function isMissingRelationError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === "42P01" || /does not exist/i.test(error.message ?? "");
}

type PostgrestErrorLike = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
};

/**
 * Detail complet d'une erreur Postgres.
 *
 * `message` seul ne suffit pas a identifier ce qui bloque : c'est `details` qui nomme la
 * contrainte et la ligne fautive, et `code` qui dit s'il s'agit d'une cle etrangere
 * (23503), d'une contrainte de verification (23514) ou d'un NOT NULL (23502). Une
 * suppression qui echoue sans laisser de trace exploitable oblige a deviner — ce qui a
 * coute plusieurs allers-retours sur ce defaut precis.
 */
function describeError(error: PostgrestErrorLike) {
  return [
    error.message ?? "erreur inconnue",
    error.code ? `[${error.code}]` : null,
    error.details ? `details: ${error.details}` : null,
    error.hint ? `hint: ${error.hint}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Supprime les donnees personnelles rattachees a un compte avant sa suppression.
 *
 * La route se contentait de supprimer le compte auth puis le profil : les documents, leurs
 * fichiers et l'historique restaient indefiniment. Sur une application RH, c'est le droit a
 * l'effacement qui n'etait pas honore.
 *
 * Les fichiers partent avant les lignes qui les designent, faute de quoi un echec du storage
 * laisse des fichiers que plus rien ne reference.
 */
async function purgeUserData(adminClient: SupabaseClient, userId: string) {
  const { data: documents, error: documentsError } = await adminClient
    .from("employee_documents")
    .select("id,storage_bucket,storage_path")
    .eq("employee_id", userId);
  if (documentsError && !isMissingRelationError(documentsError)) {
    throw new Error(`Lecture des documents impossible : ${documentsError.message}`);
  }

  const documentRows = (documents ?? []) as Array<{
    id: string;
    storage_bucket: string | null;
    storage_path: string | null;
  }>;

  const pathsByBucket = new Map<string, string[]>();
  for (const row of documentRows) {
    if (!row.storage_path) continue;
    const bucket = row.storage_bucket || "employee-documents";
    pathsByBucket.set(bucket, [...(pathsByBucket.get(bucket) ?? []), row.storage_path]);
  }
  for (const [bucket, paths] of pathsByBucket.entries()) {
    for (let index = 0; index < paths.length; index += 100) {
      const { error: storageError } = await adminClient.storage
        .from(bucket)
        .remove(paths.slice(index, index + 100));
      if (storageError) {
        throw new Error(`Suppression des fichiers impossible : ${storageError.message}`);
      }
    }
  }

  /*
    Photo de profil. C'est une donnee personnelle stockee hors de la table : la laisser
    ferait survivre le portrait d'un compte efface. L'echec n'interrompt pas — un fichier
    orphelin dans un bucket est moins grave qu'une suppression bloquee a mi-chemin.
  */
  const { data: avatarProfile } = await adminClient
    .from("profiles")
    .select("avatar_url")
    .eq("id", userId)
    .maybeSingle();
  const avatarPath = (avatarProfile as { avatar_url?: string | null } | null)?.avatar_url;
  // Seulement sous `<id>/` : `avatar_url` a pu etre ecrit par l'utilisateur lui-meme, et
  // y designer la photo d'un autre la ferait supprimer ici (meme garde qu'api/account/avatar).
  if (avatarPath && avatarPath.startsWith(`${userId}/`) && !avatarPath.split("/").includes("..")) {
    await adminClient.storage.from("avatars").remove([avatarPath]);
  }

  const documentIds = documentRows.map((row) => row.id);
  const { data: craRecords } = await adminClient
    .from("cra_records")
    .select("id")
    .eq("employee_id", userId);
  const craIds = ((craRecords ?? []) as Array<{ id: string }>).map((row) => row.id);

  // Ordre impose par les references : evenements et entrees avant leurs parents.
  const steps: Array<{ label: string; run: () => PromiseLike<{ error: unknown }> }> = [
    ...(documentIds.length
      ? [
          {
            label: "document_events",
            run: () => adminClient.from("document_events").delete().in("document_id", documentIds),
          },
        ]
      : []),
    {
      label: "document_events (acteur)",
      run: () => adminClient.from("document_events").delete().eq("actor_id", userId),
    },
    ...(craIds.length
      ? [
          {
            label: "cra_entries",
            run: () => adminClient.from("cra_entries").delete().in("cra_id", craIds),
          },
        ]
      : []),
    {
      label: "cra_records",
      run: () => adminClient.from("cra_records").delete().eq("employee_id", userId),
    },
    {
      label: "employee_documents",
      run: () => adminClient.from("employee_documents").delete().eq("employee_id", userId),
    },
    {
      label: "document_requests",
      run: () => adminClient.from("document_requests").delete().eq("employee_id", userId),
    },
    {
      label: "document_folders",
      run: () => adminClient.from("document_folders").delete().eq("owner_user_id", userId),
    },
    {
      label: "employee_billing_profiles",
      run: () => adminClient.from("employee_billing_profiles").delete().eq("employee_id", userId),
    },
    {
      // Apres cra_records : les lignes de CRA referencent les missions. La cascade depuis
      // `profiles` couvrirait le cas nominal, mais cette etape reste necessaire si la
      // cle etrangere n'a pas pu etre posee (schema non versionne).
      label: "employee_missions",
      run: () => adminClient.from("employee_missions").delete().eq("employee_id", userId),
    },
    {
      label: "rh_employee_assignments (collaborateur)",
      run: () => adminClient.from("rh_employee_assignments").delete().eq("employee_id", userId),
    },
    {
      label: "rh_employee_assignments (RH)",
      run: () => adminClient.from("rh_employee_assignments").delete().eq("rh_id", userId),
    },
    {
      label: "profile_cvs",
      run: () => adminClient.from("profile_cvs").delete().eq("user_id", userId),
    },
    {
      // Preferences d'affichage : strictement personnelles. Aucune cle etrangere ne les
      // rattache au profil, elles survivaient donc au compte sans jamais le signaler.
      label: "user_dashboard_preferences",
      run: () =>
        adminClient.from("user_dashboard_preferences").delete().eq("user_id", userId),
    },
    {
      // Candidatures : donnees du candidat lui-meme, et `candidate_id` est NOT NULL —
      // elles retenaient la suppression de tout compte ayant postule.
      label: "applications",
      run: () => adminClient.from("applications").delete().eq("candidate_id", userId),
    },
  ];

  /*
    Ce dont le compte est l'AUTEUR, et non le sujet.
    
    Ces lignes concernent d'autres personnes : le document televerse appartient au
    collaborateur, pas au RH qui l'a depose ; la demande attend une piece d'un tiers. Les
    supprimer effacerait le dossier de quelqu'un d'autre. On detache donc l'auteur, comme
    le fait `messages.sender_id` a la suppression d'un compte.

    C'est ce qui manquait pour supprimer un compte RH : ses depots pour autrui le
    retenaient, et `employee_documents.uploaded_by` etait NOT NULL (voir la migration
    20260922030000, indispensable a cette etape).
  */
  const detachSteps: Array<{ label: string; run: () => PromiseLike<{ error: unknown }> }> = [
    {
      label: "employee_documents (deposant)",
      run: () =>
        adminClient
          .from("employee_documents")
          .update({ uploaded_by: null })
          .eq("uploaded_by", userId),
    },
    {
      label: "employee_documents (controleur)",
      run: () =>
        adminClient
          .from("employee_documents")
          .update({ reviewed_by: null })
          .eq("reviewed_by", userId),
    },
    {
      label: "rh_employee_assignments (auteur)",
      run: () =>
        adminClient
          .from("rh_employee_assignments")
          .update({ created_by: null })
          .eq("created_by", userId),
    },
    {
      label: "document_requests (demandeur)",
      run: () =>
        adminClient
          .from("document_requests")
          .update({ requested_by: null })
          .eq("requested_by", userId),
    },
    {
      label: "job_offers (auteur)",
      run: () =>
        adminClient.from("job_offers").update({ created_by: null }).eq("created_by", userId),
    },
    {
      label: "news (auteur)",
      run: () => adminClient.from("news").update({ author_id: null }).eq("author_id", userId),
    },
  ];

  for (const step of detachSteps) {
    const { error } = (await step.run()) as { error: PostgrestErrorLike | null };
    if (error && !isMissingRelationError(error)) {
      console.error("[admin] detachement echoue", { step: step.label, userId, error });
      throw new Error(`Detachement ${step.label} impossible : ${describeError(error)}`);
    }
  }

  for (const step of steps) {
    const { error } = (await step.run()) as { error: PostgrestErrorLike | null };
    if (error && !isMissingRelationError(error)) {
      console.error("[admin] purge echouee", { step: step.label, userId, error });
      throw new Error(`Suppression ${step.label} impossible : ${describeError(error)}`);
    }
  }

  return { deletedDocuments: documentIds.length };
}

export const DELETE = withActor<RouteContext>(
  ["admin"],
  async (authorized, context) => {

    const { id } = await context.params;
    const targetUserId = String(id ?? "").trim();
    if (!targetUserId) {
      throw new ApiError("Utilisateur cible invalide.", 400);
    }
    if (targetUserId === authorized.user.id) {
      throw new ApiError("Tu ne peux pas supprimer ton propre compte admin.", 400);
    }

    // Lu avant toute suppression : le role decide si l'operation est permise, et l'e-mail
    // doit survivre au compte dans le journal d'administration.
    const { data: targetProfile, error: targetError } = await authorized.adminClient
      .from("profiles")
      .select("id,email,role")
      .eq("id", targetUserId)
      .maybeSingle();
    if (targetError) {
      throw new ApiError(targetError.message, 400);
    }

    // Meme regle que le changement de role et le mot de passe : un admin ne supprime pas
    // un autre admin, sans quoi un seul compte compromis effacait tous les autres.
    // Un profil absent (compte auth orphelin) reste supprimable.
    if (targetProfile?.role === "admin") {
      throw new ApiError(
        "Un compte administrateur ne peut pas etre supprime depuis cette page.",
        403,
      );
    }

    // Le compte auth est supprime en dernier. Dans l'ordre inverse, un echec en cours de
    // route laissait un compte auth deja detruit et des donnees orphelines, sans aucun moyen
    // de relancer l'operation depuis l'interface. Ici, tout echec laisse le compte intact et
    // l'admin peut simplement reessayer.
    let purgeSummary: { deletedDocuments: number };
    try {
      purgeSummary = await purgeUserData(authorized.adminClient, targetUserId);
    } catch (purgeError) {
      throw new ApiError(
        purgeError instanceof Error
          ? purgeError.message
          : "Suppression des donnees du compte impossible.",
        400,
      );
    }

    const { error: deleteProfileError } = await authorized.adminClient
      .from("profiles")
      .delete()
      .eq("id", targetUserId);
    if (deleteProfileError) {
      console.error("[admin] suppression du profil echouee", {
        userId: targetUserId,
        error: deleteProfileError,
      });
      throw new ApiError(
        `Suppression du profil impossible : ${describeError(deleteProfileError)}`,
        400,
      );
    }

    // Journalise des que le profil est supprime, avant le compte auth : un echec de cette
    // derniere etape n'enleve rien au fait que les donnees ont disparu. `targetId` est null
    // car la ligne `profiles` visee par la cle etrangere n'existe plus ; l'identifiant est
    // conserve dans le detail.
    await recordAdminAction(authorized.adminClient, {
      actorId: authorized.user.id,
      actorEmail: authorized.profile.email,
      targetId: null,
      targetEmail: targetProfile?.email ?? null,
      action: "account_delete",
      details: { userId: targetUserId, ...purgeSummary },
    });

    const { error: deleteAuthError } = await authorized.adminClient.auth.admin.deleteUser(
      targetUserId,
    );
    if (deleteAuthError) {
      throw new ApiError(`Donnees supprimees, mais compte auth non supprime : ${deleteAuthError.message}`, 400);
    }

    return NextResponse.json({ success: true, ...purgeSummary });
  },
  ADMIN_SESSION,
);
