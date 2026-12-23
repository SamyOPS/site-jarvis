import { NextResponse } from "next/server";

import { ApiError, unwrap, withActor } from "@/lib/api-handler";
import { MESSAGING_ROLES, MESSAGE_MAX_LENGTH } from "@/domain/messaging";
import {
  assertConversationParticipant,
  MESSAGE_COLUMNS,
  toMessageItem as toItem,
  type MessageRow,
} from "@/lib/messaging-access";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

const SESSION = { missingSession: "Session manquante." };

/** Nombre de messages rendus par page. Le fil se remonte par paquets. */
const PAGE_SIZE = 50;

/*
  Curseur de pagination, tel que rendu par cette route (`createdAt` et `id` d'un message).
  Formats verifies strictement : ces valeurs entrent dans un filtre `or` de PostgREST, ou
  une virgule ou une parenthese changerait le sens de la requete.
*/
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)?$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveConversationId(context: RouteContext) {
  const { id } = await context.params;
  const conversationId = String(id ?? "").trim();
  if (!conversationId) {
    throw new ApiError("Conversation introuvable.", 400);
  }
  return conversationId;
}


/**
 * Fil d'une conversation, du plus ancien au plus recent.
 *
 * La base est interrogee dans l'ordre INVERSE — c'est ce que sait faire l'index, et c'est
 * ce qui permet de prendre les 50 DERNIERS messages. La liste n'est remise a l'endroit
 * qu'au moment de rendre la reponse.
 *
 * `before` (+ `beforeId`) remonte dans l'historique : passer la date et l'identifiant du
 * plus ancien message affiche rend les 50 precedents. Le curseur porte sur le COUPLE
 * (date, id), dans l'ordre du tri : avec la date seule, des messages de meme horodatage
 * a cheval sur deux pages etaient sautes.
 */
export const GET = withActor<RouteContext>(
  [...MESSAGING_ROLES],
  async ({ adminClient, profile, request }, context) => {
    const conversationId = await resolveConversationId(context);
    const { clearedAt } = await assertConversationParticipant(adminClient, profile.id, conversationId);

    const searchParams = new URL(request.url).searchParams;
    const before = searchParams.get("before");
    const beforeId = searchParams.get("beforeId");
    if ((before && !TIMESTAMP_PATTERN.test(before)) || (beforeId && !UUID_PATTERN.test(beforeId))) {
      throw new ApiError("Curseur invalide.", 400);
    }

    let query = adminClient
      .from("messages")
      .select(MESSAGE_COLUMNS)
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(PAGE_SIZE);

    if (before && beforeId) {
      // Strictement avant (date, id) : plus ancien, ou meme date et identifiant inferieur.
      query = query.or(`created_at.lt."${before}",and(created_at.eq."${before}",id.lt.${beforeId})`);
    } else if (before) {
      query = query.lt("created_at", before);
    }
    // Discussion supprimee par l'appelant : l'historique d'avant ne lui est plus rendu.
    if (clearedAt) {
      query = query.gt("created_at", clearedAt);
    }

    const rows = (unwrap(await query) as MessageRow[] | null) ?? [];

    return NextResponse.json({
      items: rows.map(toItem).reverse(),
      hasMore: rows.length === PAGE_SIZE,
    });
  },
  SESSION,
);

/**
 * Envoie un message.
 *
 * Aucun controle d'habilitation au-dela de la participation : le droit d'ecrire a
 * quelqu'un se verifie a l'OUVERTURE du fil. Le reverifier ici rendrait une conversation
 * muette du jour ou une affectation change, en plein echange.
 */
export const POST = withActor<RouteContext>(
  [...MESSAGING_ROLES],
  async ({ adminClient, profile, request }, context) => {
    const conversationId = await resolveConversationId(context);
    await assertConversationParticipant(adminClient, profile.id, conversationId);

    const payload = (await request.json().catch(() => null)) as { body?: unknown } | null;
    const text = typeof payload?.body === "string" ? payload.body.trim() : "";
    if (!text) {
      throw new ApiError("Message vide.", 400);
    }
    if (text.length > MESSAGE_MAX_LENGTH) {
      throw new ApiError(`Message trop long (${MESSAGE_MAX_LENGTH} caracteres maximum).`, 400);
    }

    const row = unwrap(
      await adminClient
        .from("messages")
        .insert({ conversation_id: conversationId, sender_id: profile.id, body: text })
        .select(MESSAGE_COLUMNS)
        .single(),
    ) as MessageRow;

    /*
      La marque de lecture de l'auteur n'est VOLONTAIREMENT pas avancee ici. Le decompte
      des non-lus ecarte deja les messages dont on est l'auteur (`messaging_overview`) :
      la deplacer ne servirait a rien pour soi, et marquerait au passage comme lus les
      messages recus entre-temps et jamais affiches. Seule l'ouverture du fil vaut lecture.
    */
    return NextResponse.json({ message: toItem(row) });
  },
  SESSION,
);
