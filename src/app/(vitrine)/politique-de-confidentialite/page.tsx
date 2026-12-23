/*
  A FAIRE VALIDER : ce texte decrit les traitements reellement faits par le site (revu le
  23/12/2026 d'apres le code : candidatures de /offres, espace securise, hebergement), mais
  il engage la societe. Il doit etre relu et valide par la personne juridiquement
  responsable des traitements (dirigeant ou conseil) avant toute mise en ligne, et mis a
  jour a chaque nouveau formulaire, sous-traitant ou duree de conservation.
*/
import type { Metadata } from "next";
import Footer from "@/components/vitrine/footer";
import Menu from "@/components/vitrine/menu";
import { SKIP_TARGET_ID } from "@/components/vitrine/skip-link";

export const metadata: Metadata = {
  title: "Politique de confidentialité — Jarvis Connect",
  description:
    "Politique de confidentialité de Jarvis Connect : données collectées, finalités, durées de conservation et vos droits (RGPD).",
  alternates: { canonical: "/politique-de-confidentialite" },
};

// Adresse de contact publiee sur le site (pied de page, offres d'emploi).
const CONTACT_EMAIL = "am@jarvis-connect.fr";

const donneesSite = [
  "Adresse IP et données techniques de connexion, enregistrées automatiquement par l'hébergeur dans ses journaux de sécurité. Le site lui-même ne dépose aucun cookie et n'intègre aucun traceur de mesure d'audience.",
];

const donneesCandidature = [
  "Identité : nom et prénom.",
  "Coordonnées : adresse e-mail et, si vous le renseignez, numéro de téléphone.",
  "Prétention salariale annuelle.",
  "CV (fichier PDF, DOC ou DOCX) et nom du fichier transmis.",
  "Offre à laquelle vous postulez (identifiant et intitulé), date d'envoi et état de traitement de la candidature.",
  "Empreinte de votre adresse IP d'envoi, calculée par hachage avec une clé secrète : l'adresse elle-même n'est jamais enregistrée. Cette empreinte sert uniquement à limiter les envois automatisés (nombre de candidatures par heure depuis une même connexion).",
];

const donneesEspace = [
  "Données d'identification et professionnelles : nom, prénom, coordonnées, fonction.",
  "Documents administratifs et professionnels déposés (contrats, justificatifs, bulletins, CV, etc.).",
  "Données de connexion et de journalisation liées à l'utilisation de l'espace sécurisé.",
];

const finalites = [
  "Gérer les candidatures aux offres d'emploi : réception, étude des profils, échanges avec les candidats et suivi du recrutement.",
  "Répondre aux messages que vous nous adressez par e-mail.",
  "Gérer la relation commerciale, les prestations et le support.",
  "Gérer l'espace sécurisé réservé aux salariés et au service RH : dépôt, stockage et partage sécurisé de documents, et gestion administrative du personnel.",
  "Assurer la sécurité, la maintenance et l'amélioration du site, dont la protection du formulaire de candidature contre les envois automatisés.",
];

const baseLegale = [
  "Candidatures : les mesures précontractuelles prises à votre demande (article 6.1.b du RGPD), c'est-à-dire l'étude de votre candidature en vue d'un éventuel contrat de travail.",
  "L'exécution d'un contrat (relation salariale ou prestation).",
  "Le respect d'obligations légales (gestion administrative, RH et comptable).",
  "L'intérêt légitime de JARVIS CONNECT (sécurité et amélioration du site, protection du formulaire de candidature contre les envois automatisés).",
];

const destinataires = [
  "Le personnel habilité de JARVIS CONNECT : les personnes chargées du recrutement pour les candidatures, le service RH pour l'espace sécurisé.",
  "Les sous-traitants techniques strictement nécessaires, présentés à la section 6 (hébergement, base de données et stockage des fichiers, envoi des e-mails).",
  "Les autorités administratives ou judiciaires lorsque la loi l'exige.",
];

const sousTraitants = [
  "Vercel Inc. (440 N Barranca Ave #4133, Covina, CA 91723, États-Unis) : hébergement et exécution du site.",
  "Supabase : base de données et stockage des fichiers (documents de l'espace sécurisé, candidatures et CV), sur des serveurs situés dans l'Union européenne (Suède et Allemagne).",
  "OVH (France) : envoi des e-mails transactionnels du site, notamment la notification d'une nouvelle candidature à l'équipe de recrutement.",
];

const conservation = [
  "Candidatures (identité, coordonnées, prétention salariale, CV) : 2 ans au plus après le dernier contact avec le candidat, conformément aux recommandations de la CNIL, sauf demande de suppression de votre part avant ce terme.",
  "Empreinte de l'adresse IP d'envoi : conservée avec la candidature à laquelle elle se rattache, et supprimée avec elle.",
  "Messages reçus par e-mail : jusqu'à 3 ans après le dernier échange.",
  "Données et documents salariés / RH : pendant la durée de la relation, puis selon les durées légales de conservation applicables.",
  "Stockage local du navigateur (session de connexion, préférences d'affichage) : conservé jusqu'à votre déconnexion ou l'effacement des données du site depuis votre navigateur.",
];

const droits = [
  "Droit d'accès et de rectification.",
  "Droit à l'effacement et à la limitation du traitement.",
  "Droit à la portabilité de vos données.",
  "Droit d'opposition au traitement de vos données.",
];

export default function PolitiqueConfidentialitePage() {
  return (
    <>
      <main className="font-soft relative min-h-dvh bg-white text-zinc-900">
        {/* Barre : logo + Contactez nous + burger + panneau */}
        <Menu />

        {/* Titre + date */}
        <header id={SKIP_TARGET_ID} className="px-6 pt-32 sm:px-12 sm:pt-40">
          <h1 className="text-center text-[clamp(2.5rem,9vw,8rem)] font-bold uppercase leading-[0.95] tracking-tight">
            Politique de confidentialité
          </h1>
          <p className="mt-6 text-center text-sm text-zinc-500">
            Mise à jour : 23 décembre 2026
          </p>
        </header>

        {/* Contenu, colonne centrée */}
        <div className="mx-auto mt-16 max-w-3xl space-y-12 px-6 pb-32 sm:mt-24">
          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              1. Responsable du traitement
            </h2>
            <div className="mt-4 space-y-4 leading-relaxed text-zinc-600">
              <p>
                {
                  "Le responsable du traitement des données est la société JARVIS CONNECT, Société par Actions Simplifiée au capital de 500,00 €, immatriculée sous le SIREN 921 375 317, dont le siège social est situé 4 Avenue de la Libération, 60160 Montataire, représentée par Monsieur Azeez Abdoul."
                }
              </p>
              <p>
                {
                  "Pour toute question relative à vos données, vous pouvez contacter JARVIS CONNECT à l'adresse postale de son siège social ou par e-mail à l'adresse "
                }
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="underline underline-offset-2 hover:text-zinc-900"
                >
                  {CONTACT_EMAIL}
                </a>
                .
              </p>
            </div>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              2. Données collectées
            </h2>
            <div className="mt-4 space-y-4 leading-relaxed text-zinc-600">
              <p>Dans le cadre de la navigation sur le site :</p>
              <ul className="list-disc space-y-1 pl-6">
                {donneesSite.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>
                {
                  "Lorsque vous postulez à une offre d'emploi depuis la page « Offres d'emploi » :"
                }
              </p>
              <ul className="list-disc space-y-1 pl-6">
                {donneesCandidature.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>
                {
                  "Dans le cadre de l'espace sécurisé réservé aux salariés et au service RH (dépôt de documents) :"
                }
              </p>
              <ul className="list-disc space-y-1 pl-6">
                {donneesEspace.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              3. Finalités du traitement
            </h2>
            <ul className="mt-4 list-disc space-y-1 pl-6 leading-relaxed text-zinc-600">
              {finalites.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              4. Base légale
            </h2>
            <p className="mt-4 leading-relaxed text-zinc-600">
              Les traitements réalisés reposent, selon les cas, sur les bases
              légales suivantes :
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6 leading-relaxed text-zinc-600">
              {baseLegale.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              5. Destinataires des données
            </h2>
            <p className="mt-4 leading-relaxed text-zinc-600">
              Vos données sont destinées, dans la limite de leurs attributions,
              aux :
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6 leading-relaxed text-zinc-600">
              {destinataires.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              6. Sous-traitants, hébergement et transferts hors UE
            </h2>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "JARVIS CONNECT fait appel aux sous-traitants suivants, qui traitent les données pour son compte et selon ses instructions :"
              }
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6 leading-relaxed text-zinc-600">
              {sousTraitants.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "Les données de la base et les fichiers déposés (documents, CV) sont stockés dans l'Union européenne. L'hébergeur Vercel étant une société américaine, son intervention peut impliquer un transfert de données en dehors de l'Union européenne : JARVIS CONNECT veille à ce que des garanties appropriées soient mises en place (clauses contractuelles types de la Commission européenne ou mécanisme de certification équivalent)."
              }
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              7. Durée de conservation
            </h2>
            <p className="mt-4 leading-relaxed text-zinc-600">
              Les données ne sont conservées que le temps nécessaire aux finalités
              poursuivies :
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6 leading-relaxed text-zinc-600">
              {conservation.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              8. Sécurité des données
            </h2>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "JARVIS CONNECT met en œuvre des mesures techniques et organisationnelles appropriées afin de protéger les données contre tout accès, altération, divulgation ou destruction non autorisés. L'accès à l'espace sécurisé et aux documents déposés est restreint aux seules personnes habilitées et fait l'objet de mesures de contrôle d'accès et de journalisation."
              }
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              9. Cookies et stockage local
            </h2>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "Ce site ne dépose aucun cookie. Il n'intègre aucun traceur de mesure d'audience, de publicité ou de réseau social, et ne transmet aucune donnée de navigation à un tiers à des fins de suivi."
              }
            </p>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "Il utilise en revanche le stockage local de votre navigateur pour des usages strictement nécessaires : conserver votre session lorsque vous êtes connecté à votre espace, mémoriser vos préférences d'affichage et retenir le point de défilement d'une page à l'autre. Ces informations restent sur votre appareil et ne sont transmises à aucun serveur tiers."
              }
            </p>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "Ces usages relèvent de l'exemption de consentement prévue par la directive ePrivacy et les lignes directrices de la CNIL pour les traceurs strictement nécessaires au service demandé : aucun bandeau de consentement n'est donc requis. Vous pouvez effacer ces données à tout moment depuis les paramètres de votre navigateur — vous serez alors déconnecté de votre espace."
              }
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              10. Vos droits
            </h2>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "Conformément au Règlement Général sur la Protection des Données (RGPD — UE 2016/679) et à la loi Informatique et Libertés du 6 janvier 1978 modifiée, vous disposez des droits suivants :"
              }
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6 leading-relaxed text-zinc-600">
              {droits.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "Pour exercer ces droits, contactez JARVIS CONNECT à l'adresse postale de son siège social ou par e-mail à l'adresse "
              }
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="underline underline-offset-2 hover:text-zinc-900"
              >
                {CONTACT_EMAIL}
              </a>
              {
                ". Vous disposez également du droit d'introduire une réclamation auprès de la Commission Nationale de l'Informatique et des Libertés (CNIL)."
              }
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              11. Modification de la politique
            </h2>
            <p className="mt-4 leading-relaxed text-zinc-600">
              {
                "JARVIS CONNECT se réserve le droit de modifier la présente politique de confidentialité à tout moment, notamment pour l'adapter aux évolutions légales ou fonctionnelles du site. La date de dernière mise à jour figure en haut de cette page."
              }
            </p>
          </section>
        </div>
      </main>

      <Footer variant="light" />
    </>
  );
}
