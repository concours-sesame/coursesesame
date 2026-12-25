/* Compte associé (marque posée sur l'appareil par espace.js, retirée à la déconnexion ou à la fin de l'accès) : les
   rubriques que ce compte n'ouvre pas (sujets corrigés, concours blancs, méthodes, administration) n'apparaissent
   plus sur le site. Simple affichage : les droits, eux, sont tenus par la base. Chargé en tête de page, avant l'affichage. */
(function () {
  "use strict";
  try { if (localStorage.getItem("sesame-associe") !== "1") return; } catch (e) { return; }
  var html = document.documentElement;
  html.classList.add("compte-associe");
  // Page d'une rubrique fermée, ouverte par son adresse : retour à l'espace
  var m = location.pathname.match(/^(.*?\/)(sujets|concours-blancs|methodes|espace-abonnes\/admin)(\/|$)/);
  if (m) { html.style.display = "none"; location.replace(m[1] + "espace-abonnes/"); return; }
  // Phrases, questions et sections qui présentent une rubrique fermée. Les titres des ouvrages (« Annales des anciens
  // sujets corrigés ») restent, comme le texte des fiches, du lexique et des pages d'ouvrages, qui parlent du droit lui-même.
  var FERMEES = /sujets? corrigés?|concours blancs?|épreuves? blanches?|textes officiels et (de )?la jurisprudence|banque de plans|grand oral|copies? corrigée|correction de (votre |vos )?copies?/i;
  function trier() {
    if (/\/(ouvrages|fiches|lexique)\/[^/]+\/?$/.test(location.pathname)) return;
    document.querySelectorAll("main details, main li, main p, footer li").forEach(function (x) {
      if (FERMEES.test(x.textContent.replace(/anciens sujets corrigés/gi, ""))) x.classList.add("associe-cache");
    });
    document.querySelectorAll(".hero *").forEach(function (x) {
      if (!x.children.length && /Ouvrages et sujets corrigés/.test(x.textContent)) x.textContent = x.textContent.replace("Ouvrages et sujets corrigés", "Ouvrages");
    });
    document.querySelectorAll("main section h2, main section h3").forEach(function (h) {
      if (h.closest("a") || !FERMEES.test(h.textContent.replace(/anciens sujets corrigés/gi, ""))) return;
      (h.tagName === "H2" ? h.closest("section") : h).classList.add("associe-cache");
    });
  }
  document.addEventListener("DOMContentLoaded", trier);
  window.addEventListener("load", trier);
})();
