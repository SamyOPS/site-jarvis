import { NextResponse } from "next/server";

import { withActor } from "@/lib/api-handler";
import { MESSAGING_ROLES } from "@/domain/messaging";
import {
  loadGameForActor,
  gameForActor,
  resignGame,
  resolveGameId,
} from "@/lib/messaging-games";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Abandonne une partie. Une invitation encore en attente peut aussi être annulée par
 * son créateur : elle se clôt sans vainqueur.
 *
 * Les règles vivent dans `resignGame` : le départ d'un groupe s'en sert aussi, pour
 * abandonner en son nom les parties d'un membre qui s'en va.
 */
export const POST = withActor<RouteContext>(
  [...MESSAGING_ROLES],
  async ({ adminClient, profile }, context) => {
    const gameId = resolveGameId((await context.params).id);
    const row = await loadGameForActor(adminClient, profile.id, gameId);
    const updated = await resignGame(adminClient, row, profile.id);
    return NextResponse.json({ game: await gameForActor(adminClient, updated, profile.id) });
  },
  { missingSession: "Session manquante." },
);
