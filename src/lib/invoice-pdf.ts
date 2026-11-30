import {
  computeInvoiceTotals,
  INVOICE_DISCOUNT_RATE,
  INVOICE_VAT_RATE,
  type InvoiceLineInput,
} from "@/features/dashboard/salarie/invoice-totals";
import { binaryStringToBytes, createPdfString, normalizePdfText } from "@/lib/pdf-primitives";

/**
 * Facture d'un collaborateur auto-entrepreneur, adressee a Jarvis Connect.
 *
 * Mise en page (refaite le 30/11/2026) : sobre et neutre, sans les bandeaux bleus ni le
 * « Jarvis Connect » en pied de page — c'est le COLLABORATEUR qui emet la facture, la
 * marque du client n'a pas a la signer. De haut en bas :
 *  - emetteur a gauche, « FACTURE », numero et dates a droite ;
 *  - destinataire et nature de l'operation ;
 *  - tableau des prestations, montants alignes a droite ;
 *  - reglement a gauche, totaux a droite, « Net a payer » en bandeau ;
 *  - mentions legales, puis pied de page (emetteur, SIRET, numero).
 *
 * Le texte est en WinAnsi avec ses accents (`winAnsiText`) : la facture etait imprimee
 * sans accents, « Penalites de retard », « Operation ». Les autres PDF du site n'utilisent
 * pas cette option et restent inchanges.
 *
 * Une seule page : la mise en page tient jusqu'a sept lignes de tableau environ (quatre
 * entreprises et les trois natures de frais).
 */

export type InvoicePdfInput = {
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  firstName: string;
  lastName: string;
  addressLine1: string;
  addressLine2: string | null;
  postalCode: string;
  city: string;
  country: string;
  siret: string | null;
  iban: string;
  bic: string;
  periodMonth: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  /**
   * Une ligne de prestation par entreprise cliente. L'entreprise n'est plus un champ
   * unique de la facture : une meme facture peut en detailler plusieurs, chacune avec sa
   * quantite, son unite et son tarif.
   */
  lines: InvoiceLineInput[];
  discountGranted?: boolean;
  vatEnabled?: boolean;
  amountAlreadyPaid?: number;
  fraisKm?: number;
  fraisRepas?: number;
  fraisNuitee?: number;
};

/**
 * Le destinataire de toutes les factures : Jarvis Connect. Le SIREN du client est l'une
 * des quatre mentions ajoutees par la reforme de la facturation electronique. Memes
 * valeurs que les mentions legales du site (app/(vitrine)/mentions-legales).
 */
const RECIPIENT = {
  name: "Jarvis Connect",
  addressLines: ["4 Avenue de la Libération", "60160 Montataire", "France"],
  siren: "921 375 317",
  vatNumber: "FR92 921 375 317",
};

/**
 * Designation d'une ligne de prestation. Precise, plutot que l'ancien « Service IT chez X » :
 * c'est l'une des mentions qu'un controle regarde.
 */
const SERVICE_DESIGNATION = "Prestation d'assistance informatique";

// --- Page et couleurs -----------------------------------------------------------------

const LEFT = 48;
const RIGHT = 547;
const CONTENT_WIDTH = RIGHT - LEFT;

type Rgb = readonly [number, number, number];
const INK: Rgb = [0.094, 0.094, 0.106]; // #18181b
const MUTED: Rgb = [0.443, 0.443, 0.478]; // #71717a
const RULE: Rgb = [0.894, 0.894, 0.906]; // #e4e4e7
const SOFT: Rgb = [0.957, 0.957, 0.961]; // #f4f4f5
const WHITE: Rgb = [1, 1, 1];

type Font = "F1" | "F2";

// --- Chasse des caracteres ---------------------------------------------------------------

/*
  Largeurs Helvetica et Helvetica-Bold, en milliemes de corps (metriques AFM des polices
  standard du PDF). Elles servent a aligner les montants a droite et a couper les lignes :
  l'ancienne estimation (0,56 pour presque tout) decalait les colonnes.
*/
function widthTable(groups: [string, number][]) {
  const table: Record<string, number> = {};
  for (const [chars, width] of groups) {
    for (const char of chars) table[char] = width;
  }
  return table;
}

const REGULAR_WIDTHS = widthTable([
  ["'", 191],
  ["ijl’‘", 222],
  [" ,./:;!If[]\\  ·", 278],
  ["()-r`", 333],
  ['"', 355],
  ["*", 389],
  ["°", 400],
  ["ckJsvxyz", 500],
  ["0123456789abdeghnopqu$#_?L€–«»", 556],
  ["+<=>~", 584],
  ["FTZ", 611],
  ["ABEKPSVXY&", 667],
  ["CDHNRUw", 722],
  ["GOQ", 778],
  ["Mm", 833],
  ["%", 889],
  ["W", 944],
  ["—…", 1000],
]);

const BOLD_WIDTHS = widthTable([
  ["'", 238],
  [" ,./Iijl[]\\  ·’‘", 278],
  ["!:;-()ft`", 333],
  ["r*", 389],
  ["°", 400],
  ['"', 474],
  ["z", 500],
  ["0123456789acekJsvxy$#?_€–«»", 556],
  ["+<=>~", 584],
  ["bdghnopquFLTZ", 611],
  ["EPSVXY", 667],
  ["ABCDHKNRU&", 722],
  ["GOQw", 778],
  ["M", 833],
  ["m%", 889],
  ["W", 944],
  ["—…", 1000],
]);

function textWidth(content: string, size: number, font: Font, charSpacing = 0) {
  const table = font === "F2" ? BOLD_WIDTHS : REGULAR_WIDTHS;
  const fallback = font === "F2" ? 611 : 556;
  // Une lettre accentuee a la chasse de sa lettre de base.
  const base = content.normalize("NFD").replace(/[̀-ͯ]/g, "");
  let units = 0;
  for (const char of base) units += table[char] ?? fallback;
  return (units * size) / 1000 + Math.max(0, base.length - 1) * charSpacing;
}

function wrapText(content: string, maxWidth: number, size: number, font: Font) {
  const words = (content ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || textWidth(candidate, size, font) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines;
}

// --- Commandes PDF ---------------------------------------------------------------------

const num = (value: number) => String(Number(value.toFixed(2)));
const fillColor = (color: Rgb) => `${color.map(num).join(" ")} rg`;
const strokeColor = (color: Rgb) => `${color.map(num).join(" ")} RG`;

/** `Tc` (espacement des lettres) est remis a chaque texte : il survit a `ET`. */
function text(
  content: string,
  x: number,
  y: number,
  font: Font,
  size: number,
  color: Rgb = INK,
  charSpacing = 0,
) {
  return `${fillColor(color)} BT /${font} ${num(size)} Tf ${num(charSpacing)} Tc ${num(x)} ${num(y)} Td (${normalizePdfText(content, { winAnsiText: true })}) Tj ET`;
}

function textRight(content: string, right: number, y: number, font: Font, size: number, color: Rgb = INK) {
  return text(content, right - textWidth(content, size, font), y, font, size, color);
}

function textCenter(content: string, center: number, y: number, font: Font, size: number, color: Rgb = INK) {
  return text(content, center - textWidth(content, size, font) / 2, y, font, size, color);
}

/** Petit intitule de bloc : capitales espacees, gris. */
function label(content: string, x: number, y: number) {
  return text(content, x, y, "F2", 7.5, MUTED, 0.9);
}

function rect(x: number, y: number, width: number, height: number, color: Rgb) {
  return `${fillColor(color)} ${num(x)} ${num(y)} ${num(width)} ${num(height)} re f`;
}

function hline(x1: number, x2: number, y: number, color: Rgb, width: number) {
  return `${strokeColor(color)} ${num(width)} w ${num(x1)} ${num(y)} m ${num(x2)} ${num(y)} l S`;
}

// --- Formats ---------------------------------------------------------------------------

function formatDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
}

/** Date seule (AAAA-MM-JJ) : lue a midi UTC, elle ne bascule pas de jour selon le fuseau. */
function formatDay(value: string) {
  return formatDate(`${value.slice(0, 10)}T12:00:00.000Z`);
}

function formatPeriod(input: InvoicePdfInput) {
  if (input.periodStart && input.periodEnd) {
    const start = formatDay(input.periodStart);
    const end = formatDay(input.periodEnd);
    return start === end ? `Le ${start}` : `Du ${start} au ${end}`;
  }
  const month = /^\d{4}-\d{2}$/.test(input.periodMonth) ? `${input.periodMonth}-01` : input.periodMonth;
  const parsed = new Date(`${month.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return input.periodMonth;
  const monthLabel = parsed.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "Europe/Paris" });
  return monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
}

function formatAmount(value: number) {
  return `${value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

function formatQuantity(value: number, unit: InvoiceLineInput["unit"]) {
  return `${value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${unit === "hour" ? "h" : "j"}`;
}

const formatRate = (rate: number) => `${Math.round(rate * 100)} %`;

/** SIREN (9 chiffres) ou SIRET (14) : l'etiquette suit ce qui a ete saisi. */
function formatIssuerIdentifier(value: string) {
  return `${value.replace(/\s/g, "").length === 9 ? "SIREN" : "SIRET"} ${value}`;
}

// --- Document ------------------------------------------------------------------------------

type TableRow = { title: string; subtitle: string | null; quantity: string; unitPrice: string; amount: string };

function buildInvoicePdfContent(input: InvoicePdfInput) {
  const totals = computeInvoiceTotals(input);
  const fullName = `${input.firstName} ${input.lastName}`.trim();
  // « EI » : un entrepreneur individuel doit l'accoler a son nom (loi du 14 fevrier 2022).
  const issuerName = fullName ? `${fullName} EI` : "-";
  const issueDate = formatDate(input.issueDate);
  const dueDate = formatDate(input.dueDate);
  const out: string[] = [];

  // 1. En-tete : emetteur a gauche ; titre, numero et dates a droite.
  let leftY = 790;
  out.push(text(issuerName, LEFT, leftY, "F2", 15));
  leftY -= 19;
  [
    input.addressLine1 || null,
    input.addressLine2 || null,
    `${input.postalCode} ${input.city}`.trim() || null,
    input.country || null,
    input.siret ? formatIssuerIdentifier(input.siret) : null,
  ]
    .filter((line): line is string => Boolean(line))
    .forEach((line) => {
      out.push(text(line, LEFT, leftY, "F1", 9.5, MUTED));
      leftY -= 13;
    });

  out.push(textRight("FACTURE", RIGHT, 784, "F2", 24));
  out.push(textRight(`N° ${input.invoiceNumber}`, RIGHT, 765, "F2", 10.5));
  let metaY = 742;
  for (const [metaLabel, value] of [
    ["Date d'émission", issueDate],
    ["Échéance", dueDate],
  ]) {
    out.push(text(metaLabel, 380, metaY, "F1", 9, MUTED));
    out.push(textRight(value, RIGHT, metaY, "F2", 9.5));
    metaY -= 15;
  }

  let y = Math.min(leftY, metaY) - 12;
  out.push(hline(LEFT, RIGHT, y, RULE, 0.8));
  y -= 26;

  // 2. Destinataire et nature de l'operation.
  const opX = 320;
  out.push(label("FACTURÉ À", LEFT, y));
  out.push(label("OPÉRATION", opX, y));
  y -= 17;
  let recipientY = y;
  out.push(text(RECIPIENT.name, LEFT, recipientY, "F2", 11));
  recipientY -= 14;
  [...RECIPIENT.addressLines, `SIREN ${RECIPIENT.siren} · TVA ${RECIPIENT.vatNumber}`].forEach((line) => {
    out.push(text(line, LEFT, recipientY, "F1", 9.5, MUTED));
    recipientY -= 13;
  });
  let opY = y;
  out.push(text("Prestation de services", opX, opY, "F2", 11));
  opY -= 14;
  out.push(text(formatPeriod(input), opX, opY, "F1", 9.5, MUTED));
  opY -= 13;
  y = Math.min(recipientY, opY) - 16;

  // 3. Tableau des prestations. Bords droits des colonnes chiffrees :
  const col = { quantity: 345, unitPrice: 430, vat: 470, amount: RIGHT - 8 };
  const rows: TableRow[] = totals.lines.map((line) => ({
    title: SERVICE_DESIGNATION,
    subtitle: line.label ? `Mission chez ${line.label}` : null,
    quantity: formatQuantity(line.quantity, line.unit),
    unitPrice: formatAmount(line.rate),
    amount: formatAmount(line.serviceHt),
  }));
  for (const [title, amount] of [
    ["Frais kilométriques", totals.fraisKm],
    ["Frais de repas", totals.fraisRepas],
    ["Frais de nuitée", totals.fraisNuitee],
  ] as const) {
    if (amount > 0) rows.push({ title, subtitle: null, quantity: "", unitPrice: "", amount: formatAmount(amount) });
  }
  const vatCell = input.vatEnabled ? formatRate(INVOICE_VAT_RATE) : "–";

  const headerHeight = 24;
  out.push(rect(LEFT, y - headerHeight, CONTENT_WIDTH, headerHeight, SOFT));
  const headerY = y - 15.5;
  out.push(text("Désignation", LEFT + 10, headerY, "F2", 8.5, MUTED));
  out.push(textRight("Qté", col.quantity, headerY, "F2", 8.5, MUTED));
  out.push(textRight("Prix unit. HT", col.unitPrice, headerY, "F2", 8.5, MUTED));
  out.push(textRight("TVA", col.vat, headerY, "F2", 8.5, MUTED));
  out.push(textRight("Montant HT", col.amount, headerY, "F2", 8.5, MUTED));
  y -= headerHeight;

  for (const row of rows) {
    const titleLines = wrapText(row.title, 245, 9.5, "F1");
    const subtitleLines = row.subtitle ? wrapText(row.subtitle, 245, 8.5, "F1") : [];
    const firstBaseline = y - 17;
    let lineY = firstBaseline;
    titleLines.forEach((line) => {
      out.push(text(line, LEFT + 10, lineY, "F1", 9.5));
      lineY -= 12;
    });
    subtitleLines.forEach((line) => {
      out.push(text(line, LEFT + 10, lineY, "F1", 8.5, MUTED));
      lineY -= 11;
    });
    if (row.quantity) out.push(textRight(row.quantity, col.quantity, firstBaseline, "F1", 9.5));
    if (row.unitPrice) out.push(textRight(row.unitPrice, col.unitPrice, firstBaseline, "F1", 9.5));
    out.push(textRight(vatCell, col.vat, firstBaseline, "F1", 9.5, MUTED));
    out.push(textRight(row.amount, col.amount, firstBaseline, "F2", 9.5));
    y -= titleLines.length * 12 + subtitleLines.length * 11 + 16;
    out.push(hline(LEFT, RIGHT, y, RULE, 0.6));
  }

  y -= 24;
  const sectionTop = y;

  // 4a. Totaux, a droite.
  const totalsX = 338;
  let totalsY = sectionTop;
  const totalRow = (rowLabel: string, value: string) => {
    out.push(text(rowLabel, totalsX, totalsY, "F1", 9.5, MUTED));
    out.push(textRight(value, col.amount, totalsY, "F1", 9.5));
    totalsY -= 17;
  };
  totalRow("Total HT", formatAmount(totals.totalHt));
  if (input.discountGranted) {
    totalRow(`Escompte ${formatRate(INVOICE_DISCOUNT_RATE)}`, `-${formatAmount(totals.discountAmount)}`);
    totalRow("Total HT après escompte", formatAmount(totals.totalAfterDiscount));
  }
  totalRow(input.vatEnabled ? `TVA ${formatRate(INVOICE_VAT_RATE)}` : "TVA", formatAmount(totals.vatAmount));
  totalRow("Total TTC", formatAmount(totals.totalTtc));
  if (totals.amountAlreadyPaid > 0) {
    totalRow("Déjà réglé", `-${formatAmount(totals.amountAlreadyPaid)}`);
  }
  // Le bandeau (30 pt de haut) commence sous la derniere ligne : 8 pt au-dessus de la
  // position suivante, soit bien sous les jambages de la ligne qui precede.
  const bandBottom = totalsY - 22;
  out.push(rect(totalsX - 10, bandBottom, RIGHT - totalsX + 10, 30, INK));
  out.push(text("Net à payer", totalsX, bandBottom + 11, "F2", 10.5, WHITE));
  out.push(textRight(formatAmount(totals.remainingToPay), col.amount, bandBottom + 10.5, "F2", 12.5, WHITE));

  // 4b. Reglement, a gauche.
  let paymentY = sectionTop;
  out.push(label("RÈGLEMENT", LEFT, paymentY));
  paymentY -= 16;
  /*
    Aucun delai n'est convenu avec les collaborateurs : s'applique le delai legal
    suppletif, 30 jours apres l'execution de la prestation (art. L441-10 du Code de
    commerce). La route calcule l'echeance de la meme facon.
  */
  wrapText("Virement bancaire, à 30 jours après la fin de la prestation.", 250, 9.5, "F1").forEach((line) => {
    out.push(text(line, LEFT, paymentY, "F1", 9.5));
    paymentY -= 13;
  });
  paymentY -= 3;
  for (const [paymentLabel, value, font] of [
    ["Échéance", dueDate, "F2"],
    ["IBAN", input.iban || "-", "F1"],
    ["BIC", input.bic || "-", "F1"],
  ] as const) {
    out.push(text(paymentLabel, LEFT, paymentY, "F1", 9.5, MUTED));
    out.push(text(value, LEFT + 60, paymentY, font, 9.5));
    paymentY -= 13;
  }

  // 5. Mentions obligatoires entre professionnels (art. L441-9 et L441-10 du Code de
  //    commerce, art. 242 nonies A du CGI).
  y = Math.min(bandBottom, paymentY) - 26;
  out.push(label("CONDITIONS", LEFT, y));
  y -= 15;
  const mentions: { content: string; color: Rgb }[] = [
    // Sans TVA facturee, le motif de l'exoneration : la franchise en base des auto-entrepreneurs.
    ...(input.vatEnabled ? [] : [{ content: "TVA non applicable, art. 293 B du CGI.", color: INK }]),
    // Le taux ne peut etre inferieur a TROIS fois le taux d'interet legal.
    { content: "Pénalités de retard : trois fois le taux d'intérêt légal.", color: MUTED },
    { content: "Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 €.", color: MUTED },
    {
      content: input.discountGranted
        ? `Escompte de ${formatRate(INVOICE_DISCOUNT_RATE)} sur la prestation pour paiement anticipé, déjà déduit.`
        : "Pas d'escompte pour paiement anticipé.",
      color: MUTED,
    },
  ];
  for (const mention of mentions) {
    wrapText(mention.content, CONTENT_WIDTH, 8.5, "F1").forEach((line) => {
      out.push(text(line, LEFT, y, "F1", 8.5, mention.color));
      y -= 11.5;
    });
  }

  // 6. Pied de page : qui emet, et quelle facture.
  out.push(hline(LEFT, RIGHT, 52, RULE, 0.6));
  const footer = [
    issuerName,
    input.siret ? formatIssuerIdentifier(input.siret) : null,
    `Facture ${input.invoiceNumber}`,
  ]
    .filter(Boolean)
    .join("  ·  ");
  out.push(textCenter(footer, (LEFT + RIGHT) / 2, 38, "F1", 7.5, MUTED));

  return out.join("\n");
}

export function buildInvoicePdfBytes(input: InvoicePdfInput) {
  // `winAnsi` declare les polices en WinAnsi : c'est ce qui fait rendre les echappements
  // octaux de `winAnsiText` (accents, symbole euro).
  return binaryStringToBytes(
    createPdfString(buildInvoicePdfContent(input), { winAnsi: true }),
  );
}

export function buildInvoicePdfBuffer(input: InvoicePdfInput) {
  return Buffer.from(buildInvoicePdfBytes(input));
}
