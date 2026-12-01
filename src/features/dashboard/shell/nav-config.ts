import {
  BookOpen,
  Briefcase,
  CircleHelp,
  FileText,
  FolderClosed,
  LayoutDashboard,
  MessageSquare,
  Network,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

/**
 * Navigation declarative du shell console.
 *
 * Remplace src/components/dashboard/rh/sidebar-nav.tsx et
 * src/components/dashboard/salarie/sidebar-nav.tsx, qui etaient deux copies
 * du meme JSX ne differant que par les libelles et les hrefs.
 *
 * L'etat actif est derive de usePathname() et non plus des props de route :
 * le shell n'a donc plus besoin de connaitre currentSection/currentSubSection.
 * Ces props restent inchangees cote workspace, elles pilotent le contenu.
 *
 * Toutes les destinations existantes sont preservees, y compris les routes
 * qui n'etaient pas listees dans l'ancienne sidebar (par-type, cra, facture,
 * mes-offres) : elles sont rattachees en alias a l'entree equivalente.
 */

export type ConsoleRole = "rh" | "salarie" | "admin";

export type ConsoleNavChild = {
  label: string;
  href: string;
  /** Chemins supplementaires qui marquent ce sous-lien comme actif. */
  aliases?: string[];
};

export type ConsoleNavEntry = {
  label: string;
  href: string;
  icon: LucideIcon;
  /**
   * Prefixe marquant l'entree comme active (elle et ses descendants).
   * Absent = correspondance exacte uniquement, ce qui evite qu'une entree
   * racine comme /dashboard/rh capture toutes les sous-routes.
   */
  activePrefix?: string;
  aliases?: string[];
  children?: ConsoleNavChild[];
};

export type ConsoleNavGroup = {
  /** null = groupe de tete, affiche sans en-tete. */
  label: string | null;
  items: ConsoleNavEntry[];
};

export type ConsoleNavConfig = {
  role: ConsoleRole;
  roleLabel: string;
  /** Racine de l'espace, utilisee comme premier fil d'Ariane. */
  rootHref: string;
  rootLabel: string;
  settingsHref: string;
  settingsLabel: string;
  groups: ConsoleNavGroup[];
  /**
   * Messagerie de l'espace. Destination du bouton de la barre superieure, et base des
   * liens vers une conversation precise (`?c=<id>`).
   */
  messagesHref: string;
  /**
   * Page CRA & Facture de l'espace. Destination de l'encart « Nouveautés » actuel.
   * Absente (espace administrateur) : l'encart, qui ne concerne que les CRA, n'est pas
   * affiche.
   */
  craHref?: string;
  /**
   * Guide d'utilisation de l'espace, servi comme fichier statique depuis `public/`.
   * Alimente l'entree « Documentation » du pied de la barre laterale.
   *
   * Propre au role : un salarie n'a rien a faire du guide RH, et l'inverse est vrai.
   * Absent = l'entree reste grisee, comme avant qu'un guide existe.
   */
  documentationHref?: string;
  /**
   * Centre d'aide de l'espace : la FAQ de la console. Alimente l'entree « Centre
   * d'aide » du pied de la barre laterale. Propre au role, comme le guide : chaque
   * espace a sa page, dans son propre shell. Absent : l'entree reste grisee.
   */
  helpHref?: string;
  /**
   * Libelle du dernier fil d'Ariane pour les routes qui n'ont pas d'entree
   * de navigation dediee (fiche collaborateur, parametres...).
   */
  resolveLeafLabel?: (pathname: string) => string | null;
};

/**
 * Lien du pied de la barre laterale.
 *
 * `href` est OPTIONNEL a dessein : toutes ces entrees n'ont pas de destination dans
 * l'application. Plutot que d'inventer une adresse ou de pointer vers une page sans
 * rapport, une entree sans `href` s'affiche en grise et ne navigue pas. Renseigner
 * l'adresse suffit a l'activer.
 */
export type ConsoleFooterLink = {
  label: string;
  href?: string;
  icon: LucideIcon;
  /**
   * Destination hors routage : fichier statique de `public/`, ou site tiers. Rendue par
   * un `<a>` ouvrant un nouvel onglet, et non par `<Link>` — le routeur ne sait pas
   * naviguer vers un PDF, et l'utilisateur ne doit pas perdre l'ecran sur lequel il
   * travaille pour consulter un guide.
   */
  external?: boolean;
};

/** Encart d'annonce en pied de barre laterale. Masque tant que `title` est absent. */
export type ConsoleFooterNote = {
  /** Surtitre en petites capitales. */
  eyebrow: string;
  title: string;
  description: string;
  linkLabel: string;
  href?: string;
};

export type ConsoleFooter = {
  note?: ConsoleFooterNote;
  links: ConsoleFooterLink[];
  /** Mention legale, en tout bas. */
  legal: string;
};

/**
 * Part commune du pied de barre laterale : elle ne depend pas du role.
 *
 * L'encart reprend la forme de la maquette (surtitre, titre, une phrase, un lien). Son
 * texte annonce une fonctionnalite REELLE de la console — annoncer une release qui
 * n'existe pas serait une fausse communication produit. A mettre a jour quand la
 * nouveaute suivante arrive.
 *
 * Sa destination n'est pas fixee ici : elle depend du role, et c'est `getConsoleFooter`
 * qui la resout. L'entree « Documentation » suit la meme logique.
 */
export const CONSOLE_FOOTER: ConsoleFooter = {
  note: {
    eyebrow: "Nouveautés",
    title: "CRA heure par heure",
    description: "Détaillez vos journées en créneaux commentés : le PDF les reprend jour par jour.",
    linkLabel: "Ouvrir CRA & Facture",
  },
  // Les deux entrees du pied (« Centre d'aide », « Documentation ») dependent du role :
  // `getConsoleFooter` les ajoute.
  links: [],
  // Sans annee calculee : `new Date()` au chargement du module ferait diverger le rendu
  // serveur et le rendu client.
  legal: "Jarvis Connect - Tous droits réservés",
};

/**
 * Pied de barre laterale pour un espace donne.
 *
 * Trois elements dependent du role, et c'est tout : l'encart d'annonce, qui mene a la
 * page CRA & Facture de l'espace courant, l'entree « Centre d'aide », qui ouvre la FAQ de
 * l'espace, et l'entree « Documentation », qui ouvre le guide du role. Sans
 * `documentationHref`, cette derniere reste affichee mais grisee —
 * l'emplacement ne disparait pas de l'interface parce qu'un guide manque.
 */
export function getConsoleFooter(config: ConsoleNavConfig): ConsoleFooter {
  return {
    ...CONSOLE_FOOTER,
    note:
      CONSOLE_FOOTER.note && config.craHref
        ? { ...CONSOLE_FOOTER.note, href: config.craHref }
        : undefined,
    links: [
      ...CONSOLE_FOOTER.links,
      { label: "Centre d'aide", href: config.helpHref, icon: CircleHelp },
      {
        label: "Documentation",
        href: config.documentationHref,
        icon: BookOpen,
        external: true,
      },
    ],
  };
}

/* ---------------------------------------------------------------------------
 * Espace RH
 * ------------------------------------------------------------------------ */

export const RH_NAV_CONFIG: ConsoleNavConfig = {
  role: "rh",
  roleLabel: "Espace RH",
  rootHref: "/dashboard/rh",
  rootLabel: "Espace RH",
  settingsHref: "/dashboard/rh/parametres",
  settingsLabel: "Paramètres",
  messagesHref: "/dashboard/rh/messages",
  craHref: "/dashboard/rh/documents/cra-facture",
  documentationHref: "/docs/guide-espace-rh.pdf",
  helpHref: "/dashboard/rh/aide",
  groups: [
    {
      label: "Vue d'ensemble",
      items: [
        {
          label: "Tableau de bord",
          href: "/dashboard/rh",
          icon: LayoutDashboard,
        },
        {
          label: "Messages",
          href: "/dashboard/rh/messages",
          icon: MessageSquare,
        },
      ],
    },
    {
      label: "Gestion",
      items: [
        {
          /*
           * Pas de sous-menu : une seule page, avec un filtre de statut a l'interieur.
           *
           * Les URL /actifs et /inactifs restent VALIDES — elles pre-selectionnent le
           * filtre correspondant. Un signet existant continue donc de fonctionner, et
           * `activePrefix` marque cette entree active sur toutes ces routes, fiche
           * collaborateur comprise.
           */
          label: "Collaborateurs",
          href: "/dashboard/rh/collaborateurs",
          icon: Users,
          activePrefix: "/dashboard/rh/collaborateurs",
        },
        {
          label: "Documents",
          href: "/dashboard/rh/documents/tous",
          icon: FileText,
          activePrefix: "/dashboard/rh/documents",
          children: [
            {
              label: "Tous les documents",
              href: "/dashboard/rh/documents/tous",
              aliases: [
                "/dashboard/rh/documents",
                "/dashboard/rh/documents/par-type",
              ],
            },
            {
              label: "CRA & Facture",
              href: "/dashboard/rh/documents/cra-facture",
            },
            { label: "Congés", href: "/dashboard/rh/documents/conge" },
            { label: "À valider", href: "/dashboard/rh/documents/a-valider" },
            {
              label: "Mes demandes",
              href: "/dashboard/rh/documents/mes-demandes",
            },
            { label: "Corbeille", href: "/dashboard/rh/documents/corbeille" },
          ],
        },
      ],
    },
    /*
     * Groupe « Recrutement » RETIRE DE LA NAVIGATION le 18/08/2026 : fonctionnalite non
     * utilisee pour l'instant.
     *
     * Les pages ne sont PAS supprimees — /dashboard/rh/offres, ses archives, ses
     * candidatures et son formulaire de creation repondent toujours, ainsi que les routes
     * d'API correspondantes. Seul le point d'entree disparait. Pour retablir la section,
     * remettre ce bloc :
     *
     *   {
     *     label: "Recrutement",
     *     items: [
     *       {
     *         label: "Offres",
     *         href: "/dashboard/rh/offres",
     *         icon: Briefcase,
     *         activePrefix: "/dashboard/rh/offres",
     *         children: [
     *           { label: "Offres actives", href: "/dashboard/rh/offres" },
     *           { label: "Candidatures", href: "/dashboard/rh/offres/candidatures" },
     *           { label: "Archives", href: "/dashboard/rh/offres/archives" },
     *           { label: "Creer une offre", href: "/dashboard/rh/offres/creer" },
     *         ],
     *       },
     *     ],
     *   },
     *
     * NB : `Briefcase` n'est plus importe de lucide-react — le reajouter aussi.
     */
    {
      label: "Administration",
      items: [
        {
          label: "Paramètres",
          href: "/dashboard/rh/parametres",
          icon: Settings,
        },
      ],
    },
  ],
  resolveLeafLabel(pathname) {
    if (pathname === "/dashboard/rh/parametres") return "Paramètres";
    if (pathname === "/dashboard/rh/aide") return "Centre d'aide";
    if (
      pathname.startsWith("/dashboard/rh/collaborateurs/") &&
      !pathname.endsWith("/actifs") &&
      !pathname.endsWith("/inactifs")
    ) {
      return "Fiche collaborateur";
    }
    return null;
  },
};

/* ---------------------------------------------------------------------------
 * Espace salarie
 * ------------------------------------------------------------------------ */

export const SALARIE_NAV_CONFIG: ConsoleNavConfig = {
  role: "salarie",
  roleLabel: "Espace salarié",
  rootHref: "/dashboard/salarie",
  rootLabel: "Espace salarié",
  settingsHref: "/dashboard/salarie/parametres",
  settingsLabel: "Paramètres",
  messagesHref: "/dashboard/salarie/messages",
  craHref: "/dashboard/salarie/documents/cra-facture",
  documentationHref: "/docs/guide-espace-salarie.pdf",
  helpHref: "/dashboard/salarie/aide",
  groups: [
    {
      label: "Vue d'ensemble",
      items: [
        {
          label: "Tableau de bord",
          href: "/dashboard/salarie",
          icon: LayoutDashboard,
        },
        {
          label: "Messages",
          href: "/dashboard/salarie/messages",
          icon: MessageSquare,
        },
      ],
    },
    {
      label: "Documents",
      items: [
        {
          label: "Mes documents",
          href: "/dashboard/salarie/documents",
          icon: FolderClosed,
          activePrefix: "/dashboard/salarie/documents",
          children: [
            {
              label: "A deposer",
              href: "/dashboard/salarie/documents/a-deposer",
            },
            { label: "Tous mes documents", href: "/dashboard/salarie/documents" },
            {
              label: "Fiches de paie",
              href: "/dashboard/salarie/documents/fiches-de-paie",
            },
            {
              label: "CRA & Facture",
              href: "/dashboard/salarie/documents/cra-facture",
              aliases: [
                "/dashboard/salarie/documents/cra",
                "/dashboard/salarie/documents/facture",
              ],
            },
            { label: "Conges", href: "/dashboard/salarie/documents/conge" },
            {
              label: "Corbeille",
              href: "/dashboard/salarie/documents/corbeille",
            },
          ],
        },
      ],
    },
    /*
     * Groupe « Carriere » RETIRE DE LA NAVIGATION le 18/08/2026, en pendant du groupe
     * « Recrutement » cote RH : sans personne pour publier d'offres, il n'y avait plus de
     * raison d'en proposer la consultation aux salaries.
     *
     * Les pages ne sont PAS supprimees — /dashboard/salarie/offres, /mes-offres,
     * /candidatures et /cv repondent toujours. Seul le point d'entree disparait. Pour
     * retablir la section, remettre ce bloc :
     *
     *   {
     *     label: "Carriere",
     *     items: [
     *       {
     *         label: "Offres d'emploi",
     *         href: "/dashboard/salarie/offres",
     *         icon: Briefcase,
     *         aliases: ["/dashboard/salarie/mes-offres"],
     *       },
     *       { label: "Mes candidatures", href: "/dashboard/salarie/candidatures", icon: Send },
     *       { label: "Mes CVs", href: "/dashboard/salarie/cv", icon: IdCard },
     *     ],
     *   },
     *
     * NB : `Briefcase`, `Send` et `IdCard` ne sont plus importes — les reajouter aussi.
     */
    {
      label: "Administration",
      items: [
        {
          label: "Paramètres",
          href: "/dashboard/salarie/parametres",
          icon: Settings,
        },
      ],
    },
  ],
  resolveLeafLabel(pathname) {
    if (pathname === "/dashboard/salarie/parametres") return "Paramètres";
    if (pathname === "/dashboard/salarie/aide") return "Centre d'aide";
    return null;
  },
};

/* ---------------------------------------------------------------------------
 * Espace administrateur
 *
 * Remplace, le 01/12/2026, la page unique /dashboard : une longue colonne de cartes
 * (profil, comptes, affectations, offres, notes techniques) aux couleurs d'avant la
 * console. Une page par sujet, dans le meme shell que les espaces RH et salarie.
 *
 * Ni centre d'aide ni guide : l'entree reste grisee, faute de contenu propre a l'admin.
 * Pas d'encart « Nouveautés » non plus : il annonce une fonction du CRA, sans objet ici.
 * ------------------------------------------------------------------------ */

export const ADMIN_NAV_CONFIG: ConsoleNavConfig = {
  role: "admin",
  roleLabel: "Espace administrateur",
  rootHref: "/dashboard/admin",
  rootLabel: "Administration",
  settingsHref: "/dashboard/admin/parametres",
  settingsLabel: "Paramètres",
  messagesHref: "/dashboard/admin/messages",
  groups: [
    {
      label: "Vue d'ensemble",
      items: [
        { label: "Tableau de bord", href: "/dashboard/admin", icon: LayoutDashboard },
        { label: "Messages", href: "/dashboard/admin/messages", icon: MessageSquare },
      ],
    },
    {
      label: "Gestion",
      items: [
        { label: "Utilisateurs", href: "/dashboard/admin/utilisateurs", icon: Users },
        { label: "Affectations RH", href: "/dashboard/admin/affectations", icon: Network },
        { label: "Offres d'emploi", href: "/dashboard/admin/offres", icon: Briefcase },
      ],
    },
    {
      label: "Compte",
      items: [{ label: "Paramètres", href: "/dashboard/admin/parametres", icon: Settings }],
    },
  ],
  resolveLeafLabel(pathname) {
    if (pathname === "/dashboard/admin/parametres") return "Paramètres";
    return null;
  },
};

export const CONSOLE_NAV_CONFIGS: Record<ConsoleRole, ConsoleNavConfig> = {
  rh: RH_NAV_CONFIG,
  salarie: SALARIE_NAV_CONFIG,
  admin: ADMIN_NAV_CONFIG,
};

/* ---------------------------------------------------------------------------
 * Derivation de l'etat actif
 * ------------------------------------------------------------------------ */

function matchesHref(pathname: string, href: string, aliases?: string[]) {
  if (pathname === href) return true;
  return Boolean(aliases?.includes(pathname));
}

export function isChildActive(child: ConsoleNavChild, pathname: string) {
  return matchesHref(pathname, child.href, child.aliases);
}

export function isEntryActive(entry: ConsoleNavEntry, pathname: string) {
  if (matchesHref(pathname, entry.href, entry.aliases)) return true;
  if (entry.activePrefix) {
    if (pathname === entry.activePrefix) return true;
    if (pathname.startsWith(`${entry.activePrefix}/`)) return true;
  }
  return entry.children?.some((child) => isChildActive(child, pathname)) ?? false;
}

/**
 * Sous-lien actif de l'entree. Utile quand plusieurs sous-liens partagent un
 * prefixe : on retient la correspondance exacte, jamais un prefixe.
 */
export function getActiveChild(entry: ConsoleNavEntry, pathname: string) {
  return entry.children?.find((child) => isChildActive(child, pathname)) ?? null;
}

export function getActiveEntry(config: ConsoleNavConfig, pathname: string) {
  for (const group of config.groups) {
    for (const entry of group.items) {
      if (isEntryActive(entry, pathname)) return entry;
    }
  }
  return null;
}

/* ---------------------------------------------------------------------------
 * Fil d'Ariane et titre de page
 * ------------------------------------------------------------------------ */

export type ConsoleCrumb = {
  label: string;
  /** Absent sur le dernier element : il n'est pas cliquable. */
  href?: string;
};

export function getConsoleBreadcrumb(
  config: ConsoleNavConfig,
  pathname: string,
): ConsoleCrumb[] {
  const crumbs: ConsoleCrumb[] = [
    { label: config.rootLabel, href: config.rootHref },
  ];

  const entry = getActiveEntry(config, pathname);

  if (entry) {
    // L'entree racine est deja representee par le premier fil d'Ariane.
    if (entry.href !== config.rootHref) {
      crumbs.push({ label: entry.label, href: entry.href });
    }

    const child = getActiveChild(entry, pathname);
    if (child) {
      crumbs.push({ label: child.label, href: child.href });
    }
  }

  const leafLabel = config.resolveLeafLabel?.(pathname);
  if (leafLabel) {
    crumbs.push({ label: leafLabel });
  }

  // Le dernier element represente la page courante : il perd son lien.
  const last = crumbs[crumbs.length - 1];
  if (last) delete last.href;

  return crumbs;
}

export function getConsolePageTitle(
  config: ConsoleNavConfig,
  pathname: string,
): string {
  const leafLabel = config.resolveLeafLabel?.(pathname);
  if (leafLabel) return leafLabel;

  const entry = getActiveEntry(config, pathname);
  if (!entry) return config.rootLabel;

  const child = getActiveChild(entry, pathname);
  return child?.label ?? entry.label;
}

/** Aplatit la navigation pour alimenter la palette de commandes. */
export function flattenNavDestinations(config: ConsoleNavConfig) {
  const destinations: { label: string; href: string; section: string }[] = [];

  for (const group of config.groups) {
    for (const entry of group.items) {
      destinations.push({
        label: entry.label,
        href: entry.href,
        section: group.label ?? config.rootLabel,
      });
      for (const child of entry.children ?? []) {
        if (child.href === entry.href) continue;
        destinations.push({
          label: child.label,
          href: child.href,
          section: entry.label,
        });
      }
    }
  }

  // Les parametres figurent desormais dans le groupe « Administration » et sont donc deja
  // collectes par la boucle. On ne les ajoute que s'ils manquent — la garde couvre les deux
  // sens : pas de doublon dans la palette aujourd'hui, et pas de disparition silencieuse si
  // ce groupe venait a etre retire.
  if (!destinations.some((destination) => destination.href === config.settingsHref)) {
    destinations.push({
      label: config.settingsLabel,
      href: config.settingsHref,
      section: config.rootLabel,
    });
  }

  return destinations;
}
