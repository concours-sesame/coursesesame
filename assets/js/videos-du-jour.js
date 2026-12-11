/* Les vidéos du jour de l'espace abonnés, sur la page d'accueil.
   Chaque vidéo publiée sur TikTok (QCM, article, fiche ou notion du jour) entre le même jour dans l'espace abonnés,
   ouverte à tout abonné en cours, VIP ou non (contenus.video_ouverte).
   Ce module n'en montre que le titre, la matière et la date de sortie, lus par la fonction publique
   apercu_contenus, qui ne renvoie que les contenus déjà sortis. La vidéo elle-même reste réservée aux abonnés :
   son fichier n'est lisible qu'avec un abonnement en cours (règles de la base). */
(function () {
  var zone = document.querySelector("[data-videos-jour]");
  if (!zone || !window.fetch) return;
  var URL_ = "https://iyftcjszvnaaakirlsdd.supabase.co", CLE = "sb_publishable_LuJ-9onygOrGouPTupJnPA_VzfefNtJ";
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var dateFr = function (iso) { var d = new Date(iso); return d.getUTCDate() + (d.getUTCDate() === 1 ? "er " : " ") + MOIS[d.getUTCMonth()]; };
  // Seules les six dernières vidéos sont demandées (moins de 1 Ko au lieu de la liste entière des contenus),
  // et seulement quand la section approche de l'écran
  var FILTRE = "?select=titre,matiere,publie_le&type=eq.video&video_ouverte=is.true&order=publie_le.desc&limit=6";
  var charger = function () { fetch(URL_ + "/rest/v1/rpc/apercu_contenus" + FILTRE, {
    method: "POST", headers: { apikey: CLE, Authorization: "Bearer " + CLE, "Content-Type": "application/json" }, body: "{}"
  }).then(function (r) { return r.ok ? r.json() : []; }).then(function (liste) {
    var v = (liste || []).slice(0, 6);
    if (!v.length) return;
    var cadenas = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
    zone.querySelector("ul").innerHTML = v.map(function (c) {
      return '<li><a href="' + (document.body.getAttribute("data-root") || "") + 'espace-abonnes/#inscription"><span class="vj-cadenas">' + cadenas + '</span><span class="vj-texte"><b>' + esc(c.titre) +
        '</b><small>' + esc(c.matiere || "") + " · sortie le " + dateFr(c.publie_le) + "</small></span></a></li>";
    }).join("");
    zone.hidden = false;
  }).catch(function () {}); };
  var cible = zone.closest("section") || zone;
  if (!("IntersectionObserver" in window)) return charger();
  var obs = new IntersectionObserver(function (e) {
    if (e.some(function (x) { return x.isIntersecting; })) { obs.disconnect(); charger(); }
  }, { rootMargin: "800px 0px" });
  obs.observe(cible);
})();
