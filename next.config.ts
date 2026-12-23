import type { NextConfig } from "next";

/*
  En-tetes de securite poses sur TOUTES les reponses (pages, API, fichiers de public/).

  - X-Frame-Options + `frame-ancestors 'none'` : aucune page ne s'affiche dans un cadre
    tiers (detournement de clic). La CSP ne porte QUE cette directive : une politique
    complete (scripts, styles, images) demanderait un inventaire des scripts d'amorce
    inline et du shader, hors du perimetre de ce reglage.
  - HSTS sans `includeSubDomains` ni `preload` : on ne s'engage que pour ce domaine, et
    sans inscription dans les navigateurs, qui serait difficile a defaire.
*/
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  // N'annonce pas le framework dans chaque reponse (`X-Powered-By: Next.js`).
  poweredByHeader: false,
  /*
    /decouvrir n'existe plus : toute la vitrine est sur l'accueil. Les liens deja partages
    (/decouvrir#expertises...) aboutissent a la meme section — le navigateur conserve
    l'ancre a travers la redirection.
  */
  async redirects() {
    return [{ source: "/decouvrir", destination: "/", permanent: true }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  allowedDevOrigins: ["192.168.1.125"],
  images: {
    /*
      Liste par defaut de Next, 3840 remplace par 2560. Un `sizes="100vw"` sur un ecran
      mis a l'echelle (125 / 150 %) faisait servir la variante 3840 : ~40 Mo de bitmap
      decode par photo, pour un gain invisible pendant un zoom ou un defilement. Les
      sources de la vitrine sont d'ailleurs bornees a 2560 px de large.
    */
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 2560],
    /*
      Aucun domaine distant : les images du site sont servies depuis public/, et une
      image d'article hebergee ailleurs est rendue `unoptimized` (news-cover.tsx,
      article-body.tsx) sans passer par l'optimiseur. Les cinq hotes autorises
      auparavant (Unsplash, Pexels, Pinterest...) n'etaient plus references nulle part
      et faisaient de l'optimiseur d'images un relais vers ces sites.
    */
  },
};

export default nextConfig;
