import type { SupabaseClient } from "@supabase/supabase-js";

import { ApiError, unwrap } from "@/lib/api-handler";
import { assertConversationParticipant } from "@/lib/messaging-access";
import {
  gameCatalogEntry,
  gameResultBody,
  isMultiplayerGame,
  type GameItem,
  type GameResultMeta,
  type GamePrivate,
  type GameResult,
  type GameSeat,
  type GameState,
  type GameStatus,
  type GameType,
  type MultiplayerTurnState,
} from "@/domain/games";
import { GAME_ENGINES } from "@/lib/game-engines";
import { MULTIPLAYER_ENGINES, forfeitMultiplayer, type MultiplayerContext } from "@/lib/multiplayer-engines";

/**
 * Accès aux parties de la messagerie, côté serveur.
 *
 * Voir une partie suppose de participer à sa conversation — la même règle que pour lire
 * le fil, et pour la même raison : l'invitation y a été postée.
 */

export const GAME_COLUMNS =
  "id,conversation_id,game_type,status,created_by,player_one_id,player_two_id,players,winner_id,state,result,result_reason,updated_at";

export type GameRow = {
  id: string;
  conversation_id: string;
  game_type: GameType;
  status: GameStatus;
  created_by: string | null;
  player_one_id: string | null;
  player_two_id: string | null;
  /** Jeux à plusieurs : joueurs dans l'ordre du tour. Vide pour un jeu à deux. */
  players: string[] | null;
  winner_id: string | null;
  state: GameState;
  result: GameResult | null;
  result_reason: string | null;
  updated_at: string;
};

/** État d'une partie à sa création. Un jeu à plusieurs commence en salle d'attente. */
export function initialGameState(type: GameType): GameState {
  if (isMultiplayerGame(type)) return { lobby: true };
  return GAME_ENGINES[type].initial();
}

/** Le jeu garde-t-il des données cachées, à rendre à chacun avec la partie ? */
function hasSecrets(type: GameType) {
  return isMultiplayerGame(type)
    ? !!MULTIPLAYER_ENGINES[type].hasSecrets
    : !!GAME_ENGINES[type].hasSecrets;
}

/** Joueurs dans l'ordre : la liste d'un jeu à plusieurs, les deux places sinon. */
export function playersOf(row: Pick<GameRow, "game_type" | "players" | "player_one_id" | "player_two_id">) {
  if (isMultiplayerGame(row.game_type)) return row.players ?? [];
  return [row.player_one_id, row.player_two_id].filter((id): id is string => Boolean(id));
}

/** Contexte d'un moteur à plusieurs : secrets lus et écrits par rang de joueur. */
export function multiplayerContext(
  secrets: SecretBuffer,
  row: GameRow,
  actorId: string,
  payload: Record<string, unknown> | null,
): MultiplayerContext {
  const players = playersOf(row);
  return {
    gameId: row.id,
    state: row.state,
    player: players.indexOf(actorId),
    count: players.length,
    isCreator: row.created_by === actorId,
    payload,
    loadSecret: (player) => secrets.load(players[player] ?? null),
    saveSecret: (player, data) => secrets.save(players[player] ?? null, data),
  };
}

export function toGameItem(row: GameRow, privateData?: GamePrivate): GameItem {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    gameType: row.game_type,
    status: row.status,
    createdBy: row.created_by,
    playerOneId: row.player_one_id,
    playerTwoId: row.player_two_id,
    players: playersOf(row),
    winnerId: row.winner_id ?? null,
    state: row.state,
    result: row.result,
    resultReason: row.result_reason,
    updatedAt: row.updated_at,
    ...(privateData ? { private: privateData } : {}),
  };
}

export function profileAtSeat(row: GameRow, seat: GameSeat) {
  return seat === "player_one" ? row.player_one_id : row.player_two_id;
}

/** Donnees cachees d'un joueur, ou null s'il n'en a pas encore. */
export async function loadSecret<T>(
  adminClient: SupabaseClient,
  gameId: string,
  profileId: string | null,
): Promise<T | null> {
  if (!profileId) return null;
  const row = unwrap(
    await adminClient
      .from("game_secrets")
      .select("data")
      .eq("game_id", gameId)
      .eq("profile_id", profileId)
      .maybeSingle(),
  ) as { data: T } | null;
  return row?.data ?? null;
}

/**
 * Secrets d'UNE transition de partie (coup, lancement, abandon), tenus en mémoire
 * jusqu'à ce que la nouvelle version de la partie soit écrite.
 *
 * POURQUOI. Les moteurs écrivaient les secrets au fil du calcul, donc AVANT l'écriture
 * conditionnelle de `games` (`updateGameIfUnchanged`). Quand celle-ci perdait (409), les
 * secrets restaient écrits pour un coup qui n'avait pas eu lieu : dix « +2 » envoyés en
 * parallèle faisaient piocher une vingtaine de cartes à la victime. Désormais un moteur
 * n'écrit que dans ce tampon ; ses lectures y trouvent d'abord ce qu'il vient d'écrire,
 * et le tampon n'est versé dans `game_secrets` qu'APRÈS le succès de l'écriture
 * conditionnelle (`updateGameWithSecrets`). Un coup refusé ne laisse donc aucune trace.
 * L'écriture directe d'un secret n'est volontairement plus exportée : tout passe par ici.
 *
 * Fenêtre résiduelle, assumée faute de transaction possible côté PostgREST : entre
 * l'écriture de la partie et celle des secrets (un aller-retour), un autre joueur peut
 * lire l'ancien secret. Au pire, son coup échoue (« introuvable », 409) ou s'appuie sur
 * une main d'un coup en retard ; rien qui se provoque à volonté, contrairement au 409.
 */
export type SecretBuffer = {
  load: <T>(profileId: string | null) => Promise<T | null>;
  save: (profileId: string | null, data: unknown) => Promise<void>;
  /** Verse les secrets en attente, en une seule requête (donc tout ou rien). */
  flush: () => Promise<void>;
};

export function secretBuffer(adminClient: SupabaseClient, gameId: string): SecretBuffer {
  const pending = new Map<string, unknown>();
  return {
    async load<T>(profileId: string | null) {
      if (profileId && pending.has(profileId)) return pending.get(profileId) as T;
      return loadSecret<T>(adminClient, gameId, profileId);
    },
    async save(profileId, data) {
      // Même refus qu'une écriture directe : un rang sans joueur est une incohérence.
      if (!profileId) throw new ApiError("Joueur introuvable.", 409);
      pending.set(profileId, data);
    },
    async flush() {
      if (!pending.size) return;
      const rows = Array.from(pending, ([profileId, data]) => ({ game_id: gameId, profile_id: profileId, data }));
      unwrap(await adminClient.from("game_secrets").upsert(rows));
      pending.clear();
    },
  };
}

/**
 * Écrit la nouvelle version de la partie (conditionnelle, 409 si elle a bougé), PUIS les
 * secrets calculés pour elle. Voir `SecretBuffer` pour la raison de cet ordre.
 *
 * Le versement des secrets est retenté une fois : c'est un upsert, le rejouer est sans
 * effet de bord. S'il échoue encore, la partie est remise dans l'état lu — si personne
 * ne l'a touchée entre-temps — plutôt que de laisser un état public sans les secrets qui
 * vont avec (joueur « prêt » sans flotte, partie lancée sans personnages : bloquée).
 */
export async function updateGameWithSecrets(
  adminClient: SupabaseClient,
  current: GameRow,
  patch: Partial<Omit<GameRow, "id" | "conversation_id" | "updated_at">>,
  secrets: SecretBuffer,
) {
  const updated = await updateGameIfUnchanged(adminClient, current, patch);
  try {
    await secrets.flush().catch(() => secrets.flush());
  } catch (error) {
    const previous = Object.fromEntries(
      Object.keys(patch).map((key) => [key, current[key as keyof GameRow]]),
    );
    const { data: restored } = await adminClient
      .from("games")
      .update({ ...previous, updated_at: new Date().toISOString() })
      .eq("id", current.id)
      .eq("updated_at", updated.updated_at)
      .select("id")
      .maybeSingle();
    console.error("[jeux] secrets non écrits", current.id, restored ? "partie rétablie" : "partie NON rétablie", error);
    throw new ApiError("La partie n'a pas pu être enregistrée, réessayez.", 503);
  }
  return updated;
}

/**
 * La partie telle que l'appelant a le droit de la voir : la ligne publique, plus ses
 * propres donnees cachees. Celles de l'adversaire seulement une fois la partie terminee.
 */
export async function gameForActor(adminClient: SupabaseClient, row: GameRow, actorId: string) {
  if (!hasSecrets(row.game_type)) return toGameItem(row);
  // Jeu à plusieurs : ses propres secrets seulement, même une fois la partie finie.
  if (isMultiplayerGame(row.game_type) || row.status !== "finished") {
    return toGameItem(row, { secret: await loadSecret(adminClient, row.id, actorId) });
  }

  // Les deux lectures sont independantes : en parallele, un aller-retour de moins.
  const opponentId = row.player_one_id === actorId ? row.player_two_id : row.player_one_id;
  const [secret, opponentSecret] = await Promise.all([
    loadSecret(adminClient, row.id, actorId),
    loadSecret(adminClient, row.id, opponentId),
  ]);
  return toGameItem(row, { secret, opponentSecret });
}

/** Charge une partie et vérifie que l'appelant participe à sa conversation. */
export async function loadGameForActor(
  adminClient: SupabaseClient,
  actorId: string,
  gameId: string,
) {
  const row = unwrap(
    await adminClient.from("games").select(GAME_COLUMNS).eq("id", gameId).maybeSingle(),
  ) as GameRow | null;
  // Même réponse qu'une partie inexistante : ne pas confirmer l'existence d'une partie
  // à quelqu'un qui n'y a pas accès.
  if (!row) throw new ApiError("Partie introuvable.", 404);
  await assertConversationParticipant(adminClient, actorId, row.conversation_id).catch(() => {
    throw new ApiError("Partie introuvable.", 404);
  });
  return row;
}

/**
 * Écrit une nouvelle version de la partie, à condition qu'elle n'ait pas bougé depuis
 * sa lecture. Deux coups envoyés en même temps (double clic, deux onglets) ne doivent
 * pas s'appliquer tous les deux sur la même position : le second échoue en 409.
 */
export async function updateGameIfUnchanged(
  adminClient: SupabaseClient,
  current: GameRow,
  patch: Partial<Omit<GameRow, "id" | "conversation_id" | "updated_at">>,
) {
  const row = unwrap(
    await adminClient
      .from("games")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", current.id)
      .eq("updated_at", current.updated_at)
      .select(GAME_COLUMNS)
      .maybeSingle(),
  ) as GameRow | null;
  if (!row) throw new ApiError("La partie a changé entre-temps, réessayez.", 409);
  return row;
}

export function resolveGameId(value: unknown) {
  const gameId = String(value ?? "").trim();
  if (!gameId) throw new ApiError("Partie introuvable.", 400);
  return gameId;
}

function winnerOf(row: Pick<GameRow, "result" | "player_one_id" | "player_two_id" | "winner_id">) {
  if (row.result === "winner") return row.winner_id;
  if (row.result === "player_one") return row.player_one_id;
  if (row.result === "player_two") return row.player_two_id;
  return null;
}

/**
 * Poste le résultat d'une partie qui vient de se terminer, avec le score cumulé des deux
 * joueurs à ce jeu, dans CETTE conversation.
 *
 * Le score est RECALCULÉ depuis l'historique des parties plutôt que tenu dans un
 * compteur : aucune valeur à maintenir, donc rien qui puisse diverger des parties
 * réellement jouées.
 *
 * Le message n'a pas d'auteur et naît marqué comme notifié : ce n'est pas un message à
 * lire, il ne doit ni compter comme non lu ni déclencher de rappel par e-mail.
 *
 * Un échec est journalisé sans remonter : la partie est déjà close, refuser la réponse au
 * joueur pour un message de fil manquant serait pire que le message manquant.
 */
export async function postGameResult(adminClient: SupabaseClient, row: GameRow) {
  if (row.status !== "finished") return;
  const entry = gameCatalogEntry(row.game_type);
  if (!entry) return;

  try {
    /*
      Score entre ces DEUX joueurs, limité à la conversation de la partie. Compter les
      autres conversations publiait dans un groupe le bilan de parties jouées en privé :
      les membres apprenaient que deux d'entre eux jouaient ensemble ailleurs, et combien.
      Les identifiants viennent de la base (uuid), pas du client : ils peuvent entrer tels
      quels dans le filtre.
    */
    type HistoryRow = Pick<GameRow, "result" | "player_one_id" | "player_two_id" | "winner_id">;
    const multiplayer = isMultiplayerGame(row.game_type);
    const [a, b] = [row.player_one_id, row.player_two_id];
    let history: HistoryRow[] = [];
    if (multiplayer) {
      /*
        Jeu à plusieurs : classement de la CONVERSATION à ce jeu. Les joueurs changent
        d'une partie à l'autre dans un groupe ; un face-à-face n'aurait pas de sens.
      */
      history =
        (unwrap(
          await adminClient
            .from("games")
            .select("result,player_one_id,player_two_id,winner_id")
            .eq("conversation_id", row.conversation_id)
            .eq("game_type", row.game_type)
            .eq("status", "finished")
            .not("result", "is", null),
        ) as HistoryRow[] | null) ?? [];
    } else if (a && b) {
      history =
        (unwrap(
          await adminClient
            .from("games")
            .select("result,player_one_id,player_two_id,winner_id")
            .eq("conversation_id", row.conversation_id)
            .eq("game_type", row.game_type)
            .eq("status", "finished")
            .not("result", "is", null)
            .or(
              `and(player_one_id.eq.${a},player_two_id.eq.${b}),and(player_one_id.eq.${b},player_two_id.eq.${a})`,
            ),
        ) as HistoryRow[] | null) ?? [];
    }

    const wins: Record<string, number> = {};
    let draws = 0;
    for (const game of history) {
      if (game.result === "draw") {
        draws += 1;
        continue;
      }
      const winner = winnerOf(game);
      if (winner) wins[winner] = (wins[winner] ?? 0) + 1;
    }

    const cancelled = row.result === null;
    const meta: GameResultMeta = {
      gameType: row.game_type,
      outcome: cancelled ? "cancelled" : row.result === "draw" ? "draw" : "win",
      winnerId: winnerOf(row),
      reason: row.result_reason,
      players: multiplayer ? playersOf(row) : [row.player_one_id, row.player_two_id],
      wins,
      draws,
      ...(multiplayer ? { multiplayer: true } : {}),
    };

    unwrap(
      await adminClient.from("messages").insert({
        conversation_id: row.conversation_id,
        sender_id: null,
        body: gameResultBody(entry, cancelled),
        game_id: row.id,
        kind: "game_result",
        meta,
        email_notified_at: new Date().toISOString(),
      }),
    );
  } catch (error) {
    console.error("[jeux] resultat non poste", row.id, error);
  }
}

/**
 * Lance une partie à plusieurs avec ces joueurs : le moteur pose l'état initial et
 * distribue les secrets (mains d'UNO), puis la partie passe « en cours ».
 */
export async function startMultiplayerGame(adminClient: SupabaseClient, row: GameRow, players: string[]) {
  if (!isMultiplayerGame(row.game_type)) throw new ApiError("Partie introuvable.", 404);
  // Mains distribuées en mémoire : écrites seulement si ce lancement l'emporte.
  const secrets = secretBuffer(adminClient, row.id);
  const state = await MULTIPLAYER_ENGINES[row.game_type].start({
    gameId: row.id,
    count: players.length,
    loadSecret: (player) => secrets.load(players[player] ?? null),
    saveSecret: (player, data) => secrets.save(players[player] ?? null, data),
  });
  return updateGameWithSecrets(adminClient, row, { players, state, status: "active" }, secrets);
}

/** Champs à écrire pour clore une partie à plusieurs. `winner` : rang, ou null pour une égalité. */
export function multiplayerFinish(row: GameRow, winner: number | null, reason: string | null) {
  const players = playersOf(row);
  return {
    status: "finished" as const,
    result: winner === null ? ("draw" as const) : ("winner" as const),
    winner_id: winner === null ? null : (players[winner] ?? null),
    result_reason: reason,
  };
}

/**
 * Abandon d'une partie par ce joueur — ou annulation d'une invitation encore en attente
 * par son créateur. Partagé par la route `resign` et par le départ d'un groupe, pour que
 * le résultat, le tour suivant et le message de fin soient les mêmes dans les deux cas.
 *
 * Jeu à plusieurs. En salle d'attente, le créateur annule l'invitation ; un autre joueur
 * quitte simplement la table. En cours, le joueur sort du tour — la partie continue sans
 * lui, et s'il ne reste qu'un joueur, celui-ci gagne.
 */
export async function resignGame(adminClient: SupabaseClient, row: GameRow, actorId: string) {
  if (row.status === "finished") return row;

  if (isMultiplayerGame(row.game_type)) {
    const players = row.players ?? [];
    if (!players.includes(actorId)) throw new ApiError("Vous ne jouez pas cette partie.", 403);

    if (row.status === "pending") {
      const updated =
        row.created_by === actorId
          ? await updateGameIfUnchanged(adminClient, row, {
              status: "finished",
              result: null,
              result_reason: "cancelled",
            })
          : await updateGameIfUnchanged(adminClient, row, {
              players: players.filter((id) => id !== actorId),
            });
      await postGameResult(adminClient, updated);
      return updated;
    }

    // L'abandon peut faire piocher le joueur suivant (UNO) : secrets en tampon, comme un coup.
    const secrets = secretBuffer(adminClient, row.id);
    const ctx = multiplayerContext(secrets, row, actorId, null);
    if ((row.state as MultiplayerTurnState).out?.includes(ctx.player)) {
      throw new ApiError("Vous avez déjà quitté cette partie.", 409);
    }
    const outcome = await forfeitMultiplayer(row.game_type, ctx);
    const updated = await updateGameWithSecrets(
      adminClient,
      row,
      {
        state: outcome.state,
        ...(outcome.finished ? multiplayerFinish(row, outcome.winner ?? null, outcome.reason ?? null) : {}),
      },
      secrets,
    );
    await postGameResult(adminClient, updated);
    return updated;
  }

  const isPlayerOne = row.player_one_id === actorId;
  const isPlayerTwo = row.player_two_id === actorId;
  if (!isPlayerOne && !isPlayerTwo) throw new ApiError("Vous ne jouez pas cette partie.", 403);

  const pending = row.status === "pending";
  const updated = await updateGameIfUnchanged(adminClient, row, {
    status: "finished",
    result: pending ? null : isPlayerOne ? "player_two" : "player_one",
    result_reason: pending ? "cancelled" : "resign",
  });
  await postGameResult(adminClient, updated);
  return updated;
}

/** Ce joueur a-t-il encore quelque chose à abandonner dans cette partie ? */
function stillPlaying(row: GameRow, profileId: string) {
  if (row.status === "finished") return false;
  if (isMultiplayerGame(row.game_type)) {
    const index = (row.players ?? []).indexOf(profileId);
    if (index < 0) return false;
    return row.status === "pending" || !(row.state as MultiplayerTurnState).out?.includes(index);
  }
  return row.player_one_id === profileId || row.player_two_id === profileId;
}

/**
 * Départ d'un groupe (départ volontaire ou retrait par le créateur) : chaque partie en
 * cours où ces membres jouent est abandonnée en leur nom, et leurs invitations en attente
 * sont annulées — exactement comme s'ils avaient cliqué « Abandonner » (`resignGame`).
 *
 * Sans cela, la partie attendait indéfiniment le coup d'un joueur qui ne voit plus le
 * fil, et ne pouvait plus le jouer (la participation est contrôlée à chaque coup).
 *
 * Ne lève jamais : le départ est déjà acquis, une partie récalcitrante ne doit pas le
 * faire échouer. Un coup joué au même instant rend l'écriture caduque (409) : la partie
 * est relue et l'abandon retenté, quelques fois au plus.
 */
export async function forfeitGamesOnDeparture(
  adminClient: SupabaseClient,
  conversationId: string,
  profileIds: string[],
) {
  if (!profileIds.length) return;
  let rows: GameRow[] = [];
  try {
    rows =
      (unwrap(
        await adminClient
          .from("games")
          .select(GAME_COLUMNS)
          .eq("conversation_id", conversationId)
          .neq("status", "finished"),
      ) as GameRow[] | null) ?? [];
  } catch (error) {
    console.error("[jeux] abandon au départ du groupe", conversationId, error);
    return;
  }

  for (const found of rows) {
    try {
      // Chaque abandon part de la version écrite par le précédent, sinon il serait un 409.
      let row: GameRow | null = found;
      for (const profileId of profileIds) {
        // Une fois l'abandon écrit, `stillPlaying` devient faux et la boucle s'arrête.
        for (let attempt = 0; row && stillPlaying(row, profileId) && attempt < 3; attempt += 1) {
          try {
            row = await resignGame(adminClient, row, profileId);
          } catch (error) {
            if (!(error instanceof ApiError && error.status === 409)) throw error;
            row = unwrap(
              await adminClient.from("games").select(GAME_COLUMNS).eq("id", found.id).maybeSingle(),
            ) as GameRow | null;
          }
        }
      }
    } catch (error) {
      console.error("[jeux] abandon au départ du groupe", found.id, error);
    }
  }
}
