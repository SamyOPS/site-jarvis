import { NextResponse } from "next/server";

import { cronAuthorizationError } from "@/lib/cron-auth";
import { getServerSupabaseClients } from "@/lib/server-supabase";
import { notificationSettingsByUser } from "@/lib/notification-preferences";
import { GROUP_MAX_MEMBERS, canUseMessaging, displayContactName } from "@/domain/messaging";
import type { NotificationSettings } from "@/domain/account-settings";
import { notifyUnreadMessages } from "@/lib/email";

export const runtime = "nodejs";
/*
  Un passage envoie un e-mail par destinataire : la duree est bornee explicitement plutot
  que laissee au defaut de l'hebergeur, et la boucle s'arrete d'elle-meme avant (voir
  SEND_BUDGET_MS).
*/
export const maxDuration = 60;

/**
 * Rappel par e-mail des messages non lus.
 *
 * DECLENCHEMENT : cette route n'est pas appelee par l'application. Elle attend un
 * planificateur externe (cron Vercel, GitHub Actions, planificateur de l'hebergeur) qui
 * la frappe toutes les quinze minutes environ avec le secret partage.
 *
 * ELLE N'EST PAS AUTHENTIFIEE PAR UNE SESSION : il n'y a pas d'utilisateur derriere un
 * cron. Le secret `MESSAGING_CRON_SECRET` tient lieu d'autorisation. Sans lui en
 * environnement, la route refuse de s'executer plutot que de s'ouvrir — une tache qui
 * envoie des e-mails ne doit jamais etre joignable par defaut.
 */

/**
 * Delai de grace avant le rappel.
 *
 * Un message lu dans la minute n'a pas a declencher un e-mail. Ce delai laisse le temps a
 * une conversation en cours de se derouler sans remplir les boites aux lettres.
 */
const GRACE_MINUTES = 15;

/** Plafond par passage. Borne le travail d'une execution, et donc sa duree. */
const BATCH_SIZE = 500;

/*
  Identifiants par requete. Un filtre `in` voyage dans l'URL : 500 uuid font ~19 Ko,
  au-dela de ce qu'accepte la passerelle de l'API. Par paquets de 100, moins de 4 Ko.
*/
const IN_CHUNK_SIZE = 100;

/*
  Conversations par requete de participants : une reponse PostgREST est plafonnee a
  1000 lignes, et un groupe compte jusqu'a GROUP_MAX_MEMBERS membres. A 20 conversations
  de 50 membres, le plafond n'est jamais depasse — au-dela, des destinataires
  disparaitraient sans bruit, et leurs messages passeraient pour lus.
*/
const PARTICIPANT_CHUNK_SIZE = Math.max(1, Math.floor(1000 / GROUP_MAX_MEMBERS));

/*
  Temps alloue aux envois, sous `maxDuration`. Une fonction coupee en plein envoi peut
  avoir expedie un e-mail sans l'avoir marque ; s'arreter avant laisse les destinataires
  restants au passage suivant, intacts.
*/
const SEND_BUDGET_MS = 45_000;

function chunk<T>(values: T[], size = IN_CHUNK_SIZE): T[][] {
  const parts: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    parts.push(values.slice(index, index + size));
  }
  return parts;
}

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  created_at: string;
};

type ParticipantRow = {
  conversation_id: string;
  profile_id: string;
  last_read_at: string;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
  email: string;
  role: string | null;
  professional_status: string | null;
};

export async function POST(request: Request) {
  // Secret partage des taches planifiees (voir lib/cron-auth).
  const denied = cronAuthorizationError(request);
  if (denied) return denied;

  const startedAt = Date.now();
  const { adminClient } = getServerSupabaseClients();
  const cutoff = new Date(Date.now() - GRACE_MINUTES * 60_000).toISOString();

  /** Marque ces messages comme traites, par paquets. Rend le message d'erreur, ou null. */
  const markNotified = async (ids: string[]) => {
    const notifiedAt = new Date().toISOString();
    for (const part of chunk(ids)) {
      const { error } = await adminClient
        .from("messages")
        .update({ email_notified_at: notifiedAt })
        .in("id", part);
      if (error) return error.message;
    }
    return null;
  };

  const { data: messageRows, error: messagesError } = await adminClient
    .from("messages")
    .select("id,conversation_id,sender_id,created_at")
    .is("email_notified_at", null)
    // Les resultats de partie ne sont pas des messages a lire : pas de rappel.
    .eq("kind", "message")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(BATCH_SIZE);

  if (messagesError) {
    return NextResponse.json({ error: messagesError.message }, { status: 400 });
  }

  const messages = (messageRows ?? []) as MessageRow[];
  if (!messages.length) {
    return NextResponse.json({ scanned: 0, notified: 0, recipients: 0 });
  }

  const conversationIds = Array.from(new Set(messages.map((row) => row.conversation_id)));
  const participantRows: ParticipantRow[] = [];
  for (const part of chunk(conversationIds, PARTICIPANT_CHUNK_SIZE)) {
    const { data, error: participantsError } = await adminClient
      .from("conversation_participants")
      .select("conversation_id,profile_id,last_read_at")
      .in("conversation_id", part);
    if (participantsError) {
      return NextResponse.json({ error: participantsError.message }, { status: 400 });
    }
    participantRows.push(...((data ?? []) as ParticipantRow[]));
  }

  const participantsByConversation = new Map<string, ParticipantRow[]>();
  for (const row of participantRows) {
    participantsByConversation.set(row.conversation_id, [
      ...(participantsByConversation.get(row.conversation_id) ?? []),
      row,
    ]);
  }

  /*
    Un message ne donne lieu a un rappel que s'il est ENCORE non lu au moment du passage.
    Les autres sont simplement marques comme traites : sans cela, chaque execution les
    reexaminerait indefiniment.
  */
  type Pending = { senderId: string | null; messageIds: string[] };
  const pendingByRecipient = new Map<string, Pending[]>();
  const alreadyReadIds: string[] = [];

  for (const message of messages) {
    const participants = participantsByConversation.get(message.conversation_id) ?? [];
    let stillUnreadForSomeone = false;

    for (const participant of participants) {
      if (participant.profile_id === message.sender_id) continue;
      if (new Date(participant.last_read_at) >= new Date(message.created_at)) continue;

      stillUnreadForSomeone = true;
      const entries = pendingByRecipient.get(participant.profile_id) ?? [];
      const existing = entries.find((entry) => entry.senderId === message.sender_id);
      if (existing) {
        existing.messageIds.push(message.id);
      } else {
        entries.push({ senderId: message.sender_id, messageIds: [message.id] });
      }
      pendingByRecipient.set(participant.profile_id, entries);
    }

    if (!stillUnreadForSomeone) {
      alreadyReadIds.push(message.id);
    }
  }

  const profileIds = Array.from(
    new Set([
      ...pendingByRecipient.keys(),
      ...messages
        .map((row) => row.sender_id)
        .filter((value): value is string => Boolean(value)),
    ]),
  );

  const profilesById = new Map<string, ProfileRow>();
  for (const part of chunk(profileIds)) {
    const { data: profileRows, error: profilesError } = await adminClient
      .from("profiles")
      .select("id,full_name,email,role,professional_status")
      .in("id", part);
    if (profilesError) {
      return NextResponse.json({ error: profilesError.message }, { status: 400 });
    }
    for (const row of (profileRows ?? []) as ProfileRow[]) {
      profilesById.set(row.id, row);
    }
  }

  /*
    MARQUAGE PROGRESSIF. Ce qu'un e-mail couvre est marque JUSTE APRES son envoi, et non
    plus en une fois a la fin : si la fonction meurt en route (delai, plantage) ou si
    l'ecriture finale echoue, les rappels deja partis ne repartent pas un quart d'heure
    plus tard.

    Compromis, faute de colonne par destinataire (le schema ne peut pas changer ici) : la
    marque est PAR MESSAGE. Un message de groupe marque apres l'envoi au premier membre
    n'est plus propose aux suivants si le passage s'interrompt avant eux — un rappel
    perdu plutot qu'un rappel en double. Au sein d'un meme passage, rien ne change :
    chacun recoit le rappel de tout ce qui lui etait destine, calcule avant les envois.

    Ce qui ne donne lieu a aucun envoi (deja lu, pas d'e-mail, rappels coupes, compte sans
    messagerie) est marque a la fin seulement : interrompu, il sera simplement reexamine.
  */
  const settledIds: string[] = [...alreadyReadIds];
  const markedIds = new Set<string>();
  const unprocessedIds = new Set<string>();
  let skipped = 0;
  let recipients = 0;
  let declined = 0;
  let deferred = 0;

  // Par paquets aussi : la fonction de lecture des preferences filtre par `in`.
  const preferences = new Map<string, NotificationSettings>();
  for (const part of chunk(Array.from(pendingByRecipient.keys()))) {
    for (const [userId, settings] of await notificationSettingsByUser(adminClient, part)) {
      preferences.set(userId, settings);
    }
  }

  for (const [recipientId, entries] of pendingByRecipient) {
    const recipient = profilesById.get(recipientId);
    const messageIds = entries.flatMap((entry) => entry.messageIds);

    // Budget epuise : ce destinataire attend le passage suivant, ses messages restent en l'etat.
    if (Date.now() - startedAt > SEND_BUDGET_MS) {
      for (const id of messageIds) unprocessedIds.add(id);
      deferred += 1;
      continue;
    }

    // Destinataire sans e-mail exploitable : rien a envoyer, et rien a reessayer non plus.
    if (!recipient?.email) {
      settledIds.push(...messageIds);
      continue;
    }

    /*
      Compte qui n'a plus acces a la messagerie (role retire, compte non verifie) : meme
      regle que `withActor` pour les routes. Un rappel l'inviterait a lire des messages
      qu'il ne peut pas ouvrir.
    */
    if (!canUseMessaging(recipient)) {
      settledIds.push(...messageIds);
      continue;
    }

    /*
      Rappels coupes dans les parametres du compte. Les messages sont marques comme
      traites : les garder en attente les ferait ressortir si la preference etait
      reactivee, avec un rappel portant sur des echanges vieux de plusieurs jours.
    */
    if (!(preferences.get(recipientId)?.messageReminders ?? true)) {
      settledIds.push(...messageIds);
      declined += 1;
      continue;
    }

    const senders = entries
      .map((entry) => ({
        name: entry.senderId
          ? displayContactName(profilesById.get(entry.senderId))
          : "Utilisateur",
        count: entry.messageIds.length,
      }))
      .sort((left, right) => right.count - left.count);

    const result = await notifyUnreadMessages({
      recipientEmail: recipient.email,
      recipientName: recipient.full_name,
      recipientRole: recipient.role,
      senders,
      totalCount: messageIds.length,
    });

    /*
      Marque SEULEMENT ce qui est parti. Un envoi en echec — ou ignore faute de
      configuration SMTP — laisse les messages non marques : ils repasseront au prochain
      cycle. Les marquer quand meme reviendrait a perdre le rappel sans trace.
    */
    if (!result.ok) {
      skipped += 1;
      continue;
    }
    recipients += 1;
    const toMark = messageIds.filter((id) => !markedIds.has(id));
    const markError = await markNotified(toMark);
    if (markError) {
      /*
        L'e-mail est parti mais sa marque n'a pas pu etre ecrite : il repartira au passage
        suivant. On s'arrete la plutot que d'envoyer d'autres rappels dont la marque
        echouerait de la meme facon.
      */
      return NextResponse.json({ error: markError, recipients, skipped, declined }, { status: 400 });
    }
    for (const id of toMark) markedIds.add(id);
  }

  // Un message encore destine a un destinataire reporte n'est pas marque : il le recevra.
  const remaining = Array.from(new Set(settledIds)).filter(
    (id) => !markedIds.has(id) && !unprocessedIds.has(id),
  );
  const updateError = await markNotified(remaining);
  if (updateError) {
    return NextResponse.json({ error: updateError }, { status: 400 });
  }

  return NextResponse.json({
    scanned: messages.length,
    notified: markedIds.size + remaining.length,
    recipients,
    skipped,
    declined,
    deferred,
  });
}
