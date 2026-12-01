import type { ReactNode } from "react";

import { ConsoleScope } from "@/components/console/console-scope";

/**
 * `ConsoleScope` pose les jetons de la console sur <body> lors d'une navigation cote client
 * (le script du layout racine ne les pose qu'au premier chargement) : sans eux, les panneaux
 * lateraux et les dialogues, montes hors du shell, perdraient leurs couleurs.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ConsoleScope />
      {children}
    </>
  );
}
