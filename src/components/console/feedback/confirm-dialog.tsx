"use client";

import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type ConsoleConfirmRequest = {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** `danger` : action irreversible ou qui ouvre des droits — bouton rouge. */
  tone?: "default" | "danger";
  onConfirm: () => void | Promise<void>;
};

/**
 * Demande de confirmation dans la console, a la place de `window.confirm` : la boite du
 * navigateur ne dit ni ce qui va se passer ni si c'est reversible, et son bouton « OK »
 * ne nomme pas l'action.
 */
export function ConsoleConfirmDialog({
  request,
  onClose,
}: {
  request: ConsoleConfirmRequest | null;
  onClose: () => void;
}) {
  const danger = request?.tone === "danger";

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="border-app-line bg-app-surface text-app-text sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            {danger ? (
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rejected-soft text-rejected"
              >
                <TriangleAlert className="h-5 w-5" />
              </span>
            ) : null}
            <DialogTitle className="text-app-md">{request?.title}</DialogTitle>
          </div>
          <DialogDescription className="mt-3 text-app-sm text-app-text-secondary">
            {request?.description}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button
            type="button"
            autoFocus
            /*
              Danger : fond rouge pale, texte et filet rouges — lisible dans les deux themes.
              Un fond rouge plein avec un texte blanc perdait tout contraste en theme sombre,
              ou le rouge de la palette s'eclaircit.
            */
            variant={danger ? "outline" : "default"}
            className={
              danger ? "border-rejected-line bg-rejected-soft text-rejected hover:bg-rejected-soft hover:text-rejected" : undefined
            }
            onClick={() => {
              const action = request?.onConfirm;
              onClose();
              void action?.();
            }}
          >
            {request?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
