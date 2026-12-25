/* Recherche du site (page recherche/) : l'index assets/recherche.json, écrit par tools/build.js, liste chaque
   page publiée avec son titre, sa description et son adresse. La recherche se fait dans le navigateur, sans
   rien envoyer : tous les mots de la question doivent figurer dans la page, le titre comptant davantage. */
(function () {
  "use strict";
  var form = document.getElementById("rechercheForm");
  if (!form || !window.fetch) return;
  var champ = document.getElementById("rechercheQ"), res = document.getElementById("rechercheRes");
  var etat = document.getElementById("rechercheEtat"), aide = document.getElementById("rechercheAide");
  var racine = document.body.getAttribute("data-root") || "";
  var norm = function (t) { return String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); };
  var esc = function (t) { return String(t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  // Mots vides ignorés dans la question
  var VIDES = ["le", "la", "les", "l", "de", "des", "du", "d", "un", "une", "et", "en", "a", "au", "aux", "sur", "pour", "par"];
  var index = null, minuterie;

  // Surligne les mots trouvés, sans tenir compte des accents
  function surligner(texte, mots) {
    var n = norm(texte), marques = [];
    mots.forEach(function (m) {
      var i = n.indexOf(m);
      while (i !== -1) {
        if (i === 0 || /[^a-z0-9]/.test(n[i - 1])) marques.push([i, i + m.length]);
        i = n.indexOf(m, i + m.length);
      }
    });
    if (!marques.length) return esc(texte);
    marques.sort(function (a, b) { return a[0] - b[0]; });
    var out = "", pos = 0;
    marques.forEach(function (m) {
      if (m[0] < pos) return;
      out += esc(texte.slice(pos, m[0])) + "<mark>" + esc(texte.slice(m[0], m[1])) + "</mark>";
      pos = m[1];
    });
    return out + esc(texte.slice(pos));
  }

  function chercher() {
    var q = champ.value.trim();
    var mots = norm(q).split(/[^a-z0-9]+/).filter(function (m) { return m && VIDES.indexOf(m) === -1; });
    var url = q ? "?q=" + encodeURIComponent(q) : location.pathname;
    history.replaceState(null, "", url);
    if (!mots.length) { res.innerHTML = ""; etat.textContent = ""; aide.hidden = false; return; }
    if (!index) { etat.textContent = "Chargement…"; return; }
    // Chaque mot doit commencer un mot de la page (« ena » ne trouve pas « pénal », « légit » trouve « légitime »)
    var debuts = mots.map(function (m) { return new RegExp("(^|[^a-z0-9])" + m); });
    var trouves = index.map(function (x) {
      var t = norm(x.t), d = norm(x.d + " " + x.r);
      var score = 0;
      for (var i = 0; i < debuts.length; i++) {
        if (debuts[i].test(t)) score += 3;
        else if (debuts[i].test(d)) score += 1;
        else return null;
      }
      return { x: x, s: score };
    }).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, 60);
    aide.hidden = trouves.length > 0;
    etat.textContent = trouves.length ? (trouves.length === 60 ? "Les 60 premiers résultats" : trouves.length + (trouves.length > 1 ? " résultats" : " résultat")) : "Aucun résultat pour « " + q + " ».";
    res.innerHTML = trouves.map(function (r) {
      return '<li><a href="' + racine + esc(r.x.u) + '"><small>' + esc(r.x.r) + "</small><b>" + surligner(r.x.t, mots) + "</b><span>" + surligner(r.x.d, mots) + "</span></a></li>";
    }).join("");
  }

  champ.addEventListener("input", function () { clearTimeout(minuterie); minuterie = setTimeout(chercher, 150); });
  form.addEventListener("submit", function (e) { e.preventDefault(); chercher(); champ.blur(); });
  var depart = new URLSearchParams(location.search).get("q");
  if (depart) champ.value = depart;
  fetch(racine + "assets/recherche.json").then(function (r) { return r.json(); }).then(function (d) {
    // Compte associé : les rubriques qu'il n'ouvre pas ne sortent pas dans la recherche (associe.js)
    if (document.documentElement.classList.contains("compte-associe")) d = d.filter(function (x) { return !/^(sujets|concours-blancs|methodes)\//.test(x.u); });
    index = d;
    chercher();
  }).catch(function () { etat.textContent = "La recherche n'a pas pu être chargée. Vérifiez votre connexion."; });
  if (!depart) champ.focus();
})();
