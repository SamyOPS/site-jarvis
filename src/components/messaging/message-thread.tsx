"use client";

import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Play, SendHorizonal } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { MESSAGE_MAX_LENGTH, type MessageItem } from "@/domain/messaging";
import { dayKey, formatDaySeparator, formatMessageTime } from "@/features/messaging/format";
import { EmojiPicker } from "@/components/messaging/emoji-picker";
import { GamePicker } from "@/components/messaging/game-picker";
import {
  GAME_RESULT_REASONS,
  gameCatalogEntry,
  gameResultHeadline,
  gameScoreLine,
  type GameType,
} from "@/domain/games";

type MessageThreadProps = {
  messages: MessageItem[];
  currentUserId: string;
  loading: boolean;
  sending: boolean;
  onSend: (body: string) => void | Promise<unknown>;
  /** Propose une partie dans le fil. Sans lui, le menu « Jeux » n'est pas affiche. */
  onStartGame?: (gameType: GameType) => void;
  /** Membres de la conversation, pour griser les jeux qui en demandent plus. */
  memberCount?: number;
  /** Ouvre la partie d'une invitation. */
  onOpenGame?: (gameId: string) => void;
  /** Desactive la saisie : aucune conversation ouverte. */
  disabled?: boolean;
  /** Fil d'un groupe : le nom de l'auteur s'affiche au-dessus des messages des autres. */
  isGroup?: boolean;
  /** Nom d'un participant, pour les auteurs de groupe et les resultats de partie. */
  nameOf?: (profileId: string) => string;
  /** Il reste des messages plus anciens : un bouton en haut du fil les charge. */
  hasMore?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  className?: string;
};

/**
 * Fil d'une conversation et sa zone de saisie.
 *
 * Le defilement est ramene en bas a chaque nouveau message : un fil qui reste en haut
 * apres l'arrivee d'une reponse donne l'impression que rien ne s'est passe.
 */
export function MessageThread({
  messages,
  currentUserId,
  loading,
  sending,
  onSend,
  onStartGame,
  memberCount = 2,
  onOpenGame,
  disabled = false,
  isGroup = false,
  nameOf = () => "Utilisateur",
  hasMore = false,
  loadingOlder = false,
  onLoadOlder,
  className,
}: MessageThreadProps) {
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  /*
    Defilement de la SEULE zone du fil. `scrollIntoView` ferait aussi defiler tous les
    ancetres : dans la fenetre de partie, chaque message ramenerait la fenetre entiere sur
    le chat, loin du plateau.

    Seulement quand le DERNIER message change (nouveau message, autre fil). Des messages
    plus anciens ajoutes en tete laissent sous les yeux ce que l'on lisait, et un
    rafraichissement qui ne change rien ne ramene pas en bas celui qui remonte le fil.
    Avant le rendu a l'ecran (layout effect) : sinon le saut se verrait.
  */
  const edgesRef = useRef<{ first?: string; last?: string; height: number }>({ height: 0 });
  useLayoutEffect(() => {
    const zone = scrollRef.current;
    if (!zone) return;
    const first = messages[0]?.id;
    const last = messages[messages.length - 1]?.id;
    const previous = edgesRef.current;
    if (last !== previous.last) {
      zone.scrollTop = zone.scrollHeight;
    } else if (first !== previous.first) {
      zone.scrollTop += zone.scrollHeight - previous.height;
    }
    edgesRef.current = { first, last, height: zone.scrollHeight };
  }, [messages]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || sending || disabled) return;
    // Le champ se vide TOUT DE SUITE : attendre la reponse du serveur laisse le temps de
    // renvoyer deux fois le meme message avec la touche Entree.
    setDraft("");
    const ok = await onSend(text);
    // L'envoi a echoue : on rend sa saisie a l'utilisateur plutot que de la perdre.
    if (ok === false) setDraft(text);
  };

  /*
    Separateurs de journee calcules AVANT le rendu, et non au fil de la boucle : muter une
    variable pendant le rendu rend le resultat dependant de l'ordre d'evaluation, ce que
    React ne garantit pas.
  */
  const rows = useMemo(
    () =>
      messages.map((message, index) => ({
        message,
        // Comparaison avec le message precedent, sans accumulateur : le premier message
        // porte toujours son separateur, les suivants seulement au changement de jour.
        showDay:
          index === 0 ||
          dayKey(message.createdAt) !== dayKey(messages[index - 1].createdAt),
        // Nom de l'auteur seulement en tete d'une serie : repete a chaque bulle, il
        // noierait le fil.
        showSender:
          index === 0 ||
          messages[index - 1].senderId !== message.senderId ||
          messages[index - 1].kind !== "message" ||
          dayKey(message.createdAt) !== dayKey(messages[index - 1].createdAt),
      })),
    [messages],
  );

  /*
    Parties terminees, reperees par leur message de resultat : leur invitation perd son
    bouton. Le resultat est toujours posterieur a l'invitation, donc present dans le fil
    des que l'invitation l'est.
  */
  const finishedGameIds = useMemo(
    () =>
      new Set(
        messages
          .filter((message) => message.kind === "game_result" && message.gameId)
          .map((message) => message.gameId as string),
      ),
    [messages],
  );

  /** Insere l'emoji a la position du curseur (ou remplace la selection), pas en fin de texte. */
  const insertEmoji = (emoji: string) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    // Pas d'insertion partielle : un emoji tronque a la limite deviendrait un caractere invalide.
    if (next.length > MESSAGE_MAX_LENGTH) return;
    setDraft(next);
    const caret = start + emoji.length;
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(caret, caret);
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Entree envoie, Maj+Entree passe a la ligne. Convention des messageries.
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {/* Le fil ne charge que les derniers messages : l'historique se remonte d'ici. */}
        {hasMore && onLoadOlder && messages.length > 0 && (
          <div className="mb-3 flex justify-center">
            <Button type="button" variant="outline" size="sm" onClick={onLoadOlder} disabled={loadingOlder}>
              {loadingOlder ? "Chargement..." : "Charger les messages précédents"}
            </Button>
          </div>
        )}
        {loading && messages.length === 0 ? (
          <p className="py-8 text-center text-app-sm text-app-text-muted">
            Chargement du fil...
          </p>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-app-sm text-app-text-muted">
            Aucun message. Écrivez le premier.
          </p>
        ) : (
          <ul className="space-y-2">
            {rows.map(({ message, showDay, showSender }) => {
              const mine = message.senderId === currentUserId;
              const daySeparator = showDay && (
                <p className="my-3 text-center text-app-2xs uppercase tracking-wider text-app-text-muted">
                  {formatDaySeparator(message.createdAt)}
                </p>
              );

              // Evenement d'un groupe : une ligne discrete au centre.
              if (message.kind === "system") {
                return (
                  <li key={message.id}>
                    {daySeparator}
                    <p className="py-1 text-center text-app-xs text-app-text-muted">{message.body}</p>
                  </li>
                );
              }

              // Resultat de partie : ni a gauche ni a droite, il n'a pas d'auteur.
              if (message.kind === "game_result" && message.meta) {
                const meta = message.meta;
                const entry = gameCatalogEntry(meta.gameType);
                const headline = gameResultHeadline(meta, currentUserId, nameOf);
                const reason = meta.reason ? GAME_RESULT_REASONS[meta.reason] : null;
                return (
                  <li key={message.id}>
                    {daySeparator}
                    <div className="flex justify-center">
                      <div className="rounded-2xl border border-app-line bg-app-surface-hover px-4 py-2 text-center">
                        <p className="text-app-sm font-medium text-app-text">
                          {entry?.icon} {entry?.name} · {headline}
                          {reason && meta.outcome !== "cancelled" && (
                            <span className="font-normal text-app-text-muted"> ({reason})</span>
                          )}
                        </p>
                        {meta.outcome !== "cancelled" && (
                          <p className="mt-0.5 text-app-xs text-app-text-secondary">
                            {gameScoreLine(meta, currentUserId, nameOf)}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              }

              return (
                <li key={message.id}>
                  {daySeparator}
                  {isGroup && !mine && showSender && message.senderId && (
                    <p className="mb-0.5 ml-1 text-app-2xs font-medium text-app-text-secondary">
                      {nameOf(message.senderId)}
                    </p>
                  )}
                  <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                    <div
                      className={cn(
                        // Bulle arrondie, coin cote expediteur plus serre : repere visuel de qui parle.
                        "max-w-[78%] rounded-2xl px-3.5 py-2",
                        // En vol : affiche d'avance, estompe jusqu'a la confirmation du serveur.
                        message.pending && "opacity-60",
                        mine
                          ? "rounded-br-md bg-app-accent text-app-on-accent"
                          : "rounded-bl-md border border-app-line bg-app-surface text-app-text",
                      )}
                    >
                      <p className="whitespace-pre-wrap break-words text-app-sm">
                        {message.body}
                      </p>
                      {message.gameId && onOpenGame && !finishedGameIds.has(message.gameId) && (
                        <button
                          type="button"
                          onClick={() => onOpenGame(message.gameId!)}
                          className={cn(
                            "mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-1.5 text-app-sm font-medium transition-colors focus-visible:outline-app",
                            mine
                              ? "bg-app-on-accent/15 text-app-on-accent hover:bg-app-on-accent/25"
                              : "bg-app-accent text-app-on-accent hover:opacity-90",
                          )}
                        >
                          <Play className="h-3.5 w-3.5" />
                          {/* Ouvrir n'assoit personne : on rejoint depuis la fenetre de partie. */}
                          Ouvrir la partie
                        </button>
                      )}
                      <p
                        className={cn(
                          "mt-1 text-app-2xs",
                          mine ? "text-app-on-accent/70" : "text-app-text-muted",
                        )}
                      >
                        {formatMessageTime(message.createdAt)}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <form
        onSubmit={submit}
        className="shrink-0 border-t border-app-line bg-app-surface p-3"
      >
        <div className="flex items-end gap-2">
          <EmojiPicker onSelect={insertEmoji} disabled={disabled} />
          {onStartGame && <GamePicker onSelect={onStartGame} disabled={disabled} memberCount={memberCount} />}
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value.slice(0, MESSAGE_MAX_LENGTH))}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            rows={1}
            aria-label="Votre message"
            placeholder={disabled ? "Choisissez une conversation" : "Écrivez votre message..."}
            className="max-h-32 min-h-9 flex-1 resize-y rounded-app-control border border-app-line bg-app-field px-3 py-2 text-app-sm text-app-text placeholder:text-app-text-muted focus-visible:outline-app disabled:opacity-60"
          />
          <Button
            type="submit"
            size="sm"
            disabled={disabled || sending || !draft.trim()}
            aria-label="Envoyer le message"
          >
            <SendHorizonal className="h-4 w-4" />
          </Button>
        </div>
        {!disabled && (
          <p className="mt-1.5 px-1 text-app-2xs text-app-text-muted">
            Entrée pour envoyer, Maj+Entrée pour aller à la ligne.
          </p>
        )}
      </form>
    </div>
  );
}
