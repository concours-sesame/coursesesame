/* Espace abonnés des Cours Sésame et SAJ : connexion, inscription, état de l'abonnement
   et bibliothèque des contenus exclusifs, avec mention au nom de l'abonné sur les vidéos et documents.
   Les données et les règles d'accès sont dans Supabase (supabase/migrations) ; la configuration dans
   espace-config.js. Ce fichier expose aussi des outils communs (window.Espace) pour la page d'administration. */
(function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const ROOT = document.body.dataset.root || "";
  const CONF = typeof ESPACE_CONFIG !== "undefined" ? ESPACE_CONFIG : {};
  const OUVERT = !!(CONF.url && CONF.cle && window.supabase);
  const client = OUVERT ? window.supabase.createClient(CONF.url, CONF.cle, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "sesame-espace-abonnes" }
  }) : null;

  /* ---------- Outils ---------- */
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DATE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const versDate = d => new Date(String(d).length === 10 ? d + "T00:00:00Z" : d);
  const dateFr = d => (d ? DATE.format(versDate(d)) : "");
  // Date du jour à Abidjan (UTC toute l'année), au format AAAA-MM-JJ
  const auj = () => new Date().toISOString().slice(0, 10);
  const joursJusqua = d => Math.round((versDate(d) - versDate(auj())) / 864e5);
  // Espaces insécables : « 15 000 FCFA » ne se coupe jamais en fin de ligne
  const fcfa = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") + "\u00a0FCFA";
  const WA_NUM = typeof WA !== "undefined" ? WA : "2250160860537";
  // Numéro ivoirien à 10 chiffres : indicatif 225 ajouté pour WhatsApp
  const numeroWa = tel => { let d = String(tel || "").replace(/\D/g, ""); if (d.length === 10) d = "225" + d; return d; };
  const lienWa = (num, msg) => `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
  // Un QCM est enregistré comme un contenu « texte » dont le texte est un objet JSON { "qcm": { "duree": minutes, "questions": [...] } }
  // Le JSON d'un QCM n'est lu qu'une fois par contenu (cache), car la bibliothèque et la révision du jour l'interrogent souvent
  const cacheQcm = new WeakMap();
  const lireQcmBrut = c => { if (c.type !== "texte" || !/^\s*\{/.test(c.texte || "")) return null; try { const o = JSON.parse(c.texte); return o && o.qcm && Array.isArray(o.qcm.questions) ? o.qcm : null; } catch (e) { return null; } };
  const lireQcm = c => { if (!c || typeof c !== "object") return null; const k = cacheQcm.get(c); if (k && k.texte === c.texte) return k.qcm; const qcm = lireQcmBrut(c); cacheQcm.set(c, { texte: c.texte, qcm }); return qcm; };
  const typeAffiche = c => lireQcm(c) ? { nom: "QCM", pluriel: "QCM", action: "S'entraîner" } : (TYPES[c.type] || TYPES.texte);
  const TYPES = {
    video: { nom: "Vidéo", pluriel: "Vidéos", action: "Regarder" },
    pdf: { nom: "Document", pluriel: "Documents", action: "Ouvrir le document" },
    texte: { nom: "Fiche", pluriel: "Fiches", action: "Lire la fiche" },
    lien: { nom: "Lien", pluriel: "Liens", action: "Ouvrir le lien" }
  };
  const CONC = (window.SESAME && window.SESAME.CONCOURS) || [];
  const nomConcours = id => (CONC.find(c => c.id === id) || {}).court || (id === "autre" ? "Autre concours" : id);
  const icone = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;

  function messageErreur(e) {
    const m = String((e && (e.message || e.error_description || e.error)) || e || "");
    if (/Invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
    if (/Email not confirmed/i.test(m)) return "Ce compte n'est pas encore confirmé. Écrivez-nous sur WhatsApp.";
    if (/rate limit|too many/i.test(m)) return "Trop de tentatives. Patientez quelques minutes, puis réessayez.";
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return "Connexion impossible. Vérifiez votre accès à Internet, puis réessayez.";
    if (/same.*password|different from the old/i.test(m)) return "Choisissez un mot de passe différent de l'actuel.";
    if (/password/i.test(m) && /(least|short|weak|characters)/i.test(m)) return "Mot de passe trop court ou trop simple (8 caractères au moins).";
    if (/JWT|session|not authenticated/i.test(m)) return "Votre session a expiré. Reconnectez-vous.";
    if (/row-level security/i.test(m)) return "Action refusée par le site. Rechargez la page, puis réessayez.";
    return m || "Une erreur est survenue. Réessayez.";
  }
  // Message d'erreur renvoyé par une fonction Supabase (corps JSON { error })
  async function erreurFonction(error) {
    try { const j = await error.context.json(); return j.error || messageErreur(error); } catch (e) { return messageErreur(error); }
  }
  let toastTimer;
  // Mot de passe paru dans une fuite de données connue (service Pwned Passwords de HaveIBeenPwned) : seuls les
  // 5 premiers caractères de son empreinte SHA-1 quittent l'appareil. Sans réponse du service sous 4 secondes, on laisse passer.
  const MSG_FUITE = "Ce mot de passe figure dans des fuites de données connues. Choisissez-en un autre.";
  async function motDePasseFuite(mdp) {
    try {
      const h = [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(mdp)))].map(o => o.toString(16).padStart(2, "0")).join("").toUpperCase();
      const arret = new AbortController(), minuterie = setTimeout(() => arret.abort(), 4000);
      const rep = await fetch("https://api.pwnedpasswords.com/range/" + h.slice(0, 5), { headers: { "Add-Padding": "true" }, signal: arret.signal });
      clearTimeout(minuterie);
      if (!rep.ok) return false;
      return (await rep.text()).split("\n").some(l => { const [suite, n] = l.trim().split(":"); return suite === h.slice(5) && Number(n) > 0; });
    } catch (e) {
      return false;
    }
  }
  function toast(texte) {
    const t = $("#toast");
    if (!t) return;
    $("#toastText").textContent = texte;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }
  function chargerScript(src) {
    return new Promise((ok, ko) => {
      if ([...document.scripts].some(s => s.src.endsWith(src))) return ok();
      const s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = () => ko(new Error("Chargement impossible : " + src));
      document.head.appendChild(s);
    });
  }
  // Mise en forme d'une fiche : paragraphes, intertitres (« ## »), gras (**…**). Tout est échappé avant.
  // Illustration : un bloc « ![légende](assets/img/blancs/fichier.jpg) », limité aux images du site
  const IMAGE = /^!\[([^\]]*)\]\((assets\/img\/blancs\/[a-z0-9-]+\.(?:jpg|png|webp|svg))\)$/;
  function mettreEnForme(t) {
    return esc(t).split(/\n{2,}/).map(b => b.trim()).filter(Boolean).map(b => {
      const img = b.match(IMAGE);
      if (img) return `<figure class="cb-figure"><img src="${ROOT}${img[2]}" alt="${img[1]}" loading="lazy"><figcaption>${img[1]}</figcaption></figure>`;
      return /^##\s/.test(b) ? `<h4>${b.replace(/^##\s+/, "")}</h4>` : `<p>${b.replace(/\n/g, "<br>").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</p>`;
    }).join("");
  }
  const lienSur = u => /^https?:\/\//i.test(String(u || ""));

  /* ---------- Filigrane au nom du lecteur ---------- */
  // Signature complète du lecteur (nom, téléphone, e-mail), fixée par la page de l'espace abonnés.
  // Elle est répétée sur toute la surface des documents, fiches et QCM, avec la date et l'heure de lecture :
  // une capture d'écran, même recadrée, montre de quel compte elle vient. La référence du compte (les huit premiers
  // signes de son identifiant) reste la même quand l'abonné change de nom, de numéro ou d'adresse.
  const referenceCompte = uid => String(uid || "").slice(0, 8).toUpperCase();
  let signatureLecteur = "", referenceLecteur = "";
  const horodatage = () => new Date().toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const texteFiligrane = (marque, reference) => {
    const r = referenceLecteur || reference;
    return [signatureLecteur || marque, `${r ? `compte ${r} · ` : ""}${horodatage()}`];
  };
  // Calque transparent répété (image SVG) posé sur un contenu en texte : fiche, QCM, lien
  function poserFiligrane(zone, marque, reference) {
    const [t1, t2] = texteFiligrane(marque, reference).map(t => t.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c])));
    // Une signature entière par motif (760 x 360), pour qu'elle ne soit jamais coupée par le bord du motif
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="360"><g text-anchor="middle" transform="rotate(-24 380 180)" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="rgba(0,44,95,0.10)"><text x="380" y="170">${t1}</text><text x="380" y="191">${t2}</text></g></svg>`;
    zone.classList.add("ea-filigrane");
    zone.style.backgroundImage = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }

  /* ---------- Lecture des PDF, page par page, en images signées par le serveur ---------- */
  // Le fichier d'origine n'est jamais envoyé au navigateur. La fonction « pages » renvoie chaque page sous forme
  // d'image, avec le nom, le téléphone, l'e-mail, la date et l'heure de l'abonné fondus dans les pixels. Une page
  // n'est demandée qu'à l'approche de l'écran ; chaque page différente lue dans la journée compte dans le plafond
  // de lecture (300 par jour). Zoom de 100 à 300 % : au-delà de 175 %, la page est redemandée en plus grand.
  // pdf.js reste chargé par l'administration pour préparer le texte destiné à l'agent de révision.
  const PDFJS = ROOT + "assets/vendor/pdfjs-3.11.174/";
  const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];
  let nettoyerPdf = null;
  async function chargerPdfJs() {
    await chargerScript(PDFJS + "pdf.min.js");
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js";
    return lib;
  }
  // Appel de la fonction « pages » avec la session de l'abonné ; une erreur porte le message du serveur
  async function appelPages(corps, signal) {
    const { data: { session } } = await client.auth.getSession();
    if (!session) throw new Error("Connexion requise. Reconnectez-vous.");
    const rep = await fetch(`${CONF.url}/functions/v1/pages`, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: CONF.cle },
      body: JSON.stringify(corps)
    });
    if (!rep.ok || /json/.test(rep.headers.get("Content-Type") || "") && corps.action !== "info" && corps.action !== "reserver") {
      const r = await rep.json().catch(() => ({}));
      const e = new Error(r.error || "Le document n'a pas pu être chargé. Réessayez.");
      e.statut = rep.status;
      throw e;
    }
    return rep;
  }
  async function afficherPages(c, zone, depart, officiel) {
    const info = await (await appelPages({ action: "info", contenu: c.id })).json();
    zone.innerHTML = "";
    if (visionneuse) visionneuse.classList.add("ea-v-pdf");
    const boite = zone.closest(".ea-v-boite");
    const total = info.pages;
    const arret = new AbortController();
    const urls = [];
    let zoom = 1, plafondAtteint = false;

    const barre = document.createElement("div");
    barre.className = "ea-pdf-barre";
    barre.innerHTML = `<div class="ea-pdf-nav">
        <button type="button" data-pdf="prec" aria-label="Page précédente">‹</button>
        <label>Page <input type="number" min="1" max="${total}" inputmode="numeric" value="1" aria-label="Numéro de page"> / ${total}</label>
        <button type="button" data-pdf="suiv" aria-label="Page suivante">›</button>
      </div>
      <div class="ea-pdf-zoom">
        <button type="button" data-pdf="moins" aria-label="Réduire">−</button>
        <span aria-live="polite">100 %</span>
        <button type="button" data-pdf="plus" aria-label="Agrandir">+</button>
        <button type="button" data-pdf="ajuster">Pleine largeur</button>
      </div>`;
    const quota = document.createElement("p");
    quota.className = "ea-pdf-quota";
    const majQuota = lues => { if (!info.admin && !officiel && !plafondAtteint) quota.textContent = `Pages lues aujourd'hui ${lues} sur ${info.plafond}.`; };
    majQuota(info.lues);
    const pages = document.createElement("div");
    pages.className = "ea-pdf-pages";
    zone.append(barre, quota, pages);
    const champ = $("input", barre), affZoom = $(".ea-pdf-zoom span", barre);

    // Chargement d'une page : deux demandes à la fois au plus, dans l'ordre d'arrivée à l'écran
    const file = [];
    let actives = 0;
    const suivante = () => {
      while (actives < 2 && file.length && !plafondAtteint) {
        const img = file.shift();
        if (!img.dataset.attente) continue;
        actives++;
        charger(img).finally(() => { actives--; suivante(); });
      }
    };
    const demander = (img, echelle) => {
      if (plafondAtteint || img.dataset.attente || +(img.dataset.echelle || 0) >= echelle) return;
      img.dataset.attente = String(echelle);
      file.push(img);
      suivante();
    };
    const charger = async img => {
      const n = +img.dataset.page, echelle = +img.dataset.attente;
      try {
        const rep = await appelPages({ action: "lire", contenu: c.id, page: n, echelle }, arret.signal);
        const restantes = +rep.headers.get("X-Restantes");
        const points = (rep.headers.get("X-Points") || "").split("x").map(Number);
        const url = URL.createObjectURL(await rep.blob());
        urls.push(url);
        if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
        img.dataset.url = url;
        img.src = url;
        img.dataset.echelle = String(echelle);
        img.classList.remove("ea-page-vide");
        if (points[0] && points[1]) img.style.aspectRatio = `${points[0]} / ${points[1]}`;
        if (n === 1 && points[0]) $$(".ea-page-vide", pages).forEach(x => { x.style.aspectRatio = `${points[0]} / ${points[1]}`; });
        if (restantes >= 0) majQuota(info.plafond - restantes);
      } catch (e) {
        if (arret.signal.aborted) return;
        if (e.statut === 429) {
          plafondAtteint = true;
          quota.textContent = e.message;
          quota.classList.add("ea-pdf-quota-fin");
          toast(e.message);
        }
        img.dataset.erreur = e.message;
      } finally {
        delete img.dataset.attente;
      }
    };

    const observateur = "IntersectionObserver" in window ? new IntersectionObserver(entrees => {
      entrees.forEach(e => { if (e.isIntersecting) demander(e.target, zoom > 1.75 ? 3 : 2); });
    }, { root: boite, rootMargin: "400px 0px" }) : null;
    const images = [];
    for (let n = 1; n <= total; n++) {
      const img = document.createElement("img");
      img.className = "ea-page ea-page-vide";
      img.dataset.page = n;
      img.alt = `Page ${n} sur ${total}`;
      img.draggable = false;
      img.style.aspectRatio = "595 / 842";
      pages.appendChild(img);
      images.push(img);
      if (observateur) observateur.observe(img); else if (n <= 3) demander(img, 2);
    }

    // Page affichée : la première dont le bas dépasse le haut de la zone de lecture
    const pageCourante = () => {
      const haut = boite.getBoundingClientRect().top + barre.offsetHeight + 8;
      let bas = 0, haut2 = images.length - 1;
      while (bas < haut2) { const m = (bas + haut2) >> 1; if (images[m].getBoundingClientRect().bottom < haut) bas = m + 1; else haut2 = m; }
      return bas + 1;
    };
    let attenteDefil = 0, dernierMemo = 0;
    // Page lue retenue pour « Reprendre ma lecture » (une écriture par seconde au plus)
    const memoriser = () => { if (memoLecture && Date.now() - dernierMemo > 1000) { dernierMemo = Date.now(); memoLecture(c, pageCourante()); } };
    const suivreDefil = () => { if (attenteDefil) return; attenteDefil = requestAnimationFrame(() => { attenteDefil = 0; if (document.activeElement !== champ) champ.value = pageCourante(); memoriser(); }); };
    boite.addEventListener("scroll", suivreDefil, { passive: true });
    const allerA = n => {
      n = Math.min(total, Math.max(1, Math.round(+n || 1)));
      champ.value = n;
      boite.scrollTop += images[n - 1].getBoundingClientRect().top - boite.getBoundingClientRect().top - barre.offsetHeight - 6;
    };
    champ.addEventListener("change", () => allerA(champ.value));
    champ.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); allerA(champ.value); } });

    // Zoom : la page lue reste à l'écran ; au-delà de 175 %, les pages visibles sont redemandées en plus grand
    const zoomer = z => {
      z = Math.min(ZOOMS[ZOOMS.length - 1], Math.max(1, z));
      if (z === zoom) return;
      const n = pageCourante();
      zoom = z;
      pages.classList.toggle("ea-pdf-agrandi", zoom > 1);
      images.forEach(i => { i.style.width = zoom * 100 + "%"; });
      affZoom.textContent = Math.round(zoom * 100) + " %";
      allerA(n);
      if (observateur) { observateur.disconnect(); images.forEach(i => observateur.observe(i)); }
    };
    const pas = sens => { const i = ZOOMS.findIndex(x => x >= zoom - 1e-6); zoomer(ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + sens))]); };
    barre.addEventListener("click", e => {
      const b = e.target.closest("[data-pdf]");
      if (!b) return;
      const a = b.dataset.pdf;
      if (a === "prec") allerA(pageCourante() - 1);
      if (a === "suiv") allerA(pageCourante() + 1);
      if (a === "plus") pas(1);
      if (a === "moins") pas(-1);
      if (a === "ajuster") zoomer(1);
    });
    pages.addEventListener("wheel", e => { if (!e.ctrlKey) return; e.preventDefault(); pas(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    nettoyerPdf = () => {
      arret.abort();
      boite.removeEventListener("scroll", suivreDefil);
      if (observateur) observateur.disconnect();
      urls.forEach(u => URL.revokeObjectURL(u));
      if (visionneuse) visionneuse.classList.remove("ea-v-pdf");
    };
    // Ouverture à une page précise (réponse attendue du grand oral, reprise de la lecture…)
    if (depart > 1) requestAnimationFrame(() => allerA(depart));
    else if (memoLecture) memoLecture(c, 1);
  }

  /* ---------- Protections pendant la lecture ---------- */
  // Aucun site ne peut empêcher une capture d'écran faite par le téléphone ou l'ordinateur. Ces mesures la
  // découragent et la rendent traçable : filigrane au nom du lecteur (plus haut), contenu voilé dès que la page
  // n'est plus au premier plan, clic droit, sélection, copie, glisser, impression et raccourcis désactivés.
  const lectureOuverte = () => visionneuse && !visionneuse.hidden;
  let dernierAvis = 0;
  const avisProtege = () => { if (Date.now() - dernierAvis > 4000) { dernierAvis = Date.now(); toast("Contenu protégé : copie, impression et capture ne sont pas autorisées."); } };
  const bloquer = e => {
    if (!lectureOuverte() || !visionneuse.contains(e.target)) return;
    if (e.target.closest && e.target.closest(".ea-blanc-copie") && e.type === "selectstart") return;
    e.preventDefault();
    if (e.type === "contextmenu" || e.type === "copy" || e.type === "cut") avisProtege();
  };
  ["contextmenu", "copy", "cut", "selectstart", "dragstart"].forEach(t => document.addEventListener(t, bloquer, true));
  // Voile : dès que la page perd le premier plan (outil de capture, autre application, autre onglet)
  const voiler = oui => document.body.classList.toggle("ea-voile", !!oui && lectureOuverte());
  window.addEventListener("blur", () => voiler(true));
  window.addEventListener("focus", () => voiler(false));
  document.addEventListener("visibilitychange", () => voiler(document.hidden));
  window.addEventListener("pagehide", () => voiler(true));
  document.addEventListener("keydown", e => {
    if (!lectureOuverte()) return;
    const k = (e.key || "").toLowerCase(), mod = e.ctrlKey || e.metaKey;
    const outils = k === "f12" || (mod && e.shiftKey && ["i", "j", "c", "k"].includes(k)) || (e.metaKey && e.altKey && ["i", "j", "c", "u"].includes(k));
    if ((mod && ["s", "p", "c", "x", "a", "u"].includes(k)) || outils) { e.preventDefault(); e.stopPropagation(); avisProtege(); return; }
    // Touche Impr. écran (ordinateur) : contenu voilé un instant et presse-papiers vidé
    if (k === "printscreen" || e.key === "PrintScreen") { voiler(true); setTimeout(() => voiler(!document.hasFocus()), 1500); }
  }, true);
  document.addEventListener("keyup", e => {
    if (!lectureOuverte() || e.key !== "PrintScreen") return;
    voiler(true); avisProtege();
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText("Contenu protégé · Les Cours Sésame et SAJ").catch(() => {});
    setTimeout(() => voiler(!document.hasFocus()), 1500);
  }, true);
  window.addEventListener("beforeprint", () => { if (lectureOuverte()) avisProtege(); });

  /* ---------- QCM chronométré ---------- */
  let minuterieQcm;
  // surReponse (facultatif) : appelé pour chaque question répondue, avec la question et le résultat (QCM d'une fiche)
  function lancerQcm(qcm, corps, marque, surReponse) {
    const melanger = t => { const a = t.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const duree = Math.max(1, Math.round(qcm.duree || qcm.questions.length));
    const accueil = () => {
      clearInterval(minuterieQcm);
      corps.innerHTML = `<div class="qz-accueil"><p><b>${qcm.questions.length} questions</b> · ${duree} minutes</p>
          <p>Une seule bonne réponse par question. À la fin du temps, vos réponses sont corrigées automatiquement, avec l'explication et la référence de chaque question.</p>
          <button class="btn btn-gold" type="button" data-qz="go">Commencer le QCM</button></div>
        <p class="ea-mention">QCM réservé à ${esc(marque)}. Reproduction et diffusion interdites.</p>`;
    };
    let ordre = [], fin = 0;
    const corriger = () => {
      clearInterval(minuterieQcm);
      let bons = 0;
      ordre.forEach((q, i) => {
        const bloc = $(`[data-qi="${i}"]`, corps), choix = $(`input[name="qz${i}"]:checked`, corps);
        const rep = choix ? +choix.value : -1, ok = rep === q.bonne;
        if (ok) bons++;
        if (surReponse && rep >= 0) surReponse(q, ok);
        bloc.classList.add(ok ? "qz-ok" : "qz-ko");
        $$("input", bloc).forEach(x => { x.disabled = true; });
        $$("label", bloc).forEach((l, k) => { if (k === q.bonne) l.classList.add("qz-bonne"); else if (k === rep) l.classList.add("qz-fausse"); });
        bloc.insertAdjacentHTML("beforeend", `<div class="qz-expli"><b>${ok ? "Bonne réponse." : rep < 0 ? "Sans réponse." : "Réponse inexacte."}</b> ${esc(q.explication || "")}${q.reference ? `<small>${esc(q.reference)}</small>` : ""}</div>`);
      });
      const bas = $(".ea-v-actions", corps); if (bas) bas.remove();
      const pct = Math.round((100 * bons) / ordre.length);
      $(".qz-barre", corps).innerHTML = `<span class="qz-score">Score : ${bons} / ${ordre.length} (${pct} %)</span><span>${pct >= 80 ? "Excellent niveau." : pct >= 60 ? "Bon niveau, continuez." : "Revoyez les points corrigés ci-dessous."}</span><button class="btn btn-gold btn-sm" type="button" data-qz="go">Recommencer</button>`;
      $(".qz-barre", corps).scrollIntoView({ block: "start" });
    };
    const demarrer = () => {
      ordre = melanger(qcm.questions);
      fin = Date.now() + duree * 60000;
      corps.innerHTML = `<div class="qz-barre"><span class="qz-temps" aria-live="off"></span><span>${ordre.length} questions</span><button class="btn btn-gold btn-sm" type="button" data-qz="fin">Valider mes réponses</button></div>
        <ol class="qz-liste">${ordre.map((q, i) => `<li class="qz-q" data-qi="${i}"><p>${esc(q.q)}</p>${q.options.map((o, k) => `<label><input type="radio" name="qz${i}" value="${k}"> <span>${esc(o)}</span></label>`).join("")}</li>`).join("")}</ol>
        <div class="ea-v-actions"><button class="btn btn-navy" type="button" data-qz="fin">Valider mes réponses</button></div>
        <p class="ea-mention">QCM réservé à ${esc(marque)}. Reproduction et diffusion interdites.</p>`;
      const tic = () => {
        const r = Math.max(0, fin - Date.now()), m = Math.floor(r / 60000), sec = Math.floor((r % 60000) / 1000);
        const t = $(".qz-temps", corps); if (t) t.textContent = `Temps restant ${m}:${String(sec).padStart(2, "0")}`;
        if (r <= 0) corriger();
      };
      tic(); minuterieQcm = setInterval(tic, 1000);
    };
    corps.onclick = e => {
      const b = e.target.closest("[data-qz]");
      if (!b) return;
      if (b.dataset.qz === "go") demarrer();
      else if (b.dataset.qz === "fin" && $(".qz-temps", corps)) corriger();
    };
    accueil();
  }

  /* ---------- Visionneuse des contenus ---------- */
  let visionneuse, retourFocus, minuterieMarque;
  function fermerVisionneuse() {
    if (!visionneuse || visionneuse.hidden) return;
    const v = $("video", visionneuse);
    if (v) { v.pause(); v.removeAttribute("src"); v.load(); }
    clearInterval(minuterieMarque);
    clearInterval(minuterieQcm);
    const cv = $("#eaVCorps"); if (cv) { cv.onclick = null; cv.onchange = null; cv.onsubmit = null; }
    if (arretOutil) { arretOutil(); arretOutil = null; }
    if (nettoyerPdf) { nettoyerPdf(); nettoyerPdf = null; }
    $("#eaVCorps").innerHTML = "";
    visionneuse.hidden = true;
    document.body.style.overflow = "";
    document.body.classList.remove("ea-lecture", "ea-voile");
    if (retourFocus) retourFocus.focus();
  }
  function creerVisionneuse() {
    visionneuse = document.createElement("div");
    visionneuse.className = "ea-visionneuse";
    visionneuse.hidden = true;
    visionneuse.innerHTML = `<div class="ea-v-boite" role="dialog" aria-modal="true" aria-labelledby="eaVTitre">
        <button class="ea-v-fermer" type="button" aria-label="Fermer">${icone("i-x")}</button>
        <span class="ea-type" id="eaVType"></span>
        <button class="ea-v-favori" type="button" id="eaVFavori" aria-pressed="false" hidden></button>
        <h3 id="eaVTitre"></h3>
        <p class="ea-v-desc" id="eaVDesc"></p>
        <div class="ea-v-corps" id="eaVCorps"></div>
      </div>`;
    document.body.appendChild(visionneuse);
    $(".ea-v-fermer", visionneuse).addEventListener("click", fermerVisionneuse);
    visionneuse.addEventListener("click", e => { if (e.target === visionneuse) fermerVisionneuse(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") fermerVisionneuse(); });
  }
  // Appelée quand un fichier est refusé (page de l'espace abonnés : contrôle de l'appareil)
  let surRefus = null;
  // Crochets posés par la page de l'espace abonnés : dernière page lue (« Reprendre ma lecture ») et favoris
  let memoLecture = null, favoris = null;
  // QCM d'une fiche de révision : qcmFiche(numéro) renvoie ses questions publiées (avec leur origine), noterFiche(origine,
  // juste) enregistre la réponse dans la progression de la révision du jour
  let qcmFiche = null, noterFiche = null;
  // marque : texte affiché sur la vidéo et porté sur les documents (nom et téléphone de l'abonné)
  async function ouvrirContenu(c, marque) {
    if (!visionneuse) creerVisionneuse();
    retourFocus = document.activeElement;
    const t = c.agent ? { nom: "Agent de révision" } : c.outil ? { nom: "Révision" } : typeAffiche(c);
    $("#eaVType").className = "ea-type ea-type-" + c.type;
    $("#eaVType").textContent = t.nom;
    $("#eaVTitre").textContent = c.titre;
    $("#eaVDesc").textContent = c.description || "";
    $("#eaVDesc").hidden = !c.description;
    const fav = $("#eaVFavori");
    fav.hidden = !(favoris && c.id && !c.agent && !c.outil && !c.verrou);
    if (!fav.hidden) {
      const maj = () => { const oui = favoris.est(c.id); fav.textContent = oui ? "★ Dans mes favoris" : "☆ Ajouter à mes favoris"; fav.setAttribute("aria-pressed", String(oui)); };
      maj();
      fav.onclick = () => { favoris.basculer(c.id); maj(); };
    }
    const corps = $("#eaVCorps");
    corps.classList.remove("ea-filigrane"); corps.style.backgroundImage = "";
    corps.innerHTML = `<p class="ea-attente">Chargement…</p>`;
    visionneuse.hidden = false;
    document.body.style.overflow = "hidden";
    document.body.classList.add("ea-lecture");
    $(".ea-v-fermer", visionneuse).focus();

    if (c.verrou) {
      const video = c.type === "video", ouvrage = rubrique(c) === "ouvrages";
      corps.innerHTML = `<div class="ea-verrou">${icone("i-lock")}<p><b>${video ? "Cette vidéo est réservée" : ouvrage ? "Les ouvrages complets sont réservés" : "Ce document est réservé"} à l'espace VIP.</b> Votre abonnement donne accès à tous les autres contenus : sujets corrigés, fiches de révision, QCM, textes officiels et jurisprudence. L'abonnement VIP ${vipDes()} ouvre aussi les ouvrages complets, les vidéos réservées, les documents VIP et la correction d'une copie par mois.</p>
          <a class="btn btn-gold" href="#eaVip" data-fermer-visionneuse>Passer au VIP</a>
          <a class="btn btn-wa" href="${lienWa(WA_NUM, c.verrou)}" target="_blank" rel="noopener">${icone("i-wa")}Passer au VIP sur WhatsApp</a></div>`;
      $("[data-fermer-visionneuse]", corps).addEventListener("click", () => fermerVisionneuse());
      return;
    }
    if (c.agent) { afficherReponseAgent(c.agent, corps, marque); return; }
    if (c.outil) { c.outil(corps, marque); return; }
    // Ouverture comptée pour les statistiques de l'administration (la base ignore les administrateurs)
    client.rpc("noter_lecture", { p_contenu: c.id }).then(() => {}, () => {});
    const qcm = lireQcm(c);
    if (qcm) { lancerQcm(qcm, corps, marque); poserFiligrane(corps, marque); return; }
    if (c.type === "texte") {
      if (memoLecture) memoLecture(c, 1);
      corps.innerHTML = `<div class="ea-fiche">${mettreEnForme(c.texte || "")}</div><p class="ea-mention">Fiche réservée à ${esc(marque)}. Reproduction et diffusion interdites.</p>`;
      poserFiligrane(corps, marque);
      return;
    }
    if (c.type === "lien") {
      corps.innerHTML = lienSur(c.lien)
        ? `<a class="btn btn-gold" href="${esc(c.lien)}" target="_blank" rel="noopener noreferrer">${t.action}${icone("i-arrow")}</a><p class="ea-mention">Lien réservé aux abonnés : merci de ne pas le partager.</p>`
        : `<p class="ea-erreur">Ce lien n'est pas valide.</p>`;
      return;
    }
    if (c.type === "pdf") {
      // Textes officiels et jurisprudence : lecture sans plafond et texte complet téléchargeable
      const officiel = /^\s*(Texte officiel|Jurisprudence)/i.test(c.matiere || "");
      const numFiche = (/^Fiche n° (\d+)/.exec(c.titre || "") || [])[1];
      const deFiche = numFiche && qcmFiche ? qcmFiche(+numFiche) : [];
      corps.innerHTML = `${deFiche.length ? `<div class="ea-fiche-qcm"><span><b>Testez-vous</b> : ${deFiche.length} questions sur cette fiche, corrigées et expliquées.</span><button class="btn btn-gold btn-sm" type="button" data-fiche-qcm>Faire le QCM de la fiche</button></div>` : ""}<div class="ea-pdf" aria-live="polite"><p class="ea-attente">Ouverture du document…</p></div>
        <p class="ea-mention">${officiel ? "Texte reproduit d'après la source indiquée dans la présentation. Seule la publication au Journal officiel fait foi." : `Document réservé à ${esc(marque)}. Chaque page porte votre nom. Copie et impression désactivées ; quelques pages peuvent être téléchargées chaque mois.`}</p>`;
      const bQcm = $("[data-fiche-qcm]", corps);
      if (bQcm) bQcm.addEventListener("click", () => {
        if (nettoyerPdf) { nettoyerPdf(); nettoyerPdf = null; }
        const origine = new Map(deFiche.map(x => [x.q, x]));
        lancerQcm({ duree: Math.max(2, deFiche.length), questions: deFiche.map(x => x.q) }, corps, marque, (q, ok) => { if (noterFiche) noterFiche(origine.get(q), ok); });
        poserFiligrane(corps, marque);
      });
      try {
        await afficherPages(c, $(".ea-pdf", corps), c.page, officiel);
        if (!visionneuse.hidden) (officiel && !(etat.associe && !etat.abo.actif) ? ajouterTexteComplet : ajouterTelechargement)(c, $(".ea-pdf", corps));
      } catch (e) {
        $(".ea-pdf", corps).innerHTML = `<p class="ea-erreur">${esc(e && e.message ? e.message : "Le document n'a pas pu être ouvert. Réessayez.")}</p>`;
        if (e && e.statut === 403 && surRefus) surRefus();
      }
      return;
    }
    const duree = 4 * 3600;
    const { data, error } = await client.storage.from("exclusif").createSignedUrl(c.fichier, duree);
    if (error || !data) { corps.innerHTML = `<p class="ea-erreur">Ce contenu n'est pas accessible. Si votre abonnement est actif, rechargez la page.</p>`; if (surRefus) surRefus(); return; }

    if (c.type === "video") {
      corps.innerHTML = `<div class="ea-lecteur">
          <video controls playsinline preload="metadata" controlslist="nodownload nofullscreen" disablepictureinpicture src="${esc(data.signedUrl)}"></video>
          <span class="ea-marque" aria-hidden="true">${esc(marque)}${referenceLecteur ? ` · compte ${referenceLecteur}` : ""}</span>
          <button class="ea-plein" type="button" aria-label="Plein écran"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
        </div><p class="ea-mention">Vidéo réservée à ${esc(marque)}. Merci de ne pas la diffuser.</p>`;
      const lecteur = $(".ea-lecteur", corps), video = $("video", corps), m = $(".ea-marque", corps);
      video.addEventListener("contextmenu", e => e.preventDefault());
      // La mention change de place régulièrement, pour rester visible sur une capture
      const deplacer = () => { m.style.left = 6 + Math.random() * 52 + "%"; m.style.top = 8 + Math.random() * 74 + "%"; };
      deplacer();
      minuterieMarque = setInterval(deplacer, 12000);
      $(".ea-plein", corps).addEventListener("click", () => {
        if (document.fullscreenElement) return document.exitFullscreen();
        if (lecteur.requestFullscreen) lecteur.requestFullscreen().catch(() => {});
        else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      });
      video.play().catch(() => {});
      return;
    }
  }

  /* ---------- Texte officiel : téléchargement du fichier complet ---------- */
  function ajouterTexteComplet(c, zone) {
    const barre = $(".ea-pdf-barre", zone);
    if (!barre) return;
    const bouton = document.createElement("button");
    bouton.type = "button"; bouton.className = "ea-pdf-tele"; bouton.textContent = "Télécharger le texte (PDF)";
    barre.appendChild(bouton);
    bouton.addEventListener("click", async () => {
      bouton.disabled = true;
      try {
        const { data, error } = await client.storage.from("exclusif").createSignedUrl(c.fichier, 60);
        if (error || !data) throw new Error("Téléchargement impossible. Réessayez.");
        const rep = await fetch(data.signedUrl);
        if (!rep.ok) throw new Error("Téléchargement impossible. Réessayez.");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(await rep.blob());
        a.download = `${c.titre.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)}.pdf`;
        zone.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      } catch (e) {
        toast(e.message);
      }
      bouton.disabled = false;
    });
  }

  /* ---------- Téléchargement de pages (limite mensuelle) ---------- */
  // Sur 30 jours glissants : 20 pages au plus en tout, 5 pages au plus d'un même document (60 et 15 pour un abonné VIP,
  // telechargement_limites_de). Le PDF est découpé
  // et filigrané au nom de l'abonné par la fonction « telechargement » ; la base tient le décompte.
  function ajouterTelechargement(c, zone) {
    const barre = $(".ea-pdf-barre", zone);
    if (!barre) return;
    const champPage = $("input", barre);
    const total = Number(champPage.max) || 1;
    const bouton = document.createElement("button");
    bouton.type = "button"; bouton.className = "ea-pdf-tele"; bouton.textContent = "Télécharger des pages";
    const panneau = document.createElement("form");
    panneau.className = "ea-tele"; panneau.hidden = true; panneau.noValidate = true;
    panneau.innerHTML = `<p class="ea-tele-etat">Calcul de votre limite…</p>
      <div class="ea-tele-ligne"><label>Pages <input name="pages" autocomplete="off" inputmode="numeric" placeholder="Exemple 3-7, 12"></label>
        <button class="btn btn-gold btn-sm" type="submit">Télécharger</button></div>
      <p class="ea-msg" role="alert"></p>
      <small>Votre nom, votre téléphone, votre e-mail, la date et l'heure sont imprimés sur chaque page. Usage strictement personnel ; toute diffusion est interdite et identifiable.</small>`;
    barre.appendChild(bouton);
    barre.after(panneau);
    const etatTxt = $(".ea-tele-etat", panneau), msg = $(".ea-msg", panneau), champ = panneau.pages, envoi = $("button", panneau);
    let reste = 0;
    const majEtat = async () => {
      const { data, error } = await client.rpc("mes_telechargements");
      if (error || !data) { etatTxt.textContent = "Limite indisponible pour le moment."; return; }
      // Associé : 20 pages par jour et 100 par semaine, tous documents confondus (telechargement_associe)
      const s = data.associe;
      if (s) {
        reste = Math.max(0, Math.min(s.jour_max - s.jour, s.semaine_max - s.semaine));
        etatTxt.innerHTML = `${reste ? `Vous pouvez encore télécharger <b>${reste} page${reste > 1 ? "s" : ""}</b> aujourd'hui.` : s.semaine >= s.semaine_max ? "Limite de la semaine atteinte. Le compte repart lundi." : "Limite du jour atteinte. Le compte repart demain."} Au plus ${s.jour_max} pages par jour (${s.jour} utilisée${s.jour > 1 ? "s" : ""}) et ${s.semaine_max} par semaine (${s.semaine} utilisée${s.semaine > 1 ? "s" : ""}).`;
        champ.disabled = envoi.disabled = !reste;
        return;
      }
      const doc = Number((data.documents || {})[c.id] || 0);
      reste = Math.max(0, Math.min(data.quota - data.utilises, data.par_document - doc));
      const lib = data.liberation ? new Date(data.liberation).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "";
      etatTxt.innerHTML = reste
        ? `Vous pouvez télécharger <b>${reste} page${reste > 1 ? "s" : ""}</b> de ce document. Sur 30 jours, ${data.quota} pages au plus pour l'ensemble des ouvrages (${data.utilises} déjà utilisée${data.utilises > 1 ? "s" : ""}) et ${data.par_document} au plus par ouvrage.`
        : `Limite atteinte pour ce document ou pour les 30 derniers jours. ${lib ? `Des pages se libèrent ${esc(lib)}.` : ""}`;
      champ.disabled = envoi.disabled = !reste;
    };
    bouton.addEventListener("click", () => {
      panneau.hidden = !panneau.hidden;
      if (panneau.hidden) return;
      if (!champ.value) champ.value = String(Math.min(total, Number(champPage.value) || 1));
      msg.textContent = "";
      majEtat();
    });
    // Réservation des pages (décomptées tout de suite), puis chaque page demandée une à une au serveur, qui la renvoie
    // en image signée ; le navigateur les rassemble en un seul PDF. Une réservation interrompue (réseau coupé) se
    // reprend sans nouveau décompte pendant 30 minutes, en relançant les mêmes pages.
    let enCours = null;
    panneau.addEventListener("submit", async e => {
      e.preventDefault();
      const pages = champ.value.trim();
      if (!/^[\d\s,;-]+$/.test(pages)) { msg.textContent = "Indiquez des numéros de page, par exemple 3-7, 12."; champ.focus(); return; }
      envoi.disabled = true; msg.textContent = "Réservation des pages…";
      try {
        if (!enCours || enCours.texte !== pages || Date.now() - enCours.debut > 29 * 60000) {
          const r = await (await appelPages({ action: "reserver", contenu: c.id, pages })).json();
          if (r.error) throw new Error(r.error);
          enCours = { texte: pages, debut: Date.now(), reservation: r.reservation, liste: r.pages, faites: new Map() };
        }
        await chargerScript(ROOT + "assets/vendor/pdf-lib-1.17.1/pdf-lib.min.js");
        for (const n of enCours.liste) {
          if (enCours.faites.has(n)) continue;
          msg.textContent = `Préparation de la page ${n} (${enCours.faites.size + 1} sur ${enCours.liste.length})…`;
          let octets = null;
          for (let essai = 0; essai < 2 && !octets; essai++) {
            try { octets = await (await appelPages({ action: "telecharger", reservation: enCours.reservation, page: n })).arrayBuffer(); }
            catch (err) { if (essai || (err.statut && err.statut < 500)) throw err; }
          }
          enCours.faites.set(n, octets);
        }
        const doc = await PDFLib.PDFDocument.create();
        for (const n of enCours.liste) {
          const une = await PDFLib.PDFDocument.load(enCours.faites.get(n));
          (await doc.copyPages(une, [0])).forEach(pg => doc.addPage(pg));
        }
        doc.setTitle(`${c.titre} (pages ${pages.replace(/\s+/g, "")})`);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([await doc.save()], { type: "application/pdf" }));
        a.download = `${c.titre.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)} (p. ${pages.replace(/\s+/g, "").replace(/,/g, ", ")}).pdf`;
        panneau.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        const nb = enCours.liste.length;
        msg.textContent = `${nb} page${nb > 1 ? "s" : ""} téléchargée${nb > 1 ? "s" : ""}.`;
        enCours = null;
      } catch (err) {
        msg.textContent = (err && err.message ? err.message : "Téléchargement impossible.") +
          (enCours && enCours.faites.size < enCours.liste.length ? " Les pages réservées restent disponibles 30 minutes. Relancez le téléchargement des mêmes pages, elles ne seront pas décomptées une seconde fois." : "");
      }
      await majEtat();
    });
  }

  /* ---------- Validation en deux étapes (administrateurs) ---------- */
  // Après le mot de passe, un administrateur qui a activé la validation en deux étapes saisit le code à 6 chiffres
  // de son application d'authentification ; sans ce code, la base lui refuse les droits d'administrateur.
  // Renvoie "code" si ce code est attendu, "ok" si la session est déjà validée, "aucun" si rien n'est activé.
  async function etapeCode() {
    const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) return "ok";
    if (data.currentLevel === "aal2") return "ok";
    return data.nextLevel === "aal2" ? "code" : "aucun";
  }
  // Affiche le formulaire du code dans « zone » ; la promesse est tenue quand le code est accepté
  function formulaireCode(zone) {
    return new Promise(tenir => {
      zone.innerHTML = `<div class="ea-auth"><form class="form ea-form" id="eaCode" novalidate>
          <h3 class="full">Validation en deux étapes</h3>
          <p class="ea-aide full">Ouvrez votre application d'authentification et saisissez le code à 6 chiffres affiché pour « Les Cours Sésame et SAJ ».</p>
          <div class="field full"><label for="eaCodeChiffres">Code à 6 chiffres</label><input id="eaCodeChiffres" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div>
          <p class="ea-msg" role="alert"></p>
          <button class="btn btn-navy" type="submit">Valider</button>
          <button class="btn btn-ghost" type="button" data-code="sortir">Se déconnecter</button>
        </form></div>`;
      const f = $("#eaCode", zone), msg = $(".ea-msg", f), champ = $("#eaCodeChiffres", f);
      champ.focus();
      $("[data-code=sortir]", f).addEventListener("click", () => client.auth.signOut());
      f.addEventListener("submit", async e => {
        e.preventDefault();
        e.stopPropagation();
        const code = champ.value.replace(/\D/g, "");
        if (code.length !== 6) { msg.textContent = "Le code compte 6 chiffres."; return; }
        const bouton = $("button[type=submit]", f);
        bouton.disabled = true;
        // Le code peut venir du téléphone habituel ou d'une clé de secours : on l'essaie sur chaque facteur validé
        const { data: l } = await client.auth.mfa.listFactors();
        const valides = ((l && l.totp) || []).filter(x => x.status === "verified");
        let error = valides.length ? null : new Error("Aucune application d'authentification n'est associée à ce compte.");
        for (const facteur of valides) {
          ({ error } = await client.auth.mfa.challengeAndVerify({ factorId: facteur.id, code }));
          if (!error) break;
        }
        bouton.disabled = false;
        if (error) { msg.textContent = /invalid|expired|code/i.test(error.message || "") ? "Code incorrect ou expiré. Saisissez le code affiché en ce moment." : messageErreur(error); champ.select(); return; }
        tenir();
      });
    });
  }

  window.Espace = { client, OUVERT, esc, dateFr, auj, joursJusqua, fcfa, WA_NUM, numeroWa, lienWa, TYPES, CONC, nomConcours, icone, messageErreur, erreurFonction, toast, ouvrirContenu, lienSur, etapeCode, formulaireCode, lireQcm, chargerPdfJs, mettreEnForme, poserFiligrane, referenceCompte };

  /* =====================================================================
     Page de l'espace abonnés
     ===================================================================== */
  const racine = $("#espace");
  if (!racine) return;
  const marqueDe = p => `${p.prenom} ${p.nom} · ${p.telephone}`;
  let etat = {};
  // Un compte ne s'utilise que sur un appareil à la fois (voir supabase/migrations/…_un_appareil_a_la_fois.sql) :
  // une connexion sur un autre appareil déconnecte celui-ci, avec un message au retour sur le formulaire.
  let avisAppareil = false;
  let invitationInstall = null; // évènement « beforeinstallprompt » gardé pour le bouton « Installer l'application »
  async function ecarterAppareil() {
    avisAppareil = true;
    etat = { session: null };
    fermerVisionneuse();
    await client.auth.signOut({ scope: "local" });
  }
  async function controlerAppareil() {
    if (!etat.session || etat.admin || etat.codeAttendu || document.hidden) return;
    const { data, error } = await client.rpc("verifier_appareil");
    if (!error && data === false) { await ecarterAppareil(); afficher("connexion"); return; }
    // Abonnement suspendu, coupé ou activé entre-temps : la page se met à jour d'elle-même
    const [a, s, ass] = await Promise.all([client.rpc("mon_abonnement"), client.rpc("ma_suspension"), client.rpc("acces_associe")]);
    if (a.error || s.error || !etat.abo) return;
    const actif = !!(a.data && a.data[0] && a.data[0].actif);
    if (actif !== !!etat.abo.actif || (!ass.error && (ass.data === true) !== !!etat.associe) || (s.data || null) !== (etat.suspendu || null)) { fermerVisionneuse(); afficher(); }
  }

  if (!OUVERT) {
    racine.innerHTML = `<div class="ea-carte-info"><h3>L'espace abonnés ouvre bientôt.</h3><p>Écrivez-nous sur WhatsApp pour être prévenu de son ouverture.</p><a class="btn btn-wa" href="${lienWa(WA_NUM, "Bonjour Les Cours Sésame & SAJ, je souhaite être prévenu de l'ouverture de l'espace abonnés.")}" target="_blank" rel="noopener">${icone("i-wa")}Écrire sur WhatsApp</a></div>`;
    return;
  }

  async function chargerEtat() {
    const { data: { session } } = await client.auth.getSession();
    if (!session) return { session: null };
    // Administrateur avec validation en deux étapes : le code d'abord (sinon la base ne le reconnaît pas comme tel)
    const ad = await client.from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle();
    if (ad.data && await etapeCode() === "code") return { session, codeAttendu: true };
    const v = await client.rpc("verifier_appareil");
    if (v.error) throw v.error;
    if (v.data === false) { await ecarterAppareil(); return { session: null }; }
    const uid = session.user.id;
    const [p, a, adm, ouv, vid, sus, dem, vip, ess, pCop, pOuv, sup, ass] = await Promise.all([
      client.from("profils").select("prenom, nom, telephone, concours, date_concours, emails_nouveautes, code_parrain").eq("id", uid).maybeSingle(),
      client.rpc("mon_abonnement"),
      client.from("admins").select("user_id").eq("user_id", uid).maybeSingle(),
      client.rpc("acces_ouvrages"),
      client.rpc("acces_videos"),
      client.rpc("ma_suspension"),
      client.from("demandes_activation").select("id, formule, vip, montant, moyen, reference, statut, motif, cree_le").eq("user_id", uid).order("cree_le", { ascending: false }).limit(1),
      client.rpc("acces_vip"),
      client.rpc("mon_essai"),
      // Accès particuliers ouverts par l'administrateur à un abonné en formule normale (table acces_particuliers)
      client.rpc("acces_particulier", { p_droit: "copies" }),
      client.rpc("acces_particulier", { p_droit: "ouvrages" }),
      // Demande de suppression du compte en attente (rubrique « Mon compte »)
      client.from("demandes_suppression").select("id, cree_le").eq("statut", "en_attente").maybeSingle(),
      // Accès associé : ouvrages, fiches, QCM, vidéos, textes officiels, plans, méthodes et recueil de corrigés magistrature, sans abonnement (table associes)
      client.rpc("acces_associe")
    ]);
    if (p.error || a.error) throw p.error || a.error;
    const profil = p.data || { prenom: "", nom: "", telephone: "" };
    // Signature du filigrane des documents : nom, téléphone et e-mail du lecteur, puis référence de son compte
    signatureLecteur = `${profil.prenom} ${profil.nom} · ${profil.telephone} · ${session.user.email}`;
    referenceLecteur = referenceCompte(uid);
    return {
      session, uid, email: session.user.email,
      profil,
      abo: (a.data && a.data[0]) || { actif: false, fin: null, deja_abonne: false },
      // Essai gratuit : peut-il être ouvert, est-il en cours, est-il passé (fonction mon_essai de la base)
      essai: (!ess.error && ess.data && ess.data[0]) || { disponible: false, en_cours: false, termine: false, jours: 1 },
      // Date de début de la suspension en cours (accès coupé, jours restants gardés)
      suspendu: (!sus.error && sus.data) || null,
      // Dernière demande d'activation envoyée depuis l'espace (en attente, validée ou refusée)
      demande: (!dem.error && dem.data && dem.data[0]) || null,
      admin: !!adm.data,
      // Ouvrages complets et vidéos : abonnement VIP, ou période enregistrée avant l'espace VIP (règles de la base)
      ouvrages: !!adm.data || ouv.data === true,
      videos: !!adm.data || vid.data === true,
      // Période VIP en cours (sans elle, un abonné peut encore lire ouvrages et vidéos au titre de l'ancien régime)
      vip: !!adm.data || vip.data === true,
      // Copie corrigée du mois : VIP, ou accès particulier
      copies: !!adm.data || vip.data === true || pCop.data === true,
      // Ouvrages complets, sauf ceux réservés au VIP (reserveVip), par accès particulier
      ouvragesPart: pOuv.data === true,
      associe: ass.data === true,
      suppression: (!sup.error && sup.data) || null
    };
  }

  // Aperçu public : tous les titres publiés, rangés par rubrique comme dans la bibliothèque.
  // Les volumes d'un même ouvrage (« …, volume 2 : … ») n'y font qu'une ligne.
  const ORDRE_APERCU = ["ouvrages", "corriges", "fiches", "qcm", "videos", "autres"];
  const COMPTES = { ouvrages: ["ouvrage complet", "ouvrages complets"], corriges: ["sujet corrigé", "sujets corrigés"], fiches: ["fiche ou recueil", "fiches et recueils"], qcm: ["QCM", "QCM"], videos: ["vidéo", "vidéos"], autres: ["autre contenu", "autres contenus"] };
  const RE_VOLUME = /,\s*volume\s+\d+\s*:.*$/i;
  async function apercuHTML() {
    const { data, error } = await client.rpc("apercu_contenus");
    if (error || !data) return "";
    if (!data.length) return `<div class="ea-apercu"><h3>Au programme</h3><p class="ea-vide">Les premiers contenus exclusifs sont en préparation. Créez votre compte dès maintenant pour y accéder dès leur publication.</p></div>`;
    // L'aperçu ne transmet pas le texte des contenus : un QCM s'y reconnaît à sa matière
    const rubriqueApercu = c => /^QCM/i.test(c.matiere || "") ? "qcm" : rubrique(c);
    const lignes = r => {
      const parTitre = new Map();
      for (const c of data.filter(x => rubriqueApercu(x) === r)) {
        const titre = r === "ouvrages" ? c.titre.replace(RE_VOLUME, "") : c.titre;
        if (!parTitre.has(titre)) parTitre.set(titre, { titre, items: [], concours: [] });
        const l = parTitre.get(titre);
        l.items.push(c);
        (c.concours || []).forEach(x => { if (!l.concours.includes(x)) l.concours.push(x); });
      }
      return [...parTitre.values()];
    };
    const groupes = ORDRE_APERCU.map(r => [r, lignes(r)]).filter(([, l]) => l.length);
    const cadenas = `<span class="ea-cadenas" aria-label="Réservé aux abonnés"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>`;
    const detail = l => [l.items.length > 1 ? `${l.items.length} volumes` : (l.items[0].matiere || "").replace(/^[^·]*·\s*/, ""), l.concours.map(nomConcours).join(", "), l.items[0].type === "video" && !l.items[0].video_ouverte && data.some(x => x.video_ouverte) ? "Espace VIP" : ""].filter(Boolean).map(esc).join(" · ");
    return `<div class="ea-apercu">
        <h3>Au programme</h3>
        <p class="ea-apercu-intro">Tous les contenus de l'espace, à lire dès l'ouverture de votre accès. Touchez une rubrique pour voir les titres.</p>
        ${groupes.map(([r, l]) => `<details class="ea-groupe">
          <summary><span class="ea-groupe-nom">${RUBRIQUES[r]}</span><span class="ea-groupe-n">${l.length}<span class="sr-only"> ${COMPTES[r][l.length > 1 ? 1 : 0]}</span></span>${r === "ouvrages" || (r === "videos" && l.every(x => x.items.every(i => !i.video_ouverte))) ? `<span class="ea-groupe-note">Espace VIP</span>` : ""}</summary>
          <ul class="ea-liste">${l.map(x => `<li class="ea-item">${cadenas}<span><b>${esc(x.titre)}</b><small>${detail(x)}</small></span></li>`).join("")}</ul>
        </details>`).join("")}
      </div>`;
  }

  function formulairesHTML(onglet) {
    const options = CONC.map(c => `<option value="${c.id}">${esc(c.court)}</option>`).join("");
    return `<div class="ea-auth">
      <div class="ea-onglets" role="tablist" aria-label="Accès à l'espace">
        <button type="button" role="tab" data-onglet="connexion" aria-selected="${onglet !== "inscription"}">Se connecter</button>
        <button type="button" role="tab" data-onglet="inscription" aria-selected="${onglet === "inscription"}">Créer un compte</button>
      </div>
      <form class="form ea-form" id="eaConnexion" novalidate ${onglet === "inscription" ? "hidden" : ""}>
        ${avisAppareil ? `<p class="ea-avis">Votre compte vient d'être ouvert sur un autre appareil. Un compte ne s'utilise que sur un appareil à la fois : reconnectez-vous pour continuer ici, l'autre appareil sera déconnecté.</p>` : ""}
        <div class="field full"><label for="cEmail">Adresse e-mail</label><input id="cEmail" type="email" autocomplete="email" required></div>
        <div class="field full"><label for="cMdp">Mot de passe</label><input id="cMdp" type="password" autocomplete="current-password" required></div>
        <p class="ea-msg" role="alert"></p>
        <button class="btn btn-navy" type="submit">Se connecter</button>
        <p class="ea-aide full"><button class="ea-lien" type="button" data-oubli="ouvrir">Mot de passe oublié ?</button></p>
      </form>
      <form class="form ea-form" id="eaOubli" novalidate hidden>
        <p class="ea-aide full">Indiquez l'adresse e-mail de votre compte. Vous recevrez un lien pour choisir un nouveau mot de passe.</p>
        <div class="field full"><label for="oEmail">Adresse e-mail</label><input id="oEmail" type="email" autocomplete="email" required></div>
        <p class="ea-msg" role="alert"></p>
        <button class="btn btn-navy" type="submit">Recevoir le lien</button>
        <p class="ea-aide full"><button class="ea-lien" type="button" data-oubli="fermer">Revenir à la connexion</button>. Pas d'e-mail reçu ? <a href="${lienWa(WA_NUM, "Bonjour Les Cours Sésame & SAJ, j'ai oublié le mot de passe de mon compte abonné. Mon adresse e-mail : ")}" target="_blank" rel="noopener">Écrivez-nous sur WhatsApp</a>, nous vous donnons un mot de passe provisoire.</p>
      </form>
      <form class="form ea-form" id="eaInscription" novalidate ${onglet === "inscription" ? "" : "hidden"}>
        <div class="field"><label for="iPrenom">Prénom</label><input id="iPrenom" autocomplete="given-name" maxlength="60" required></div>
        <div class="field"><label for="iNom">Nom</label><input id="iNom" autocomplete="family-name" maxlength="60" required></div>
        <div class="field"><label for="iTel">Téléphone WhatsApp</label><input id="iTel" type="tel" inputmode="tel" autocomplete="tel" placeholder="07 XX XX XX XX" required></div>
        <div class="field"><label for="iConcours">Concours préparé</label><select id="iConcours"><option value="">Choisir…</option>${options}<option value="autre">Autre concours</option></select></div>
        <div class="field"><label for="iDate">Date du concours (facultatif)</label><input id="iDate" type="date" min="${auj()}"></div>
        <div class="field full"><label for="iEmail">Adresse e-mail</label><input id="iEmail" type="email" autocomplete="email" required></div>
        <div class="field full"><label for="iMdp">Mot de passe (8 caractères au moins)</label><input id="iMdp" type="password" autocomplete="new-password" minlength="8" required></div>
        <div class="field full"><label for="iParrain">Code de parrainage (facultatif)</label><input id="iParrain" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" value="${esc(codeParrainRecu())}">${codeParrainRecu() ? `<small class="ea-aide">Vous venez de la part d'un ami : son code est déjà indiqué, vous n'avez rien à faire.</small>` : ""}</div>
        <label class="ea-accord full"><input type="checkbox" id="iAccord" required><span>J'accepte que ces informations servent à gérer mon abonnement, comme l'expliquent les <a href="${ROOT}mentions-legales/#espace-abonnes" target="_blank">mentions légales</a>.</span></label>
        <p class="ea-msg" role="alert"></p>
        <button class="btn btn-navy" type="submit">${typeof ESSAI_GRATUIT !== "undefined" && ESSAI_GRATUIT.actif ? `<span data-si-essai>Créer mon compte et essayer gratuitement</span><span data-si-sans-essai>Créer mon compte</span>` : "Créer mon compte"}</button>
      </form>
    </div>`;
  }

  /* ---------- Demande d'activation en ligne ---------- */
  // L'abonné choisit sa formule, règle par Mobile Money et saisit la référence du paiement : la demande arrive dans
  // l'administration, qui vérifie le paiement et active l'accès. La page se met à jour d'elle-même à l'activation.
  const MOYENS_PAIEMENT = ["Orange Money", "MTN MoMo", "Wave", "Moov Money"];
  const tarifsAbo = () => (typeof TARIFS_ABONNEMENT !== "undefined" ? TARIFS_ABONNEMENT : []).filter(t => t.cle);
  const tarifsVip = () => (typeof TARIFS_VIP !== "undefined" ? TARIFS_VIP : []).filter(t => t.cle);
  const tarifsTous = () => [...tarifsAbo(), ...tarifsVip()];
  const vipDes = () => { const t = tarifsVip().find(x => x.cle === "vip-j1"); return t ? `, dès ${t.prix} FCFA la journée,` : ""; };
  const numerosPaiement = () => (typeof NUMEROS_PAIEMENT !== "undefined" ? NUMEROS_PAIEMENT : []).filter(n => n.moyen && n.numero);
  const prixDe = cle => { const t = tarifsTous().find(x => x.cle === cle); return t ? Number(String(t.prix).replace(/\D/g, "")) || null : null; };
  const nomFormule = cle => { const t = tarifsTous().find(x => x.cle === cle); return t ? (/^vip-/.test(cle) ? "VIP, " : "") + t.duree : cle; };
  // Clé de formule d'une demande : durée (j1… m12), précédée de « vip- » pour une demande VIP
  const cleDemande = d => (d.vip ? "vip-" : "") + d.formule;
  const demandeEnAttente = () => etat.demande && etat.demande.statut === "en_attente" ? etat.demande : null;
  function etapesPaiement(renouveler) {
    const nums = numerosPaiement();
    return `<ol class="ea-etapes">
        <li>Choisissez votre formule et réglez-la par Mobile Money (Orange Money, MTN MoMo, Wave ou Moov Money)${nums.length ? `, au numéro de votre opérateur ${nums.map(n => `<b>${esc(n.moyen)} ${esc(n.numero)}</b>`).join(", ")}` : ". Le numéro de paiement vous est donné sur WhatsApp"}.</li>
        <li>Saisissez ci-dessous la référence du paiement, telle qu'elle figure dans le SMS de confirmation, puis envoyez la demande.</li>
        <li>${renouveler ? "La nouvelle période s'ajoute à la suite de l'abonnement en cours" : "Votre accès s'ouvre"} dès la vérification du paiement. Cette page se met à jour d'elle-même.</li>
      </ol>`;
  }
  function formulairePaiement(renouveler, defaut = "m1") {
    const d = demandeEnAttente();
    return `<form class="form ea-form ea-paiement" id="eaPaiement" novalidate>
        <div class="field"><label for="pFormule">Formule</label><select id="pFormule" name="formule">${[["Abonnement", tarifsAbo()], ["VIP : avec les ouvrages complets et les vidéos", tarifsVip()]].filter(([, l]) => l.length).map(([nom, l]) => `<optgroup label="${esc(nom)}">${l.map(t => `<option value="${esc(t.cle)}"${(d ? cleDemande(d) === t.cle : t.cle === defaut) ? " selected" : ""}>${/^vip-/.test(t.cle) ? "VIP, " : ""}${esc(t.duree)}, ${esc(t.prix)} FCFA</option>`).join("")}</optgroup>`).join("")}</select></div>
        <div class="field"><label for="pMoyen">Moyen de paiement</label><select id="pMoyen" name="moyen">${MOYENS_PAIEMENT.map(m => `<option${d && d.moyen === m ? " selected" : ""}>${m}</option>`).join("")}</select></div>
        <div class="field full"><label for="pRef">Référence du paiement</label><input id="pRef" name="reference" maxlength="80" autocomplete="off" value="${d ? esc(d.reference) : ""}"></div>
        <p class="ea-msg full" role="alert"></p>
        <button class="btn btn-gold" type="submit">${d ? "Mettre à jour ma demande" : renouveler ? "Envoyer ma demande de renouvellement" : "Envoyer ma demande d'activation"}</button>
      </form>`;
  }
  function demandeHTML() {
    const d = etat.demande;
    if (!d) return "";
    if (d.statut === "en_attente") return `<div class="ea-demande" role="status">
        <p><b>Demande envoyée le ${dateFr(d.cree_le)}.</b> ${esc(nomFormule(cleDemande(d)))}${d.montant != null ? `, ${fcfa(d.montant)}` : ""}, ${esc(d.moyen)}, référence ${esc(d.reference)}.</p>
        <p>Nous vérifions votre paiement. Votre accès s'ouvrira dès la validation, et cette page se mettra à jour d'elle-même.</p>
        <p class="ea-demande-actions"><button class="btn btn-ghost btn-sm" type="button" data-paiement="modifier">Corriger la demande</button><button class="btn btn-ghost btn-sm" type="button" data-paiement="retirer">Annuler la demande</button></p>
      </div>`;
    if (d.statut === "refusee" && !etat.abo.actif) return `<p class="ea-avis">Votre demande du ${dateFr(d.cree_le)} n'a pas pu être validée${d.motif ? ` (${esc(d.motif)})` : ""}. Vérifiez la référence et envoyez une nouvelle demande, ou écrivez-nous sur WhatsApp.</p>`;
    return "";
  }
  // Bloc complet : demande en cours, ou étapes et formulaire ; à défaut de tarifs publiés, la seule voie WhatsApp
  function paiementHTML(renouveler, defaut) {
    if (!tarifsAbo().length) return "";
    return demandeEnAttente()
      ? `${demandeHTML()}<div id="eaPaiementZone" hidden>${formulairePaiement(renouveler, defaut)}</div>`
      : `${demandeHTML()}${etapesPaiement(renouveler)}${formulairePaiement(renouveler, defaut)}`;
  }
  // Espace VIP : invitation pour l'abonné en cours sans VIP. La période VIP commence dès la validation du paiement,
  // sans attendre la fin de l'abonnement en cours. À dix jours de la fin, le formulaire de renouvellement sert aussi.
  function vipHTML() {
    if (!etat.abo.actif || etat.vip || !tarifsVip().length) return "";
    const nb = r => contenus.filter(c => r === "videos" ? c.type === "video" && !c.video_ouverte : r === "docs" ? c.vip : rubrique(c) === r).length;
    const [o, v, dv] = [nb("ouvrages"), nb("videos"), nb("docs")];
    const renouvellement = joursJusqua(etat.abo.fin) <= JOURS_RENOUVELLEMENT;
    return `<section class="ea-vip" id="eaVip">
        <span class="ea-vip-marque">VIP</span>
        <h3>L'espace VIP</h3>
        <p>${[o ? `${o} ouvrage${o > 1 ? "s" : ""} complet${o > 1 ? "s" : ""}` : "", v ? `${v} vidéo${v > 1 ? "s" : ""} réservée${v > 1 ? "s" : ""}` : "", dv ? `${dv} document${dv > 1 ? "s" : ""} VIP` : ""].filter(Boolean).join(", ")} à lire et à regarder en ligne, chaque mois une copie corrigée et notée sur 20 par un correcteur, les articles à savoir par cœur, votre plan de révision jusqu'au concours, les nouveautés en avant-première et trois fois plus de pages à télécharger (60 sur 30 jours au lieu de 20), en plus de tout votre abonnement. Le VIP coûte le triple de l'abonnement normal${vipDes().replace(/,$/, "")} ; il s'ouvre dès la validation de votre paiement, sans attendre la fin de votre abonnement en cours.</p>
        <p class="ea-tarifs ea-tarifs-vip">${tarifsVip().filter(t => ["vip-j1", "vip-j7", "vip-m1", "vip-m12"].includes(t.cle)).map(t => `<span><b>${esc(t.prix)} FCFA</b> ${esc(t.duree)}</span>`).join("")}</p>
        ${renouvellement ? `<p class="ea-aide">Choisissez une formule VIP dans le formulaire de renouvellement ci-dessus.</p>` : paiementHTML(true, "vip-m1")}
      </section>`;
  }
  /* ---------- Copie corrigée (espace VIP) ---------- */
  // Une copie par mois civil : texte tapé, ou photos et PDF de la copie manuscrite (dossier exclusif/copies/<abonné>/).
  // La copie est corrigée et notée sur 20 par un correcteur ; la correction s'affiche ici.
  const EPREUVES_COPIE = [["dissertation", "Dissertation"], ["cas_pratique", "Cas pratique"], ["commentaire", "Commentaire d'article ou d'arrêt"], ["note_synthese", "Note de synthèse"], ["sog", "Sujet d'ordre général"], ["autre", "Autre épreuve"]];
  const FICHIERS_COPIE = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
  // Limites vérifiées aussi par la base (fonction copie_vip_acceptee) : 10 Mo par fichier, 50 Mo et 16 fichiers sur 30 jours
  const MO = 1048576, COPIE_FICHIER_MAX = 10 * MO, COPIE_TOTAL_MAX = 50 * MO;
  const poidsMo = o => (o / MO).toFixed(1).replace(".", ",") + " Mo";
  // Fichiers déjà reçus par le serveur : un nouvel essai après une coupure de réseau ne les renvoie pas
  const copieEnvoyee = new Map();
  // Une photo de téléphone pèse souvent de 3 à 8 Mo. Elle est réduite ici (2 200 points sur le grand côté) avant l'envoi,
  // sans perte de lisibilité pour le correcteur. Si le navigateur n'y parvient pas, la photo d'origine est envoyée.
  async function allegerPhoto(x) {
    if (x.type === "application/pdf" || x.size < 700 * 1024) return x;
    try {
      const img = await createImageBitmap(x, { imageOrientation: "from-image" });
      const r = Math.min(1, 2200 / Math.max(img.width, img.height)), toile = document.createElement("canvas");
      toile.width = Math.round(img.width * r); toile.height = Math.round(img.height * r);
      const g = toile.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, toile.width, toile.height);
      g.drawImage(img, 0, 0, toile.width, toile.height);
      if (img.close) img.close();
      const b = await new Promise(ok => toile.toBlob(ok, "image/jpeg", 0.82));
      return b && b.size < x.size ? b : x;
    } catch (e) { return x; }
  }
  let mesCopies = [];
  const moisCourant = d => new Date(d).toLocaleDateString("fr-FR", { month: "numeric", year: "numeric", timeZone: "Africa/Abidjan" });
  function copiesHTML() {
    if (!etat.copies) return "";
    const ceMois = mesCopies.find(x => moisCourant(x.cree_le) === moisCourant(Date.now()));
    const nomEp = k => (EPREUVES_COPIE.find(e => e[0] === k) || [k, k])[1];
    return `<section class="ea-copie" id="eaCopie">
        <span class="ea-vip-marque">VIP</span>
        <h3>Votre copie corrigée du mois</h3>
        ${ceMois ? `<p>Votre copie de ce mois est déposée. ${ceMois.statut === "corrigee" ? "Elle est corrigée : voyez ci-dessous." : "Elle est entre les mains d'un correcteur ; la correction s'affichera ici."} Vous pourrez déposer la suivante dès le 1er du mois prochain.</p>`
          : `<p>Composez un sujet dans les conditions de l'épreuve, puis déposez votre copie : tapée ci-dessous, ou en photos (une par page, bien éclairées) ou en PDF. Un correcteur la corrige et la note sur 20. Une copie par mois.</p>
        <form class="form ea-form" id="eaCopieForm" novalidate>
          <div class="field"><label for="cpEpreuve">Épreuve</label><select id="cpEpreuve" name="epreuve">${EPREUVES_COPIE.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select></div>
          <div class="field full"><label for="cpSujet">Sujet traité</label><textarea id="cpSujet" name="sujet" rows="3" maxlength="4000" required></textarea></div>
          <div class="field full"><label for="cpFichiers">Photos ou PDF de votre copie (8 au plus, 10 Mo chacun et 50 Mo en tout)</label><input id="cpFichiers" name="fichiers" type="file" multiple accept="image/jpeg,image/png,application/pdf"></div>
          <div class="field full"><label for="cpTexte">Ou votre copie tapée</label><textarea id="cpTexte" name="texte" rows="8" maxlength="60000"></textarea></div>
          <p class="ea-msg full" role="alert"></p>
          <button class="btn btn-gold" type="submit">Déposer ma copie</button>
        </form>`}
        ${mesCopies.length ? `<div class="ea-copies">${mesCopies.map(x => `<details class="ea-copie-ligne"${x === ceMois ? " open" : ""}>
            <summary><b>${esc(nomEp(x.epreuve))}</b> · déposée le ${dateFr(String(x.cree_le).slice(0, 10))} · ${x.statut === "corrigee" ? `<b class="ea-copie-note">${String(x.note).replace(".", ",")}/20</b>` : "en correction"}</summary>
            <p><b>Sujet :</b> ${esc(x.sujet)}</p>
            ${x.fichiers.length ? `<p class="ea-outil-boutons">${x.fichiers.map((ch, i) => `<button class="btn btn-ghost btn-sm" type="button" data-ma-copie="${esc(ch)}">Ma copie, fichier ${i + 1}</button>`).join("")}</p>` : ""}
            ${x.statut === "corrigee" ? `${x.appreciation ? `<h4>Appréciation</h4><p>${esc(x.appreciation).replace(/\n/g, "<br>")}</p>` : ""}${x.correction ? `<h4>Correction</h4><div class="ea-copie-correction">${esc(x.correction).replace(/\n/g, "<br>")}</div>` : ""}${x.fichier_corrige ? `<p><button class="btn btn-navy btn-sm" type="button" data-ma-copie="${esc(x.fichier_corrige)}">Ma copie annotée</button></p>` : ""}` : ""}
          </details>`).join("")}</div>` : ""}
      </section>`;
  }
  async function deposerCopie(f) {
    const msg = $(".ea-msg", f), bouton = $("button[type=submit]", f);
    const sujet = f.sujet.value.trim(), texte = f.texte.value.trim(), fichiers = [...f.fichiers.files];
    if (sujet.length < 5) { msg.textContent = "Indiquez le sujet traité."; f.sujet.focus(); return; }
    if (!fichiers.length && texte.length < 200) { msg.textContent = "Joignez les photos ou le PDF de votre copie, ou tapez-la (200 caractères au moins)."; return; }
    if (fichiers.length > 8) { msg.textContent = "Huit fichiers au plus."; return; }
    const mauvais = fichiers.find(x => !FICHIERS_COPIE[x.type]);
    if (mauvais) { msg.textContent = `« ${mauvais.name} » n'est ni une photo JPEG ou PNG, ni un PDF.`; return; }
    bouton.disabled = true;
    const arreter = t => { bouton.disabled = false; msg.textContent = t; };
    const prets = [], chemins = [];
    for (const [i, x] of fichiers.entries()) {
      msg.textContent = `Préparation du fichier ${i + 1} sur ${fichiers.length}…`;
      const cle = `${x.name}|${x.size}|${x.lastModified}`;
      const pret = copieEnvoyee.has(cle) ? null : await allegerPhoto(x);
      if (pret && pret.size > COPIE_FICHIER_MAX) return arreter(`« ${x.name} » pèse ${poidsMo(pret.size)}, pour 10 Mo au plus. Envoyez plutôt des photos, une par page.`);
      prets.push([cle, pret]);
    }
    const total = prets.reduce((s, [, p]) => s + (p ? p.size : 0), 0);
    if (total > COPIE_TOTAL_MAX) return arreter(`Vos fichiers pèsent ${poidsMo(total)} en tout, pour 50 Mo au plus. Envoyez plutôt des photos, une par page.`);
    for (const [i, [cle, x]] of prets.entries()) {
      if (x) {
        msg.textContent = `Envoi du fichier ${i + 1} sur ${prets.length}…`;
        const chemin = `copies/${etat.uid}/${Date.now()}-${i + 1}.${FICHIERS_COPIE[x.type]}`;
        const { error } = await client.storage.from("exclusif").upload(chemin, x, { contentType: x.type, upsert: false });
        if (error) return arreter(/row-level security/i.test(error.message || "")
          ? "Envoi refusé. Vous avez atteint la limite de 16 fichiers et 50 Mo sur 30 jours, ou votre accès à la correction n'est plus ouvert. Écrivez-nous sur WhatsApp."
          : "Envoi impossible. " + messageErreur(error) + " Les fichiers déjà envoyés sont gardés.");
        copieEnvoyee.set(cle, chemin);
      }
      chemins.push(copieEnvoyee.get(cle));
    }
    msg.textContent = "Enregistrement…";
    const { error } = await client.rpc("deposer_copie_vip", { p_epreuve: f.epreuve.value, p_sujet: sujet, p_texte: texte || null, p_fichiers: chemins });
    bouton.disabled = false;
    if (error) { msg.textContent = messageErreur(error); return; }
    copieEnvoyee.clear();
    toast("Copie déposée. Un correcteur va la corriger.");
    await chargerCopies();
    const z = $("#eaCopie", racine); if (z) z.outerHTML = copiesHTML();
  }
  async function chargerCopies() {
    if (!etat.copies) { mesCopies = []; return; }
    const { data } = await client.from("copies_vip").select("*").eq("user_id", etat.uid).order("cree_le", { ascending: false });
    mesCopies = data || [];
  }

  async function envoyerDemande(f) {
    const msg = $(".ea-msg", f), bouton = $("button[type=submit]", f);
    const formule = f.formule.value, moyen = f.moyen.value, reference = f.reference.value.trim();
    if (reference.replace(/[^A-Za-z0-9]/g, "").length < 4) { msg.textContent = "Indiquez la référence complète de votre paiement."; f.reference.focus(); return; }
    bouton.disabled = true; msg.textContent = "";
    const { error } = await client.rpc("demander_activation_vip", { p_formule: formule.replace(/^vip-/, ""), p_moyen: moyen, p_reference: reference, p_montant: prixDe(formule), p_vip: /^vip-/.test(formule) });
    bouton.disabled = false;
    if (error) { msg.textContent = messageErreur(error); return; }
    toast("Demande envoyée. Nous vérifions votre paiement.");
    afficher();
  }

  // Le renouvellement en ligne s'affiche dix jours avant la fin, quand part l'e-mail de renouvellement
  const JOURS_RENOUVELLEMENT = 10;
  function statutHTML() {
    const { profil, abo, email } = etat;
    const msg = (debut) => `Bonjour Les Cours Sésame & SAJ,\n\n${debut}\n👤 ${profil.prenom} ${profil.nom}\n📧 ${email}\n📞 ${profil.telephone}\n\nRéférence de mon paiement Mobile Money : `;
    const essai = etat.essai || {};
    if (abo.actif && essai.en_cours) {
      return `<div class="ea-statut ea-statut-ok">
          <div><span class="eyebrow">Essai gratuit</span>
          <h3>Votre essai gratuit est ouvert jusqu'au ${dateFr(abo.fin)} au soir.</h3>
          <p>Vous lisez les sujets corrigés, les fiches de révision, les QCM, les textes officiels et la jurisprudence. L'espace VIP, les corrigés des concours blancs et le téléchargement de pages sont réservés aux abonnés.</p></div>
        </div>${tarifsAbo().length ? `<div class="ea-statut ea-statut-attente ea-renouvellement"><span class="eyebrow">Continuer après l'essai</span>${paiementHTML(true)}</div>` : ""}`;
    }
    if (abo.actif) {
      const j = joursJusqua(abo.fin);
      return `<div class="ea-statut ea-statut-ok">
          <div><span class="eyebrow">Abonnement actif</span>
          <h3>Votre accès est ouvert jusqu'au ${dateFr(abo.fin)}.</h3>
          ${j <= JOURS_RENOUVELLEMENT ? `<p>${j <= 0 ? "C'est le dernier jour." : `Plus que ${j} jour${j > 1 ? "s" : ""}.`} Pensez à renouveler votre abonnement pour garder l'accès.</p>` : ""}
          ${etat.vip ? `<p><b>Espace VIP ouvert</b> : ouvrages complets et vidéos réservées compris.</p>` : etat.ouvrages ? `<p>Votre abonnement, pris avant l'ouverture de l'espace VIP, comprend les ouvrages complets jusqu'à son terme. Pour les garder ensuite, choisissez une formule VIP.</p>` : etat.ouvragesPart || etat.copies ? `<p><b>Accès offert par Les Cours Sésame et SAJ</b> : ${[etat.ouvragesPart ? "les ouvrages complets, sauf ceux réservés à l'espace VIP" : "", etat.copies ? "la copie corrigée et notée du mois" : ""].filter(Boolean).join(", et ")}. Les autres avantages de l'espace VIP restent réservés aux formules VIP.</p>` : `<p>Votre abonnement donne accès à tous les contenus, sauf l'espace VIP (ouvrages complets et vidéos réservées).</p>`}</div>
          ${j <= JOURS_RENOUVELLEMENT ? `<a class="btn btn-wa" href="${lienWa(WA_NUM, msg("Je souhaite renouveler mon abonnement à l'espace abonnés."))}" target="_blank" rel="noopener">${icone("i-wa")}Renouveler sur WhatsApp</a>` : ""}
        </div>${j <= JOURS_RENOUVELLEMENT && tarifsAbo().length ? `<div class="ea-statut ea-statut-attente ea-renouvellement"><span class="eyebrow">Renouveler en ligne</span>${paiementHTML(true)}</div>` : ""}`;
    }
    if (etat.suspendu) {
      const reste = abo.fin ? Math.max(0, Math.round((versDate(abo.fin) - versDate(etat.suspendu)) / 864e5) + 1) : 0;
      return `<div class="ea-statut ea-statut-attente">
          <span class="eyebrow">Abonnement suspendu</span>
          <h3>Votre abonnement est suspendu depuis le ${dateFr(etat.suspendu)}.</h3>
          <p>L'accès aux contenus est fermé pendant la suspension.${reste ? ` Vos ${reste} jour${reste > 1 ? "s" : ""} d'abonnement restant${reste > 1 ? "s" : ""} sont conservé${reste > 1 ? "s" : ""} : ils reprendront le jour de la réactivation.` : ""}</p>
          <a class="btn btn-wa" href="${lienWa(WA_NUM, msg("Mon abonnement à l'espace abonnés est suspendu. Je souhaite en savoir plus.").replace(/\n\nRéférence de mon paiement Mobile Money : $/, ""))}" target="_blank" rel="noopener">${icone("i-wa")}Nous écrire sur WhatsApp</a>
        </div>`;
    }
    const tarifs = typeof TARIFS_ABONNEMENT !== "undefined" ? TARIFS_ABONNEMENT : [];
    const dureeEssai = essai.jours > 1 ? `${essai.jours} jours` : "24 heures";
    const offreEssai = essai.disponible ? `<div class="ea-statut ea-statut-ok ea-essai">
          <div><span class="eyebrow">Essai gratuit</span>
          <h3>Essayez l'espace abonnés pendant ${dureeEssai}, sans payer.</h3>
          <p>Sujets corrigés, fiches de révision, QCM, textes officiels et jurisprudence s'ouvrent tout de suite. L'espace VIP et les corrigés des concours blancs restent réservés aux abonnés.</p>
          <p class="ea-msg" id="eaEssaiMsg" role="alert"></p></div>
          <button class="btn btn-gold" type="button" id="eaEssai">Commencer l'essai gratuit</button>
        </div>` : "";
    return `${offreEssai}<div class="ea-statut ea-statut-attente">
        <span class="eyebrow">${essai.termine ? "Essai terminé" : abo.deja_abonne ? "Abonnement terminé" : essai.disponible ? "Ou abonnez-vous tout de suite" : "Activation en attente"}</span>
        <h3>${essai.termine ? `Votre essai gratuit a pris fin le ${dateFr(abo.fin)}. Pour continuer, choisissez une formule.` : abo.deja_abonne ? `Votre abonnement a pris fin le ${dateFr(abo.fin)}.` : `Bienvenue, ${esc(profil.prenom)}. Votre compte est prêt.`}</h3>
        ${tarifs.length ? `<p class="ea-tarifs">${tarifs.map(t => `<span><b>${esc(t.prix)} FCFA</b> ${esc(t.duree)}</span>`).join("")}</p>
        ${tarifsVip().length ? `<p class="ea-tarifs ea-tarifs-vip"><span class="ea-vip-marque">VIP</span>${tarifsVip().filter(t => ["vip-j1", "vip-j7", "vip-m1", "vip-m12"].includes(t.cle)).map(t => `<span><b>${esc(t.prix)} FCFA</b> ${esc(t.duree)}</span>`).join("")}</p>` : ""}
        <p class="ea-aide">Toutes les formules donnent accès aux sujets corrigés, aux fiches de révision, aux QCM, aux textes officiels et à la jurisprudence. Les formules VIP ouvrent aussi l'espace VIP : nos ouvrages complets et nos vidéos réservées.</p>` : ""}
        ${tarifsAbo().length ? paiementHTML(false) : `<ol class="ea-etapes">
          <li>Réglez ${abo.deja_abonne ? "votre renouvellement" : "votre abonnement"} par Mobile Money : Orange Money, MTN MoMo, Wave ou Moov Money. Nous vous indiquons le tarif sur WhatsApp.</li>
          <li>Envoyez-nous le message ci-dessous sur WhatsApp, avec la référence de votre paiement.</li>
          <li>Votre accès s'ouvre dès réception du paiement : rechargez alors cette page.</li>
        </ol>`}
        <p class="ea-aide ea-wa-secours">${tarifsAbo().length ? "Une question sur le paiement ? " : ""}<a class="btn ${tarifsAbo().length ? "btn-ghost btn-sm" : "btn-wa"}" href="${lienWa(WA_NUM, msg(abo.deja_abonne ? "Je souhaite renouveler mon abonnement à l'espace abonnés." : "Je souhaite activer mon abonnement à l'espace abonnés."))}" target="_blank" rel="noopener">${icone("i-wa")}${tarifsAbo().length ? "Écrire sur WhatsApp" : abo.deja_abonne ? "Renouveler sur WhatsApp" : "Activer sur WhatsApp"}</a></p>
      </div>`;
  }

  function compteHTML(dansOnglet) {
    const { profil, email, admin } = etat;
    return `<div class="ea-compte${dansOnglet ? " ea-compte-onglet" : ""}">
        <span>Connecté : <b>${esc(profil.prenom)} ${esc(profil.nom)}</b> · ${esc(email)}</span>
        <div class="ea-compte-actions">
          ${admin ? `<a class="btn btn-gold btn-sm" href="${ROOT}espace-abonnes/admin/">Administration</a>` : ""}
          <button class="btn btn-ghost btn-sm" type="button" id="eaInstaller"${invitationInstall ? "" : " hidden"}>Installer l'application</button>
          <button class="btn btn-ghost btn-sm" type="button" id="eaMonCompte" aria-expanded="${dansOnglet ? "true" : "false"}" aria-controls="eaPanneau"${dansOnglet ? " hidden" : ""}>Mon compte</button>
          <button class="btn btn-ghost btn-sm" type="button" id="eaSortir">Se déconnecter</button>
        </div>
      </div>
      <div class="ea-panneau" id="eaPanneau"${dansOnglet ? "" : " hidden"}>
        <form class="form ea-form" id="eaConcoursForm" novalidate>
          <div class="field full"><label for="mConcours">Concours préparé</label><select id="mConcours">${profil.concours ? "" : `<option value="">Choisir…</option>`}${[...CONC.map(c => [c.id, c.court]), ["autre", "Autre concours"]].map(([v, l]) => `<option value="${v}"${profil.concours === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
          <p class="ea-msg" role="alert"></p>
          <button class="btn btn-ghost btn-sm" type="submit">Enregistrer le concours</button>
        </form>
        <form class="form ea-form" id="eaTel" novalidate>
          <div class="field full"><label for="mTel">Téléphone WhatsApp</label><input id="mTel" type="tel" inputmode="tel" value="${esc(profil.telephone)}" required></div>
          <p class="ea-msg" role="alert"></p>
          <button class="btn btn-ghost btn-sm" type="submit">Enregistrer le numéro</button>
        </form>
        <form class="form ea-form" id="eaMdp" novalidate>
          <div class="field full"><label for="mMdp">Nouveau mot de passe (8 caractères au moins)</label><input id="mMdp" type="password" autocomplete="new-password" minlength="8" required></div>
          <p class="ea-msg" role="alert"></p>
          <button class="btn btn-ghost btn-sm" type="submit">Changer le mot de passe</button>
        </form>
        <form class="form ea-form" id="eaEmails" novalidate>
          <label class="ea-accord full"><input type="checkbox" name="nouveautes"${profil.emails_nouveautes === false ? "" : " checked"}><span>Recevoir par e-mail l'annonce des nouveaux contenus (un e-mail le jeudi, seulement s'il y a des nouveautés dans la semaine) et un rappel si vous ne passez pas pendant quelques jours (une fois par semaine au plus)</span></label>
          <p class="ea-msg" role="alert"></p>
        </form>
        ${dansOnglet && !admin ? suppressionHTML() : ""}
      </div>`;
  }
  // Suppression du compte à la demande de l'abonné : la demande est enregistrée (demander_suppression_compte), puis
  // exécutée par l'administrateur au plus tard 30 jours après, comme l'annonce la politique de confidentialité
  function suppressionHTML() {
    const s = etat.suppression;
    if (s) {
      const limite = new Date(new Date(s.cree_le).getTime() + 30 * 864e5).toISOString().slice(0, 10);
      return `<section class="ea-suppression" id="eaSuppression">
          <h4>Suppression du compte demandée</h4>
          <p>Votre demande du ${dateFr(String(s.cree_le).slice(0, 10))} est enregistrée. Votre compte et les informations qui s'y rattachent seront effacés au plus tard le ${dateFr(limite)}. Jusque-là, vous pouvez changer d'avis.</p>
          <button class="btn btn-ghost btn-sm" type="button" data-suppression="annuler">Annuler ma demande</button>
        </section>`;
    }
    return `<details class="ea-suppression" id="eaSuppression">
        <summary>Supprimer mon compte</summary>
        <p>La suppression efface votre compte, votre profil, votre progression, vos lectures et vos copies. Elle met fin à l'accès à l'espace abonnés ; un abonnement en cours n'est pas remboursé (conditions de vente). Seuls les montants et les dates de vos paiements sont gardés pour notre comptabilité, sans votre nom ni vos coordonnées.</p>
        <p>Votre demande est traitée au plus tard dans les 30 jours. Voir notre <a href="${ROOT}mentions-legales/#confidentialite">politique de confidentialité</a>.</p>
        <form class="form ea-form" id="eaSuppressionForm" novalidate>
          <div class="field full"><label for="mSupMotif">Motif (facultatif)</label><textarea id="mSupMotif" rows="2" maxlength="500"></textarea></div>
          <p class="ea-msg" role="alert"></p>
          <button class="btn btn-ghost btn-sm ea-danger" type="submit">Demander la suppression de mon compte</button>
        </form>
      </details>`;
  }

  let contenus = [], filtre = "tous";
  // Rubriques de la bibliothèque, d'après la matière saisie (« Ouvrage · … », « Fiches · … », « Corrigé · … », « Plans · … ») ou le type
  const RUBRIQUES = { ouvrages: "Ouvrages complets", fiches: "Fiches de révision", corriges: "Sujets corrigés", plans: "Banque de plans", qcm: "QCM", videos: "Vidéos", textes: "Textes officiels", jurisprudence: "Jurisprudence", autres: "Autres contenus" };
  const rubrique = c => /^\s*Texte officiel/i.test(c.matiere || "") ? "textes" : /^\s*Jurisprudence/i.test(c.matiere || "") ? "jurisprudence" : /^Ouvrage/i.test(c.matiere || "") ? "ouvrages" : lireQcm(c) ? "qcm" : /^Fiches/i.test(c.matiere || "") ? "fiches" : /^Corrigé/i.test(c.matiere || "") ? "corriges" : /^Plans?\b/i.test(c.matiere || "") ? "plans" : c.type === "video" ? "videos" : "autres";
  const sansAccents = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Espace VIP : ouvrages complets et vidéos. Affichés avec un cadenas sans accès (abonnement normal)
  // Ouvrages que l'accès particulier n'ouvre pas, réservés au VIP : Codes commentés (ouvrages VVIP), Annales, 1200 dissertations
  // corrigées, 2000 articles commentés, Guide méthodologique magistrature (même règle que la base, fonction ouvrage_reserve_vip)
  const reserveVip = c => /\bVVIP\b/.test(c.titre || "") || /\bannales\b/i.test(c.titre || "") || /\bannales\b/i.test(c.matiere || "")
    || /1200 dissertations corrigées|2000 articles commentés|^Guide méthodologique magistrature/i.test(c.titre || "");
  const verrouOuvrage = c => !etat.ouvrages && !etat.associe && rubrique(c) === "ouvrages" && !(etat.ouvragesPart && !reserveVip(c));
  // Vidéos du jour (video_ouverte) : ouvertes à tout abonné en cours, VIP ou non
  const videoVip = c => c.type === "video" && !c.video_ouverte;
  const verrouVideo = c => !etat.videos && !etat.associe && videoVip(c);
  // Document réservé à l'espace VIP (contenus.vip) : seule une période VIP l'ouvre
  const verrouDocVip = c => !!c.vip && !etat.vip && !etat.associe;
  const verrouille = c => verrouOuvrage(c) || verrouVideo(c) || verrouDocVip(c);
  const estVip = c => !!c.vip || rubrique(c) === "ouvrages" || videoVip(c);
  // Ouvrage VVIP (titre « …, ouvrage VVIP ») : badge doré en plus de la marque VIP
  const estVvip = c => rubrique(c) === "ouvrages" && /\bVVIP\b/.test(c.titre || "");
  const noteVerrou = () => "Espace VIP";
  const msgFormule = () => `Bonjour Les Cours Sésame & SAJ,\n\nJe souhaite passer à l'abonnement VIP (ouvrages complets et vidéos réservées).\n👤 ${etat.profil.prenom} ${etat.profil.nom}\n📧 ${etat.email}\n📞 ${etat.profil.telephone}\n\nRéférence de mon paiement Mobile Money : `;
  // Bibliothèque centrée sur le concours de l'abonné : par défaut, les contenus de son concours et les contenus
  // communs à tous les concours ; un bouton montre tout. Favoris, pastille « Nouveau » et reprise de la lecture
  // sont mémorisés sur cet appareil (un compte ne s'utilise que sur un appareil à la fois).
  // Lien direct vers une rubrique de la bibliothèque : espace-abonnes/#ouvrages, #fiches, #videos, #plans… Retenu pendant la connexion
  const rubriqueLien = () => { const h = location.hash.slice(1); return Object.prototype.hasOwnProperty.call(RUBRIQUES, h) ? h : null; };
  let rubriqueDemandee = rubriqueLien();
  function ouvrirRubriqueDemandee() {
    const z = $(".ea-biblio", racine);
    if (!rubriqueDemandee || !etat.session || !z) return;
    filtre = rubriqueDemandee; rubriqueDemandee = null;
    portee = "tous"; recherche = ""; nbAffiches = TRANCHE;
    z.outerHTML = bibliothequeHTML();
    if ($(".ea-nav", racine)) montrerVue("bibliotheque");
    setTimeout(() => { const b = $(".ea-biblio", racine); if (b) b.scrollIntoView({ block: "start" }); }, 60);
  }
  let portee = null; // "moi" ou "tous" ; null : choix automatique
  // Recherche : dès qu'un mot est saisi, elle porte sur toute la bibliothèque, toutes rubriques et tous concours
  let recherche = "";
  const texteCarte = c => sansAccents([c.titre, c.description, c.matiere, (c.concours || []).map(nomConcours).join(" ")].join(" "));
  const motsRecherche = () => sansAccents(recherche).split(/\s+/).filter(Boolean);
  const monConcours = () => { const id = etat.profil && etat.profil.concours; return CONC.some(c => c.id === id) ? id : null; };
  const pourMoi = c => !(c.concours && c.concours.length) || c.concours.includes(monConcours());
  const porteeActive = () => !monConcours() ? "tous" : portee || (contenus.some(pourMoi) ? "moi" : "tous");
  const cleAbonne = nom => `ea-${nom}-${etat.uid}`;
  let vuAvant = null; // date de la visite précédente sur cet appareil (contenus « Nouveau »)
  // Avant-première VIP (contenus.avant_premiere) : la base ne livre le contenu qu'aux VIP pendant ses sept premiers jours
  const enAvantPremiere = c => !!c.avant_premiere && Date.now() - new Date(c.publie_le) < 7 * 864e5;
  const estNouveau = c => !!vuAvant && !!c.publie_le && new Date(c.publie_le) > vuAvant && new Date(c.publie_le) <= new Date();
  const listeFavoris = () => lu(cleAbonne("favoris"), []);
  const crochetFavoris = {
    est: id => listeFavoris().includes(id),
    basculer: id => {
      const l = listeFavoris(), i = l.indexOf(id);
      if (i >= 0) l.splice(i, 1); else l.unshift(id);
      ecrit(cleAbonne("favoris"), l.slice(0, 300));
      toast(i >= 0 ? "Retiré de vos favoris." : "Ajouté à vos favoris.");
      const b = $(".ea-biblio", racine); if (b) b.outerHTML = bibliothequeHTML();
    }
  };
  // Bibliothèque affichée par tranches de 24 fiches (bouton « Afficher plus »), remise à 24 à chaque filtre ou recherche
  const TRANCHE = 24;
  let nbAffiches = TRANCHE;
  function bibliothequeHTML() {
    if (!contenus.length) return `<div class="ea-biblio"><p class="ea-vide">Les premiers contenus exclusifs arrivent très bientôt. Revenez nous voir.</p></div>`;
    const moi = porteeActive() === "moi", base = moi ? contenus.filter(pourMoi) : contenus;
    const favs = new Set(listeFavoris()), nbFavs = base.filter(c => favs.has(c.id)).length;
    const rubs = Object.keys(RUBRIQUES).filter(r => base.some(c => rubrique(c) === r));
    const nbVip = base.filter(estVip).length;
    if (filtre !== "tous" && !(filtre === "favoris" ? nbFavs : filtre === "vip" ? nbVip : rubs.includes(filtre))) filtre = "tous";
    const mots = motsRecherche();
    const liste = mots.length ? contenus.filter(c => mots.every(m => texteCarte(c).includes(m)))
      : filtre === "tous" ? base : filtre === "favoris" ? base.filter(c => favs.has(c.id)) : filtre === "vip" ? base.filter(estVip) : base.filter(c => rubrique(c) === filtre);
    const chips = [["tous", "Tous", base.length], ...(nbVip ? [["vip", "Espace VIP", nbVip]] : []), ...(nbFavs ? [["favoris", "★ Mes favoris", nbFavs]] : []), ...rubs.map(r => [r, RUBRIQUES[r], base.filter(c => rubrique(c) === r).length])];
    const nomMoi = monConcours() ? nomConcours(monConcours()) : "";
    return `<div class="ea-biblio">
        <div class="ea-biblio-tete"><h3>Vos contenus exclusifs</h3>
          ${monConcours() ? `<div class="ea-portee" role="group" aria-label="Concours">
            <button type="button" data-portee="moi" aria-pressed="${moi}">${esc(nomMoi)}<span class="n">${contenus.filter(pourMoi).length}</span></button>
            <button type="button" data-portee="tous" aria-pressed="${!moi}">Tous les concours<span class="n">${contenus.length}</span></button>
          </div>` : ""}
          ${chips.length > 2 ? `<div class="chips" role="group" aria-label="Filtrer par rubrique">${chips.map(([v, l, n]) => `<button class="chip${v === "vip" ? " chip-vip" : ""}" type="button" data-filtre="${v}" aria-pressed="${filtre === v}">${l}<span class="n">${n}</span></button>`).join("")}</div>` : ""}
          <label class="ea-cherche"><span class="sr-only">Rechercher dans toute la bibliothèque</span><input type="search" id="eaCherche" value="${esc(recherche)}" placeholder="Rechercher : garde à vue, fiche n° 23, SOG, OHADA…" autocomplete="off"></label>
        </div>
        ${mots.length ? `<p class="ea-cherche-bilan" role="status">${liste.length ? `${liste.length} résultat${liste.length > 1 ? "s" : ""} dans toute la bibliothèque, tous concours confondus.` : "Aucun contenu ne correspond à cette recherche."}${["textes", "jurisprudence"].some(r => contenus.some(c => rubrique(c) === r)) ? ` ${etat.associe && !etat.abo.actif ? "Pour chercher dans le texte même des lois, ouvrez la rubrique Textes officiels." : "Pour chercher dans le texte même des lois et des décisions, ouvrez la rubrique Textes officiels ou Jurisprudence."}` : ""}</p>`
          : ["textes", "jurisprudence"].includes(filtre) ? rechercheTextesHTML() : ""}
        <div class="ea-grille">${liste.slice(0, nbAffiches).map(c => `<button class="ea-carte${verrouille(c) ? " ea-carte-verrou" : ""}" type="button" data-id="${c.id}">
            <span class="ea-carte-marques">${estVip(c) ? `<span class="ea-vip-marque">VIP</span>` : ""}${estVvip(c) ? `<span class="ea-vvip-marque">Ouvrage VVIP</span>` : ""}${enAvantPremiere(c) ? `<span class="ea-avant">Avant-première VIP</span>` : ""}<span class="ea-type ea-type-${c.type}">${typeAffiche(c).nom}</span>${estNouveau(c) ? `<span class="ea-nouveau">Nouveau</span>` : ""}${favs.has(c.id) ? `<span class="ea-fav" aria-label="Favori">★</span>` : ""}</span>
            <b>${esc(c.titre)}</b>
            ${c.description ? `<span class="ea-carte-desc">${esc(c.description)}</span>` : ""}
            <small>${[c.matiere ? esc(c.matiere) : "", (c.concours || []).map(nomConcours).join(", "), dateFr(c.publie_le)].filter(Boolean).join(" · ")}</small>
            <span class="ea-carte-go">${verrouille(c) ? icone("i-lock") + noteVerrou(c) : typeAffiche(c).action + icone("i-arrow")}</span>
          </button>`).join("")}</div>
        ${liste.length > nbAffiches ? `<p class="ea-plus"><button class="btn btn-ghost" type="button" data-plus>Afficher ${Math.min(TRANCHE, liste.length - nbAffiches)} de plus</button><small>${nbAffiches} sur ${liste.length}</small></p>` : ""}
      </div>`;
  }
  // « Reprendre ma lecture » : dernier document ou fiche ouvert sur cet appareil, à la dernière page lue
  const lireReprise = () => { const r = lu(cleAbonne("reprise"), null); const c = r && contenus.find(x => x.id === r.id); return c && !verrouille(c) ? { c, page: Math.max(1, Number(r.page) || 1) } : null; };
  // Dates importantes (administrateur seulement) : épinglées en tête de l'espace, avec le nombre de jours restants.
  // Dates fixes (table echeances, que l'on complète ici) et dates calculées par la base (fin des publications Facebook et
  // TikTok, des vidéos du jour, connexion TikTok, concours blancs, fins d'abonnements). E-mail une semaine avant (fonction echeances).
  async function datesHTML() {
    if (!etat.admin) return "";
    const { data, error } = await client.rpc("admin_echeances");
    if (error) return "";
    const jours = d => Math.round((new Date(d + "T00:00:00Z") - new Date(auj() + "T00:00:00Z")) / 86400000);
    const reste = n => n < 0 ? "passée" : n === 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} jours`;
    return `<section class="ea-dates" id="eaDates" aria-label="Dates importantes">
        <div class="ea-jour-tete"><span class="eyebrow">Dates importantes</span><span class="ea-aide">Rappel par e-mail une semaine avant chaque date</span></div>
        <ul class="ea-dates-liste">${(data || []).map(e => { const n = jours(e.date_echeance); return `<li class="${n <= 7 ? "ea-date-proche" : n <= 30 ? "ea-date-bientot" : ""}">
          <span class="ea-date-quand"><b>${dateFr(e.date_echeance)}</b><small>${reste(n)}</small></span>
          <span class="ea-date-quoi"><b>${esc(e.titre)}</b>${e.detail ? `<small>${esc(e.detail)}</small>` : ""}</span>
          ${e.manuelle ? `<button class="btn btn-ghost btn-sm" type="button" data-date-suppr="${e.id}" aria-label="Retirer cette date">Retirer</button>` : ""}</li>`; }).join("")}</ul>
        <details class="ea-dates-ajout"><summary>Ajouter une date</summary>
          <form id="eaDateForm" class="ea-dates-form">
            <label>Objet<input name="titre" required maxlength="160" placeholder="Ex. : renouvellement de l'abonnement Brevo"></label>
            <label>Date<input name="date" type="date" required></label>
            <label>Précision (facultatif)<input name="detail" maxlength="600"></label>
            <button class="btn btn-navy btn-sm" type="submit">Enregistrer</button>
          </form>
        </details>
      </section>`;
  }
  async function majDates() { const z = $("#eaDates"); if (z) z.outerHTML = await datesHTML(); }
  // Programme du jour : la dernière vidéo du jour sortie (ouverte à tout abonné), le QCM du jour (page publique,
  // même question que la vidéo TikTok) et la révision du jour, avec la série de jours de révision
  function jourHTML() {
    const v = contenus.filter(c => c.type === "video" && c.video_ouverte).sort((a, b) => a.publie_le < b.publie_le ? 1 : -1)[0];
    if (!v) return "";
    const s = stats || { serie: 0 }, n = seance(null).length, racineSite = document.body.dataset.root || "../";
    return `<section class="ea-jour" id="eaJour" aria-label="Programme du jour">
        <div class="ea-jour-tete"><span class="eyebrow">Programme du jour</span>${s.serie ? `<span class="ea-jour-serie">${s.serie} jour${s.serie > 1 ? "s" : ""} de révision d'affilée</span>` : ""}</div>
        <div class="ea-jour-grille">
          <button class="ea-carte ea-jour-carte" type="button" data-id="${v.id}"><span class="ea-carte-marques"><span class="ea-type ea-type-video">Vidéo du jour</span>${estNouveau(v) ? `<span class="ea-nouveau">Nouveau</span>` : ""}</span><b>${esc(v.titre)}</b><small>${[esc(v.matiere || ""), dateFr(v.publie_le)].filter(Boolean).join(" · ")}</small><span class="ea-carte-go">Regarder${icone("i-arrow")}</span></button>
          <a class="ea-carte ea-jour-carte" href="${racineSite}qcm-du-jour/"><span class="ea-carte-marques"><span class="ea-type">QCM du jour</span></span><b>La question de concours du jour</b><small>Corrigée et expliquée, à 19 h</small><span class="ea-carte-go">Répondre${icone("i-arrow")}</span></a>
          <button class="ea-carte ea-jour-carte" type="button" data-outil="revision"><span class="ea-carte-marques"><span class="ea-type">Révision du jour</span></span><b>${n ? `${n} question${n > 1 ? "s" : ""} à revoir aujourd'hui` : "Vos questions du jour"}</b><small>Tirées de vos QCM et des fiches</small><span class="ea-carte-go">Réviser${icone("i-arrow")}</span></button>
        </div>
      </section>`;
  }
  function repriseHTML() {
    const r = lireReprise();
    if (!r) return "";
    return `<button class="ea-reprise" type="button" data-reprise="1">
        <span class="eyebrow">Reprendre ma lecture</span>
        <b>${esc(r.c.titre)}</b>
        <span>${r.c.type === "pdf" && r.page > 1 ? `Page ${r.page}` : typeAffiche(r.c).nom}</span>
      </button>`;
  }

  // Recherche dans le texte des textes officiels et de la jurisprudence (fonction rechercher_textes de la base) :
  // un extrait par page trouvée, puis ouverture du document à cette page
  let rechercheT = "", resultatsT = null;
  const extraitHTML = t => esc(t).replace(/\[\[/g, "<mark>").replace(/\]\]/g, "</mark>");
  function resultatsTextesHTML() {
    if (resultatsT === null) return "";
    if (!resultatsT.length) return `<p class="ea-vide">Aucun passage trouvé. Essayez un autre mot, ou le numéro d'article seul (par exemple « article 461 »).</p>`;
    return `<ol class="ea-textes-res">${resultatsT.map((r, i) => `<li><button type="button" data-texte-res="${i}"><b>${esc(r.titre)}</b><small>Page ${r.page}</small><span>${extraitHTML(r.extrait)}</span></button></li>`).join("")}</ol>`;
  }
  const rechercheTextesHTML = () => `<form class="ea-textes-cherche" id="eaTextesForm" role="search">
      <label for="eaTextesQ">Rechercher dans le texte des ${etat.associe && !etat.abo.actif ? "textes officiels" : "lois et des décisions"}</label>
      <div><input type="search" id="eaTextesQ" value="${esc(rechercheT)}" placeholder="Ex. : détention préventive, article 461, prescription" autocomplete="off"><button class="btn btn-navy btn-sm" type="submit">Chercher</button></div>
      <div id="eaTextesRes" aria-live="polite">${resultatsTextesHTML()}</div>
    </form>`;
  async function chercherTextes(q) {
    rechercheT = q.trim();
    const zone = $("#eaTextesRes");
    if (!rechercheT) { resultatsT = null; if (zone) zone.innerHTML = ""; return; }
    if (zone) zone.innerHTML = `<p class="ea-attente">Recherche…</p>`;
    const { data, error } = await client.rpc("rechercher_textes", { p_texte: rechercheT });
    resultatsT = error ? [] : data || [];
    if (zone) zone.innerHTML = error ? `<p class="ea-erreur">${esc(messageErreur(error))}</p>` : resultatsTextesHTML();
  }

  // Annonces en cours, publiées depuis l'administration (lisibles par tout compte connecté)
  async function annoncesHTML() {
    const { data, error } = await client.from("annonces").select("id, texte, lien").order("debut", { ascending: false });
    if (error || !data || !data.length) return "";
    return `<div class="ea-annonces" role="status">${data.map(a => `<p>${icone("i-book")}<span>${esc(a.texte)}${a.lien && lienSur(a.lien) ? ` <a href="${esc(a.lien)}" target="_blank" rel="noopener noreferrer">En savoir plus</a>` : ""}</span></p>`).join("")}</div>`;
  }

  /* ---------- Agent de révision ---------- */
  // Rédaction intégrale ou correction notée sur 20 d'un cas pratique, d'une dissertation ou d'un commentaire d'article,
  // par la fonction Supabase « agent-revision », à partir des ouvrages de l'espace abonnés et de la méthode de l'éditeur.
  // Réservé à l'abonnement VIP, dans la limite d'un quota. Pendant la rédaction, seule la progression
  // s'affiche ; la réponse s'ouvre ensuite dans la visionneuse protégée (filigrane, voile, copie bloquée).
  const EXERCICES = { cas_pratique: "Cas pratique", dissertation: "Dissertation juridique", commentaire: "Commentaire d'article" };
  const MATIERES_AGENT = ["Droit civil", "Droit pénal", "Procédure pénale", "Droit administratif", "Droit commercial OHADA", "Organisation judiciaire", "Droits de l'enfant"];
  let agent = null, echanges = [], agentOuvert = false, agentEnCours = false;
  const noteFr = n => String(Math.round(Number(n) * 2) / 2).replace(".", ",");
  async function chargerAgent() {
    const [a, h] = await Promise.all([
      client.rpc("mon_agent"),
      client.from("agent_echanges").select("id, exercice, mode, matiere, sujet, reponse, note, sources, cree_le").eq("user_id", etat.uid).eq("statut", "termine").order("cree_le", { ascending: false }).limit(10)
    ]);
    agent = a.error ? null : (a.data && a.data[0]) || null;
    echanges = h.error ? [] : h.data;
  }
  const titreEchange = e => `${EXERCICES[e.exercice] || "Exercice"}, ${e.mode === "correction" ? "correction de votre copie" : "corrigé rédigé"}`;
  function agentHTML() {
    if (!agent || (!agent.actif && !etat.admin)) return "";
    const reste = Math.max(0, Math.min(agent.quota_jour - agent.utilises_jour, agent.quota_mois - agent.utilises_mois));
    const formulaire = `<form class="form ea-form ea-agent-form" id="eaAgentForm" novalidate>
        <div class="field"><label for="aExercice">Exercice</label><select id="aExercice" name="exercice">${Object.entries(EXERCICES).map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></div>
        <div class="field"><label for="aMatiere">Matière (facultatif)</label><input id="aMatiere" name="matiere" list="aMatieres" maxlength="80"><datalist id="aMatieres">${MATIERES_AGENT.map(m => `<option value="${esc(m)}">`).join("")}</datalist></div>
        <fieldset class="full ea-agent-mode"><legend>Votre demande</legend>
          <label><input type="radio" name="mode" value="redaction" checked> Rédiger le corrigé intégral</label>
          <label><input type="radio" name="mode" value="correction"> Corriger ma copie et la noter sur 20</label>
        </fieldset>
        <div class="field full"><label for="aSujet">Sujet</label><textarea id="aSujet" name="sujet" rows="6" maxlength="12000" placeholder="Collez l'énoncé complet : les faits et les questions du cas pratique, le sujet de dissertation, ou l'article à commenter avec son texte."></textarea></div>
        <div class="field full" id="aCopieChamp" hidden><label for="aCopie">Votre copie</label><textarea id="aCopie" name="copie" rows="12" maxlength="40000" placeholder="Collez votre copie complète, telle que vous l'avez rédigée."></textarea></div>
        <p class="ea-aide full">${etat.admin ? "Administrateur, sans limite de demandes." : `${reste} demande${reste > 1 ? "s" : ""} possible${reste > 1 ? "s" : ""} aujourd'hui (${agent.quota_jour} par jour, ${agent.quota_mois} par mois).`} N'écrivez aucun renseignement personnel dans le sujet ni dans la copie : ils sont transmis au service d'intelligence artificielle qui rédige la réponse. L'agent est une aide à la révision ; sa note est indicative.</p>
        <p class="ea-msg full" role="alert"></p>
        <button class="btn btn-gold" type="submit"${!etat.admin && !reste ? " disabled" : ""}>Lancer la rédaction</button>
      </form>
      <div class="ea-agent-sortie" id="eaAgentSortie" aria-live="polite" hidden></div>`;
    return `<details class="ea-agent" id="eaAgent"${agentOuvert ? " open" : ""}>
        <summary><span class="eyebrow">Agent de révision</span><b>Un corrigé rédigé ou votre copie corrigée et notée sur 20</b><span>Cas pratique, dissertation ou commentaire d'article, à partir des ouvrages de l'espace abonnés et de la méthode des Cours Sésame et SAJ.</span></summary>
        ${!agent.acces ? `<div class="ea-agent-verrou"><p>L'agent de révision est compris dans l'abonnement VIP.</p><a class="btn btn-wa" href="${lienWa(WA_NUM, msgFormule())}" target="_blank" rel="noopener">${icone("i-wa")}Passer au VIP</a></div>` : formulaire}
        ${echanges.length ? `<div class="ea-agent-histo"><h4>Vos dernières demandes</h4>${echanges.map(e => `<button type="button" class="ea-agent-ligne" data-echange="${e.id}"><b>${titreEchange(e)}${e.note != null ? ` · ${noteFr(e.note)}/20` : ""}</b><small>${dateFr(e.cree_le)} · ${esc(e.sujet.slice(0, 110))}${e.sujet.length > 110 ? "…" : ""}</small></button>`).join("")}</div>` : ""}
      </details>`;
  }
  function afficherReponseAgent(e, corps, marque) {
    const vues = new Set();
    const sources = (e.sources || []).filter(x => { const k = x.titre + "|" + x.page; if (vues.has(k)) return false; vues.add(k); return true; });
    corps.innerHTML = `${e.note != null ? `<p class="ea-agent-note"><b>${noteFr(e.note)}/20</b><span>Note indicative, qui ne préjuge pas de la note d'un jury.</span></p>` : ""}
      <div class="ea-fiche">${mettreEnForme(e.reponse || "")}</div>
      ${sources.length ? `<div class="ea-agent-sources"><h4>Passages des ouvrages consultés</h4><ul>${sources.map(x => `<li>${esc(x.titre)}, page ${x.page}</li>`).join("")}</ul></div>` : ""}
      ${e.tronque ? `<p class="ea-aide">La réponse a atteint sa longueur maximale et peut s'arrêter avant la fin.</p>` : ""}
      <p class="ea-mention">Réponse de l'agent de révision, réservée à ${esc(marque)}. Aide à la révision, sans valeur de corrigé officiel : vérifiez les références avant de les apprendre. Reproduction et diffusion interdites.</p>`;
    poserFiligrane(corps, marque);
  }
  const marqueLecteur = () => etat.admin && !etat.abo.actif ? "Aperçu administrateur" : marqueDe(etat.profil);
  const ouvrirEchange = e => ouvrirContenu({ agent: e, type: "texte", titre: titreEchange(e), description: e.sujet.length > 220 ? e.sujet.slice(0, 220) + "…" : e.sujet }, marqueLecteur());
  async function lancerAgent(f) {
    const msg = $(".ea-msg", f), bouton = $("button[type=submit]", f), sortie = $("#eaAgentSortie");
    const d = { exercice: f.exercice.value, mode: $("[name=mode]:checked", f).value, matiere: f.matiere.value.trim(), sujet: f.sujet.value.trim(), copie: f.copie.value.trim() };
    if (d.sujet.length < 10) { msg.textContent = "Collez le sujet complet."; f.sujet.focus(); return; }
    if (d.mode === "correction" && d.copie.length < 200) { msg.textContent = "Collez votre copie complète (200 caractères au moins)."; f.copie.focus(); return; }
    if (d.mode !== "correction") d.copie = "";
    const { data: { session } } = await client.auth.getSession();
    if (!session) { afficher(); return; }
    bouton.disabled = true; msg.textContent = ""; agentEnCours = true;
    sortie.hidden = false;
    sortie.innerHTML = `<p class="ea-attente">Recherche dans les ouvrages puis rédaction. Comptez une à deux minutes et gardez la page ouverte.</p><p class="ea-agent-progres"></p>`;
    const progres = $(".ea-agent-progres", sortie);
    const { fin, erreur } = await appelAgent(d, session, n => { progres.textContent = `Rédaction en cours, ${n.toLocaleString("fr-FR")} mots…`; });
    agentEnCours = false;
    if (erreur) { sortie.hidden = true; bouton.disabled = false; msg.textContent = erreur; return; }
    const e = noterEchange(d, fin);
    agentOuvert = true;
    $("#eaAgent").outerHTML = agentHTML();
    ouvrirEchange(e);
  }
  // Appel de la fonction agent-revision, réponse lue au fil de la rédaction ; renvoie { fin } ou { erreur }
  async function appelAgent(d, session, progres) {
    let texte = "", fin = null, erreur = null;
    try {
      const rep = await fetch(`${CONF.url}/functions/v1/agent-revision`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: CONF.cle },
        body: JSON.stringify(d)
      });
      if (!rep.ok || !rep.body) { let j = {}; try { j = await rep.json(); } catch (e) { /* réponse vide */ } throw new Error(j.error || "L'agent de révision n'a pas pu répondre. Réessayez dans quelques minutes."); }
      const lecteur = rep.body.getReader(), dec = new TextDecoder();
      let tampon = "";
      for (;;) {
        const { value, done } = await lecteur.read();
        if (done) break;
        tampon += dec.decode(value, { stream: true });
        let i;
        while ((i = tampon.indexOf("\n")) >= 0) {
          const l = tampon.slice(0, i).trim();
          tampon = tampon.slice(i + 1);
          if (!l) continue;
          let o;
          try { o = JSON.parse(l); } catch (e) { continue; }
          if (o.t) { texte += o.t; progres(texte.split(/\s+/).length); }
          if (o.fin) fin = o.fin;
          if (o.erreur) erreur = o.erreur;
        }
      }
      if (!fin && !erreur) erreur = "La rédaction a été interrompue. Réessayez dans quelques minutes.";
    } catch (e) { erreur = messageErreur(e); }
    return { fin, erreur };
  }
  function noterEchange(d, fin) {
    const e = { id: fin.id, exercice: d.exercice, mode: d.mode, matiere: d.matiere, sujet: d.sujet, reponse: fin.reponse, note: fin.note, sources: fin.sources, tronque: fin.tronque, cree_le: new Date().toISOString() };
    echanges.unshift(e);
    agent.utilises_jour++; agent.utilises_mois++;
    return e;
  }

  /* ---------- Outils de révision : révision du jour, grand oral, sujet de la semaine, tableau de bord ---------- */
  // Tous s'appuient sur les contenus déjà publiés. Ils s'ouvrent dans la visionneuse, donc avec le filigrane,
  // le voile et la copie bloquée des autres contenus.
  // Révision du jour : les questions des QCM de l'espace reviennent selon la méthode des boîtes. Une réponse juste
  // fait passer la question dans la boîte suivante (retour dans 1, 3, 7, 15 puis 30 jours), une erreur la renvoie
  // au lendemain. La progression est enregistrée dans la table qcm_progres.
  const INTERVALLES = [1, 1, 3, 7, 15, 30];
  const SEANCE = 20, NOUVELLES = 10, MAITRISE = 3;
  let progres = new Map(), stats = null, oralQuestions = [], arretOutil = null;
  const cleQ = (cid, i) => cid + ":" + i;
  const dansJours = n => { const d = new Date(auj() + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const matiereQcm = c => (c.matiere || "").replace(/^QCM\s*·\s*/i, "") || "QCM";
  const toutesQuestions = () => contenus.filter(c => lireQcm(c)).flatMap(c => lireQcm(c).questions.map((q, i) => ({ c, i, q, matiere: matiereQcm(c) })));
  const matieresQcm = () => [...new Set(toutesQuestions().map(x => x.matiere))];
  const lu = (cle, def) => { try { return JSON.parse(localStorage.getItem(cle)) || def; } catch (e) { return def; } };
  const ecrit = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } };
  async function chargerOutils() {
    const [p, s, g] = await Promise.all([
      client.from("qcm_progres").select("contenu_id, question, boite, prochaine, bonnes, erreurs").eq("user_id", etat.uid),
      client.rpc("mes_statistiques"),
      client.from("grand_oral").select("id, contenu_id, page, numero, theme, question").order("numero")
    ]);
    progres = new Map((p.error ? [] : p.data).map(x => [cleQ(x.contenu_id, x.question), x]));
    await chargerEpreuvesBlanches().catch(() => { nbEpreuvesBlanches = null; });
    stats = s.error ? null : s.data;
    oralQuestions = g.error ? [] : g.data;
    await chargerBlancs().catch(() => { blancs = []; });
    if (etat.vip) await chargerCartes().catch(() => { cartesArt = []; });
  }
  const aRevoir = x => { const p = progres.get(cleQ(x.c.id, x.i)); return !!p && p.prochaine <= auj(); };
  const nouvelle = x => !progres.has(cleQ(x.c.id, x.i));
  // Séance : d'abord les questions à revoir (les plus anciennes en premier), puis des nouvelles, en alternant les matières
  function seance(matiere) {
    const toutes = toutesQuestions().filter(x => !matiere || x.matiere === matiere);
    const revoir = toutes.filter(aRevoir).sort((a, b) => (progres.get(cleQ(a.c.id, a.i)).prochaine < progres.get(cleQ(b.c.id, b.i)).prochaine ? -1 : 1)).slice(0, SEANCE);
    const parMatiere = {};
    toutes.filter(nouvelle).forEach(x => (parMatiere[x.matiere] = parMatiere[x.matiere] || []).push(x));
    const nouv = [], files = Object.values(parMatiere);
    while (nouv.length < Math.min(NOUVELLES, SEANCE - revoir.length) && files.some(f => f.length)) files.forEach(f => { if (f.length && nouv.length < Math.min(NOUVELLES, SEANCE - revoir.length)) nouv.push(f.shift()); });
    return [...revoir, ...nouv];
  }
  const maitrise = matiere => {
    const qs = toutesQuestions().filter(x => x.matiere === matiere);
    const ok = qs.filter(x => { const p = progres.get(cleQ(x.c.id, x.i)); return p && p.boite >= MAITRISE; }).length;
    return { total: qs.length, ok, pct: qs.length ? Math.round(ok * 100 / qs.length) : 0 };
  };
  // Progression d'une matière (tableau de bord) : taux de bonnes réponses, questions vues, maîtrisées, à revoir
  const progresMatiere = m => {
    const qs = toutesQuestions().filter(x => x.matiere === m);
    let vues = 0, bonnes = 0, erreurs = 0, ok = 0, revoir = 0;
    qs.forEach(x => {
      const p = progres.get(cleQ(x.c.id, x.i));
      if (!p) return;
      vues++; bonnes += p.bonnes; erreurs += p.erreurs;
      if (p.boite >= MAITRISE) ok++;
      if (p.prochaine <= auj()) revoir++;
    });
    return { m, total: qs.length, vues, ok, revoir, taux: bonnes + erreurs ? Math.round(bonnes * 100 / (bonnes + erreurs)) : null };
  };
  async function enregistrerReponse(x, juste) {
    const k = cleQ(x.c.id, x.i), avant = progres.get(k) || { boite: 0, bonnes: 0, erreurs: 0 };
    const boite = juste ? Math.min(5, (progres.has(k) ? avant.boite : 0) + 1) : 0;
    const ligne = { user_id: etat.uid, contenu_id: x.c.id, question: x.i, boite, prochaine: dansJours(INTERVALLES[boite]),
      bonnes: avant.bonnes + (juste ? 1 : 0), erreurs: avant.erreurs + (juste ? 0 : 1), maj_le: new Date().toISOString() };
    progres.set(k, ligne);
    const { error } = await client.from("qcm_progres").upsert(ligne);
    if (error && !enregistrerReponse.averti) { enregistrerReponse.averti = true; toast(etat.admin ? "Compte administrateur : la progression n'est pas enregistrée." : "Progression non enregistrée. Vérifiez votre connexion."); }
  }

  function outilRevision(corps, marque, depart) {
    let matiere = depart || "", liste = [], n = 0, justes = 0;
    const accueil = () => {
      const ms = matieresQcm();
      const compte = m => seance(m).length;
      corps.innerHTML = `<div class="ea-outil">
          <p>Les questions des QCM de l'espace reviennent au bon moment : une question réussie s'espace (1, 3, 7, 15 puis 30 jours), une question manquée revient dès demain. Quelques minutes par jour suffisent.</p>
          <div class="chips" role="group" aria-label="Matière">${[["", "Toutes les matières"], ...ms.map(m => [m, m])].map(([v, l]) => `<button class="chip" type="button" data-rmat="${esc(v)}" aria-pressed="${matiere === v}">${esc(l)}<span class="n">${compte(v || null)}</span></button>`).join("")}</div>
          <div class="ea-maitrise">${ms.map(m => { const x = maitrise(m); return `<div><span>${esc(m)}</span><span class="ea-barre"><i style="width:${x.pct}%"></i></span><b>${x.ok}/${x.total}</b></div>`; }).join("")}</div>
          <p class="ea-aide">Une question est « maîtrisée » après trois bonnes réponses espacées.</p>
          ${compte(matiere || null) ? `<button class="btn btn-gold" type="button" data-raction="commencer">Commencer, ${compte(matiere || null)} questions</button>` : `<p class="ea-outil-fait"><b>Tout est à jour pour aujourd'hui.</b> Revenez demain pour la suite.</p>`}
        </div>`;
      poserFiligrane(corps, marque);
    };
    const question = () => {
      const x = liste[n], L = "ABCDEFGH";
      corps.innerHTML = `<div class="ea-outil ea-rev">
          <p class="ea-rev-tete"><span>Question ${n + 1} sur ${liste.length}</span><span>${esc(x.matiere)}${nouvelle(x) ? " · nouvelle" : ""}</span></p>
          <p class="ea-rev-q">${esc(x.q.q)}</p>
          <div class="ea-rev-options">${(x.q.options || []).map((o, j) => `<button type="button" class="ea-rev-opt" data-ropt="${j}"><b>${L[j]}</b><span>${esc(o)}</span></button>`).join("")}</div>
          <div class="ea-rev-retour" hidden></div>
        </div>`;
      poserFiligrane(corps, marque);
    };
    const repondre = j => {
      const x = liste[n], juste = j === x.q.bonne;
      if (juste) justes++;
      $$(".ea-rev-opt", corps).forEach((b, k) => { b.disabled = true; if (k === x.q.bonne) b.classList.add("ea-ok"); else if (k === j) b.classList.add("ea-ko"); });
      const r = $(".ea-rev-retour", corps);
      r.hidden = false;
      r.innerHTML = `<p class="${juste ? "ea-ok-t" : "ea-ko-t"}"><b>${juste ? "Bonne réponse." : "Ce n'est pas la bonne réponse."}</b> ${juste ? `Elle reviendra dans ${INTERVALLES[Math.min(5, ((progres.get(cleQ(x.c.id, x.i)) || {}).boite || 0) + 1)]} jours.` : "Elle reviendra demain."}</p>
        ${x.q.explication ? `<p>${esc(x.q.explication)}</p>` : ""}${x.q.reference ? `<p class="ea-aide">Référence : ${esc(x.q.reference)}</p>` : ""}
        <button class="btn btn-navy" type="button" data-raction="suivante">${n + 1 < liste.length ? "Question suivante" : "Voir le bilan"}</button>`;
      enregistrerReponse(x, juste);
    };
    const bilan = () => {
      corps.innerHTML = `<div class="ea-outil">
          <p class="ea-outil-fait"><b>${justes} bonne${justes > 1 ? "s" : ""} réponse${justes > 1 ? "s" : ""} sur ${liste.length}.</b> ${justes === liste.length ? "Sans faute." : "Les questions manquées reviendront demain."}</p>
          <div class="ea-maitrise">${matieresQcm().map(m => { const x = maitrise(m); return `<div><span>${esc(m)}</span><span class="ea-barre"><i style="width:${x.pct}%"></i></span><b>${x.ok}/${x.total}</b></div>`; }).join("")}</div>
          <button class="btn btn-ghost" type="button" data-raction="accueil">Revenir à la révision</button>
        </div>`;
      poserFiligrane(corps, marque);
      majOutils();
    };
    corps.onclick = e => {
      const m = e.target.closest("[data-rmat]");
      if (m) { matiere = m.dataset.rmat; accueil(); return; }
      const o = e.target.closest("[data-ropt]");
      if (o && !o.disabled) { repondre(+o.dataset.ropt); return; }
      const a = e.target.closest("[data-raction]");
      if (!a) return;
      if (a.dataset.raction === "commencer") { liste = seance(matiere || null); n = 0; justes = 0; question(); }
      if (a.dataset.raction === "suivante") { n++; if (n < liste.length) question(); else bilan(); }
      if (a.dataset.raction === "accueil") accueil();
    };
    accueil();
  }

  // Articles à savoir par cœur (espace VIP) : le texte exact des articles cités dans les fiches de révision
  // (table cartes_articles, lisible par les seuls abonnés VIP). L'abonné récite l'article de mémoire, retourne la carte
  // et dit s'il le savait ; même méthode des boîtes que la révision du jour (table cartes_progres).
  let cartesArt = null, cartesProg = new Map();
  async function chargerCartes() {
    const [c, p] = await Promise.all([
      client.from("cartes_articles").select("id, fiche, titre_fiche, matiere, concours, reference, texte, ordre").order("ordre"),
      client.from("cartes_progres").select("carte_id, boite, prochaine, bonnes, erreurs").eq("user_id", etat.uid)
    ]);
    cartesArt = c.error ? [] : c.data;
    cartesProg = new Map((p.error ? [] : p.data).map(x => [x.carte_id, x]));
  }
  const cartesDuConcours = () => { const id = monConcours(); return (cartesArt || []).filter(c => !id || !c.concours.length || c.concours.includes(id)); };
  const matieresCartes = () => [...new Set(cartesDuConcours().map(c => c.matiere))];
  function seanceCartes(matiere) {
    const toutes = cartesDuConcours().filter(c => !matiere || c.matiere === matiere);
    const revoir = toutes.filter(c => cartesProg.has(c.id) && cartesProg.get(c.id).prochaine <= auj())
      .sort((a, b) => (cartesProg.get(a.id).prochaine < cartesProg.get(b.id).prochaine ? -1 : 1)).slice(0, SEANCE);
    const nouv = toutes.filter(c => !cartesProg.has(c.id)).slice(0, Math.max(0, Math.min(NOUVELLES, SEANCE - revoir.length)));
    return [...revoir, ...nouv];
  }
  const maitriseCartes = matiere => {
    const cs = cartesDuConcours().filter(c => c.matiere === matiere);
    const ok = cs.filter(c => (cartesProg.get(c.id) || {}).boite >= MAITRISE).length;
    return { total: cs.length, ok, pct: cs.length ? Math.round(ok * 100 / cs.length) : 0 };
  };
  async function enregistrerCarte(c, su) {
    const avant = cartesProg.get(c.id) || { boite: 0, bonnes: 0, erreurs: 0 };
    const boite = su ? Math.min(5, (cartesProg.has(c.id) ? avant.boite : 0) + 1) : 0;
    const ligne = { user_id: etat.uid, carte_id: c.id, boite, prochaine: dansJours(INTERVALLES[boite]),
      bonnes: avant.bonnes + (su ? 1 : 0), erreurs: avant.erreurs + (su ? 0 : 1), maj_le: new Date().toISOString() };
    cartesProg.set(c.id, ligne);
    const { error } = await client.from("cartes_progres").upsert(ligne);
    if (error && !enregistrerCarte.averti) { enregistrerCarte.averti = true; toast(etat.admin ? "Compte administrateur : la progression n'est pas enregistrée." : "Progression non enregistrée. Vérifiez votre connexion."); }
  }
  // Le texte d'un article : un alinéa par ligne
  const texteArticle = t => esc(t).split("\n").map(l => `<p>${l}</p>`).join("");
  async function outilCartes(corps, marque) {
    corps.innerHTML = `<div class="ea-outil"><p>Chargement des cartes…</p></div>`;
    if (!cartesArt) await chargerCartes();
    let matiere = "", liste = [], n = 0, sues = 0;
    const accueil = () => {
      const ms = matieresCartes(), nb = seanceCartes(matiere || null).length;
      corps.innerHTML = `<div class="ea-outil">
          <p>Le texte exact des articles que les correcteurs attendent, tiré de nos fiches de révision et vérifié au Journal officiel. Lisez la référence, récitez l'article de mémoire, puis retournez la carte : une carte sue revient de plus en plus tard (1, 3, 7, 15 puis 30 jours), une carte manquée revient dès demain.</p>
          <div class="chips" role="group" aria-label="Matière">${[["", "Toutes les matières"], ...ms.map(m => [m, m])].map(([v, l]) => `<button class="chip" type="button" data-cmat="${esc(v)}" aria-pressed="${matiere === v}">${esc(l)}</button>`).join("")}</div>
          <div class="ea-maitrise">${ms.map(m => { const x = maitriseCartes(m); return `<div><span>${esc(m)}</span><span class="ea-barre"><i style="width:${x.pct}%"></i></span><b>${x.ok}/${x.total}</b></div>`; }).join("")}</div>
          <p class="ea-aide">Un article est « su » après trois bonnes récitations espacées. ${cartesDuConcours().length} cartes${monConcours() ? " pour votre concours" : ""}.</p>
          ${nb ? `<button class="btn btn-gold" type="button" data-caction="commencer">Commencer, ${nb} carte${nb > 1 ? "s" : ""}</button>` : `<p class="ea-outil-fait"><b>Tout est à jour pour aujourd'hui.</b> Revenez demain.</p>`}
        </div>`;
      poserFiligrane(corps, marque);
    };
    const carte = (retournee) => {
      const c = liste[n];
      corps.innerHTML = `<div class="ea-outil ea-rev ea-art">
          <p class="ea-rev-tete"><span>Carte ${n + 1} sur ${liste.length}</span><span>${esc(c.matiere)}${cartesProg.has(c.id) ? "" : ", nouvelle"}</span></p>
          <p class="ea-art-ref">${esc(c.reference)}</p>
          <p class="ea-aide">Fiche n° ${c.fiche}, ${esc(c.titre_fiche)}</p>
          ${retournee
            ? `<div class="ea-art-texte">${texteArticle(c.texte)}</div>
               <p>Le saviez-vous mot pour mot, ou presque ?</p>
               <div class="ea-art-choix"><button class="btn btn-gold" type="button" data-caction="su">Je le savais</button><button class="btn btn-ghost" type="button" data-caction="revoir">À revoir</button></div>`
            : `<p class="ea-art-consigne">Récitez l'article de mémoire, à voix haute ou par écrit.</p>
               <button class="btn btn-navy" type="button" data-caction="retourner">Retourner la carte</button>`}
        </div>`;
      poserFiligrane(corps, marque);
    };
    const bilan = () => {
      corps.innerHTML = `<div class="ea-outil">
          <p class="ea-outil-fait"><b>${sues} carte${sues > 1 ? "s" : ""} sue${sues > 1 ? "s" : ""} sur ${liste.length}.</b> ${sues === liste.length ? "Sans faute." : "Les cartes à revoir reviendront demain."}</p>
          <button class="btn btn-ghost" type="button" data-caction="accueil">Revenir aux cartes</button>
        </div>`;
      poserFiligrane(corps, marque);
      majOutils();
    };
    corps.onclick = e => {
      const m = e.target.closest("[data-cmat]");
      if (m) { matiere = m.dataset.cmat; accueil(); return; }
      const a = e.target.closest("[data-caction]");
      if (!a) return;
      const act = a.dataset.caction;
      if (act === "commencer") { liste = seanceCartes(matiere || null); n = 0; sues = 0; carte(false); }
      if (act === "retourner") carte(true);
      if (act === "su" || act === "revoir") {
        if (act === "su") sues++;
        enregistrerCarte(liste[n], act === "su");
        n++; if (n < liste.length) carte(false); else bilan();
      }
      if (act === "accueil") accueil();
    };
    accueil();
  }

  // Mon plan de révision (espace VIP) : de cette semaine à la date du concours, les fiches, sujets corrigés, plans et
  // QCM du concours de l'abonné, répartis semaine par semaine en alternant les matières ; la dernière semaine est
  // gardée pour la révision finale. Un contenu ouvert dans l'espace est coché tout seul (mes_lectures).
  const RUBRIQUES_PLAN = ["fiches", "corriges", "plans", "qcm"];
  let mesLus = null;
  async function chargerLus() { const r = await client.rpc("mes_lectures"); mesLus = new Set(r.error ? [] : (r.data || []).map(Number)); }
  const lundiDe = d => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const plusJoursIso = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  function construirePlan() {
    const fin = etat.profil.date_concours, id = monConcours();
    if (!fin || fin <= auj()) return null;
    const pool = contenus.filter(c => RUBRIQUES_PLAN.includes(rubrique(c)) && (!id || !(c.concours || []).length || c.concours.includes(id)) && !(c.vip && !etat.vip));
    // Alternance des matières : on prend tour à tour un contenu de chaque matière
    const parMatiere = new Map();
    pool.sort((a, b) => (a.matiere || "").localeCompare(b.matiere || "") || a.id - b.id).forEach(c => { const m = c.matiere || ""; if (!parMatiere.has(m)) parMatiere.set(m, []); parMatiere.get(m).push(c); });
    const ordre = [], files = [...parMatiere.values()];
    while (files.some(f => f.length)) files.forEach(f => { if (f.length) ordre.push(f.shift()); });
    const premier = lundiDe(auj()), dernier = lundiDe(fin);
    const nbSemaines = Math.max(1, Math.round((new Date(dernier) - new Date(premier)) / (7 * 864e5)) + 1);
    const travail = Math.max(1, nbSemaines - 1);
    const parSemaine = Math.ceil(ordre.length / travail);
    return Array.from({ length: nbSemaines }, (_, k) => ({
      debut: plusJoursIso(premier, 7 * k), finale: k === nbSemaines - 1 && nbSemaines > 1,
      contenus: k < travail ? ordre.slice(k * parSemaine, (k + 1) * parSemaine) : []
    }));
  }
  async function outilPlan(corps, marque) {
    corps.innerHTML = `<div class="ea-outil"><p>Préparation de votre plan…</p></div>`;
    if (!mesLus) await chargerLus().catch(() => { mesLus = new Set(); });
    const formulaireDate = () => `<form class="ea-tb-concours" id="eaPlanDate">
        <label for="eaPlanJour">Date de mon concours</label>
        <input id="eaPlanJour" type="date" value="${esc(etat.profil.date_concours || "")}" min="${auj()}" required>
        <button class="btn btn-ghost btn-sm" type="submit">Enregistrer</button>
      </form>`;
    const afficher = () => {
      const plan = construirePlan();
      if (!plan) {
        corps.innerHTML = `<div class="ea-outil"><p>Indiquez la date de votre concours : votre plan se construit aussitôt, semaine par semaine, avec les fiches, les sujets corrigés, les plans et les QCM de votre concours${monConcours() ? "" : " (choisissez aussi votre concours dans Mon compte)"}.</p>${formulaireDate()}</div>`;
        poserFiligrane(corps, marque); return;
      }
      const tous = plan.flatMap(s => s.contenus), faits = tous.filter(c => mesLus.has(c.id)).length;
      const pct = tous.length ? Math.round(faits * 100 / tous.length) : 0;
      const cetteSemaine = lundiDe(auj());
      const semaine = (s, k) => {
        const n = s.contenus.filter(c => mesLus.has(c.id)).length, courante = s.debut === cetteSemaine;
        const corpsS = s.finale
          ? `<p>Semaine de révision finale : relisez vos <b>tableaux comparatifs</b>, récitez les <b>articles à savoir par cœur</b> qui vous restent, refaites une épreuve de <b>concours blanc</b> et reposez-vous la veille.</p>`
          : !s.contenus.length ? `<p>Semaine de rattrapage : reprenez ce qui n'est pas encore coché et faites votre révision du jour.</p>`
          : `<ul class="ea-plan-liste">${s.contenus.map(c => `<li class="${mesLus.has(c.id) ? "ea-plan-fait" : ""}"><button type="button" data-plan-ouvrir="${c.id}"><span class="ea-plan-case" aria-hidden="true">${mesLus.has(c.id) ? "✓" : ""}</span><span>${esc(c.titre)}<small>${esc(RUBRIQUES[rubrique(c)])}, ${esc((c.matiere || "").replace(/^[^·]*·\s*/, ""))}</small></span></button></li>`).join("")}</ul>`;
        return `<details class="ea-plan-semaine${courante ? " ea-plan-courante" : ""}"${courante ? " open" : ""}>
            <summary><b>Semaine ${k + 1}${courante ? ", cette semaine" : ""}</b><span>du ${dateFr(s.debut)}${s.finale ? ", révision finale" : s.contenus.length ? `, ${n}/${s.contenus.length}` : ", rattrapage"}</span></summary>${corpsS}</details>`;
      };
      corps.innerHTML = `<div class="ea-outil ea-plan">
          <div class="ea-tb-chiffres">
            <div><b>J-${joursAvant()}</b><span>avant le concours</span></div>
            <div><b>${plan.length}</b><span>semaine${plan.length > 1 ? "s" : ""} de préparation</span></div>
            <div><b>${faits}/${tous.length}</b><span>contenus travaillés</span></div>
          </div>
          <span class="ea-barre ea-plan-barre"><i style="width:${pct}%"></i></span>
          <p class="ea-aide">Un contenu est coché dès que vous l'ouvrez dans l'espace. Une semaine en retard ? Rattrapez-la quand vous voulez : le plan ne se décale pas.</p>
          ${plan.map(semaine).join("")}
          <details class="ea-plan-semaine"><summary><b>Changer la date du concours</b></summary>${formulaireDate()}</details>
        </div>`;
      poserFiligrane(corps, marque);
    };
    corps.onclick = e => {
      const b = e.target.closest("[data-plan-ouvrir]");
      if (!b) return;
      const c = contenus.find(x => x.id === Number(b.dataset.planOuvrir));
      if (c) { mesLus.add(c.id); ouvrirContenu(c, marqueLecteur()); }
    };
    corps.onsubmit = async e => {
      e.preventDefault();
      const v = $("#eaPlanJour", corps).value || null;
      const { error } = await client.from("profils").update({ date_concours: v }).eq("id", etat.uid);
      if (error) { toast(messageErreur(error)); return; }
      etat.profil.date_concours = v;
      afficher();
    };
    afficher();
  }

  // Grand oral : question tirée parmi les séries publiées, préparation chronométrée (1 minute), réponse à voix haute
  // (3 minutes, comme le conseille la série), enregistrement facultatif qui reste sur l'appareil, puis grille
  // d'auto-évaluation et réponse attendue, ouverte à la bonne page.
  const GRILLE_ORAL = ["J'ai ouvert par une phrase qui donne la solution.", "J'ai cité les articles exacts.", "J'ai déroulé les fondements avec ordre.", "Je suis resté dans les trois minutes.", "J'ai anticipé la relance probable du jury."];
  const duree = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  function outilOral(corps, marque) {
    let minuterie = null, enregistreur = null, flux = null, audio = null, q = null;
    const faites = () => lu("ea-oral-faites", []);
    const arreter = () => {
      clearInterval(minuterie); minuterie = null;
      if (enregistreur && enregistreur.state !== "inactive") enregistreur.stop();
      if (flux) flux.getTracks().forEach(t => t.stop());
      flux = null;
    };
    arretOutil = () => { arreter(); if (audio) URL.revokeObjectURL(audio); };
    const peutEnregistrer = !!(navigator.mediaDevices && window.MediaRecorder);
    const liste = () => {
      arreter();
      const f = faites();
      corps.innerHTML = `<div class="ea-outil">
          <p>Le jury pose une question, vous avez une minute pour vous préparer, puis trois minutes pour répondre à voix haute. Ouvrez par la solution, puis déroulez-en les fondements, article à l'appui.</p>
          ${peutEnregistrer ? `<label class="ea-accord"><input type="checkbox" id="eaOralMicro"${lu("ea-oral-micro", false) ? " checked" : ""}><span>M'enregistrer pour me réécouter (l'enregistrement reste sur cet appareil)</span></label>` : ""}
          <button class="btn btn-gold" type="button" data-oaction="hasard">Tirer une question au hasard</button>
          <ol class="ea-oral-liste">${oralQuestions.map(x => `<li><button type="button" data-oq="${x.id}"><small>${esc(x.theme || "")}${f.includes(x.id) ? " · travaillée" : ""}</small>${esc(x.question)}</button></li>`).join("")}</ol>
        </div>`;
      poserFiligrane(corps, marque);
    };
    const chrono = (secondes, fin) => {
      let reste = secondes;
      const aff = $(".ea-chrono", corps);
      aff.textContent = duree(reste);
      clearInterval(minuterie);
      minuterie = setInterval(() => { reste--; aff.textContent = duree(Math.max(0, reste)); if (reste <= 10) aff.classList.add("ea-chrono-fin"); if (reste <= 0) { clearInterval(minuterie); fin(); } }, 1000);
    };
    const ecran = (etape, bouton) => {
      corps.innerHTML = `<div class="ea-outil ea-oral">
          <p class="ea-rev-tete"><span>${esc(q.theme || "Grand oral")}</span><span>${etape}</span></p>
          <p class="ea-oral-q">${esc(q.question)}</p>
          <p class="ea-chrono" aria-live="off"></p>
          ${bouton}
        </div>`;
      poserFiligrane(corps, marque);
    };
    const preparer = () => { ecran("Préparation", `<button class="btn btn-gold" type="button" data-oaction="repondre">Je suis prêt, je réponds</button>`); chrono(60, repondre); };
    const repondre = async () => {
      ecran("Réponse à voix haute", `<button class="btn btn-navy" type="button" data-oaction="terminer">J'ai terminé</button>`);
      chrono(180, terminer);
      if (lu("ea-oral-micro", false) && peutEnregistrer) {
        try {
          flux = await navigator.mediaDevices.getUserMedia({ audio: true });
          const morceaux = [];
          enregistreur = new MediaRecorder(flux);
          enregistreur.ondataavailable = e => morceaux.push(e.data);
          enregistreur.onstop = () => { if (audio) URL.revokeObjectURL(audio); audio = URL.createObjectURL(new Blob(morceaux, { type: enregistreur.mimeType })); const a = $("#eaOralAudio", corps); if (a) a.src = audio; };
          enregistreur.start();
          $(".ea-chrono", corps).insertAdjacentHTML("afterend", `<p class="ea-aide">Enregistrement en cours.</p>`);
        } catch (e) { toast("Micro indisponible : la réponse n'est pas enregistrée."); }
      }
    };
    const terminer = () => {
      arreter();
      ecrit("ea-oral-faites", [...new Set([...faites(), q.id])]);
      corps.innerHTML = `<div class="ea-outil ea-oral">
          <p class="ea-oral-q">${esc(q.question)}</p>
          ${lu("ea-oral-micro", false) && peutEnregistrer ? `<audio id="eaOralAudio" controls${audio ? ` src="${audio}"` : ""}></audio>` : ""}
          <fieldset class="ea-oral-grille"><legend>Votre auto-évaluation</legend>${GRILLE_ORAL.map((g, i) => `<label><input type="checkbox" data-og="${i}"> ${esc(g)}</label>`).join("")}</fieldset>
          <p class="ea-aide" id="eaOralScore"></p>
          <div class="ea-outil-boutons">
            <button class="btn btn-gold" type="button" data-oaction="corrige">Voir la réponse attendue</button>
            <button class="btn btn-ghost" type="button" data-oaction="hasard">Autre question</button>
            <button class="btn btn-ghost" type="button" data-oaction="liste">Toutes les questions</button>
          </div>
        </div>`;
      poserFiligrane(corps, marque);
      majOutils();
    };
    corps.onchange = e => {
      if (e.target.id === "eaOralMicro") ecrit("ea-oral-micro", e.target.checked);
      if (e.target.dataset.og !== undefined) { const n = $$("[data-og]:checked", corps).length; $("#eaOralScore", corps).textContent = `${n} point${n > 1 ? "s" : ""} sur ${GRILLE_ORAL.length}. ${n === GRILLE_ORAL.length ? "Réponse de niveau grand oral." : "Comparez avec la réponse attendue pour combler l'écart."}`; }
    };
    corps.onclick = e => {
      const b = e.target.closest("[data-oq], [data-oaction]");
      if (!b) return;
      if (b.dataset.oq) { q = oralQuestions.find(x => String(x.id) === b.dataset.oq); preparer(); return; }
      const a = b.dataset.oaction;
      if (a === "hasard") { const f = faites(), restantes = oralQuestions.filter(x => !f.includes(x.id)); const pool = restantes.length ? restantes : oralQuestions; q = pool[Math.floor(Math.random() * pool.length)]; preparer(); }
      if (a === "repondre") repondre();
      if (a === "terminer") terminer();
      if (a === "liste") liste();
      if (a === "corrige") { const c = contenus.find(x => x.id === q.contenu_id); if (c) ouvrirContenu(Object.assign({}, c, { page: q.page }), marque); }
    };
    if (!oralQuestions.length) { corps.innerHTML = `<p class="ea-vide">Les questions du grand oral arrivent bientôt.</p>`; return; }
    liste();
  }

  // Sujet de la semaine : un des sujets corrigés de l'espace, le même pour tous, qui change chaque lundi
  const corriges = () => contenus.filter(c => rubrique(c) === "corriges").sort((a, b) => a.id - b.id);
  const lundi = (decalage = 0) => { const d = new Date(auj() + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 7 * decalage); return d; };
  const numeroSemaine = (decalage = 0) => Math.floor(lundi(decalage).getTime() / (7 * 864e5));
  const sujetSemaine = (decalage = 0) => { const l = corriges(); return l.length ? l[((numeroSemaine(decalage) % l.length) + l.length) % l.length] : null; };
  const intituleSujet = c => c.titre.replace(/^(Cas pratique|Dissertation|Commentaire|SOG)( OHADA)? corrigée?s?\s*(de l'|du |de la )?/i, "").replace(/^:\s*/, "").replace(/^\w/, x => x.toUpperCase());
  const exerciceDe = c => /cas pratique/i.test(c.titre) ? "cas_pratique" : /commentaire/i.test(c.titre) ? "commentaire" : "dissertation";
  function outilSujet(corps, marque) {
    const c = sujetSemaine();
    const fin = lundi(); fin.setUTCDate(fin.getUTCDate() + 6);
    const avant = [1, 2, 3].map(k => sujetSemaine(-k)).filter((x, i, t) => x && x !== c && t.indexOf(x) === i);
    corps.innerHTML = `<div class="ea-outil">
        <p class="ea-rev-tete"><span>Du ${dateFr(lundi().toISOString())} au ${dateFr(fin.toISOString())}</span><span>${esc((c.matiere || "").replace(/^Corrigé\s*·\s*/i, ""))}</span></p>
        <p class="ea-oral-q">${esc(c.titre)}</p>
        <p>Traitez ce sujet en conditions réelles, sans ouvrir le corrigé : trois heures pour une dissertation ou un cas pratique, comme au concours. Comparez ensuite votre copie au corrigé${agent && agent.acces && (agent.actif || etat.admin) ? ", ou faites-la corriger et noter par l'agent de révision" : ""}.</p>
        <div class="ea-outil-boutons">
          <button class="btn btn-gold" type="button" data-saction="corrige">Ouvrir le corrigé</button>
          ${agent && agent.acces && (agent.actif || etat.admin) ? `<button class="btn btn-navy" type="button" data-saction="agent">Faire corriger ma copie</button>` : ""}
        </div>
        ${avant.length ? `<h4>Les semaines précédentes</h4><ul class="ea-oral-liste">${avant.map(x => `<li><button type="button" data-sid="${x.id}">${esc(x.titre)}</button></li>`).join("")}</ul>` : ""}
      </div>`;
    poserFiligrane(corps, marque);
    corps.onclick = e => {
      const s = e.target.closest("[data-sid]");
      if (s) { const x = contenus.find(y => String(y.id) === s.dataset.sid); if (x) ouvrirContenu(x, marque); return; }
      const a = e.target.closest("[data-saction]");
      if (!a) return;
      if (a.dataset.saction === "corrige") ouvrirContenu(c, marque);
      if (a.dataset.saction === "agent") {
        fermerVisionneuse();
        const d = $("#eaAgent"), f = $("#eaAgentForm");
        if (!d || !f) return;
        d.open = true; agentOuvert = true;
        f.exercice.value = exerciceDe(c);
        $("[name=mode][value=correction]", f).checked = true;
        $("#aCopieChamp").hidden = false;
        f.matiere.value = (c.matiere || "").replace(/^Corrigé\s*·\s*/i, "");
        f.sujet.value = intituleSujet(c);
        d.scrollIntoView({ behavior: "smooth", block: "start" });
        f.copie.focus({ preventScroll: true });
      }
    };
  }

  // Tableau de bord : compte à rebours du concours, série de jours, lectures, maîtrise des QCM, notes, badges
  const PLANNING = () => contenus.find(c => /^Planning de révision/i.test(c.titre));
  const joursAvant = () => etat.profil.date_concours ? joursJusqua(etat.profil.date_concours) : null;
  function badges() {
    const s = stats || { serie: 0, contenus_lus: 0, qcm_bonnes: 0 };
    const notes = echanges.filter(e => e.note != null).map(e => Number(e.note));
    const oral = lu("ea-oral-faites", []).length;
    const maitrisee = matieresQcm().some(m => maitrise(m).pct >= 80);
    return [
      ["Premiers pas", "Ouvrir un premier contenu", s.contenus_lus >= 1],
      ["Lecteur assidu", "Ouvrir dix contenus différents", s.contenus_lus >= 10],
      ["Une semaine", "Réviser sept jours d'affilée", s.serie >= 7],
      ["Un mois", "Réviser trente jours d'affilée", s.serie >= 30],
      ["Cinquante bonnes réponses", "Réussir cinquante questions de QCM", s.qcm_bonnes >= 50],
      ["Matière maîtrisée", "Maîtriser 80 % des questions d'une matière", maitrisee],
      ["Face au jury", "Travailler cinq questions du grand oral", oral >= 5],
      ["Première copie", "Faire corriger une copie par l'agent", notes.length >= 1],
      ["Au-dessus de la moyenne", "Obtenir plus de 12 sur 20 à une copie", notes.some(n => n > 12)]
    ];
  }
  // Attestation de préparation : un document imprimable (ou à enregistrer en PDF) qui décrit le travail enregistré dans
  // l'espace, ouvert à partir de 10 jours de révision, 15 contenus ouverts et 100 réponses de QCM. Il ne vaut ni diplôme ni titre.
  const SEUILS_ATTESTATION = { jours: 10, lus: 15, qcm: 100 };
  const chiffresAttestation = () => {
    const s = stats || {};
    return { jours: (s.jours || []).length, lus: s.contenus_lus || 0, qcm: (s.qcm_bonnes || 0) + (s.qcm_erreurs || 0), bonnes: s.qcm_bonnes || 0 };
  };
  function attestationHTML() {
    const c = chiffresAttestation(), S = SEUILS_ATTESTATION;
    const ok = c.jours >= S.jours && c.lus >= S.lus && c.qcm >= S.qcm;
    const l = (v, max, t) => `<li class="${v >= max ? "ea-badge-ok" : ""}">${v >= max ? "★" : "☆"} ${t} : <b>${Math.min(v, max)}/${max}</b></li>`;
    return `<h4>Votre attestation de préparation</h4>
        <p>Un document au nom de l'abonné, aux couleurs des Cours Sésame et SAJ, qui décrit votre travail de préparation : à joindre à un dossier ou à garder comme repère.</p>
        <ul class="ea-attestation-seuils">${l(c.jours, S.jours, "jours de révision")}${l(c.lus, S.lus, "contenus ouverts")}${l(c.qcm, S.qcm, "réponses à des QCM")}</ul>
        ${ok ? `<button class="btn btn-gold btn-sm" type="button" data-taction="attestation">Imprimer ou enregistrer mon attestation</button>` : `<p class="ea-aide">L'attestation s'ouvre quand les trois seuils sont atteints.</p>`}`;
  }
  function imprimerAttestation() {
    const c = chiffresAttestation(), p = etat.profil || {};
    const nom = `${p.prenom || ""} ${p.nom || ""}`.trim() || etat.email;
    const conc = monConcours() ? nomConcours(monConcours()) : "";
    const racineSite = new URL(document.body.dataset.root || "../", location.href).href;
    const taux = c.qcm ? Math.round((c.bonnes / c.qcm) * 100) : 0;
    const w = window.open("", "_blank");
    if (!w) { toast("Autorisez les fenêtres de ce site pour ouvrir l'attestation."); return; }
    w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Attestation de préparation, ${esc(nom)}</title>
<style>@page{size:A4;margin:0}body{margin:0;font-family:Georgia,serif;color:#141c2e;background:#fff}
.page{box-sizing:border-box;width:210mm;min-height:297mm;padding:22mm 20mm;border:10px solid #002c5f;outline:2px solid #c9962b;outline-offset:-18px;display:flex;flex-direction:column}
.tete{text-align:center}.tete img{width:72px;height:72px}.tete h1{margin:8px 0 2px;font-size:26px;color:#002c5f}
.base{font:600 11px/1.4 Arial,sans-serif;letter-spacing:.16em;color:#c9962b}
h2{margin:36px 0 6px;text-align:center;font-size:30px;color:#002c5f;letter-spacing:.04em}.filet{width:120px;height:3px;background:#c9962b;margin:0 auto 30px}
p{font-size:16px;line-height:1.7;text-align:justify}.nom{font-size:24px;font-weight:700;color:#002c5f;text-align:center;margin:18px 0}
ul{font-size:16px;line-height:1.9;margin:8px 0 0 0;padding-left:22px}.pied{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;font-size:13px}
.mention{font:12px/1.5 Arial,sans-serif;color:#566074;margin-top:28px}</style></head><body><div class="page">
<div class="tete"><img src="${racineSite}assets/img/icone-192.png" alt=""><h1>Les Cours Sésame et SAJ</h1><div class="base">FORMATION JURIDIQUE · CONCOURS &amp; EXCELLENCE</div></div>
<h2>ATTESTATION DE PRÉPARATION</h2><div class="filet"></div>
<p>Les Cours Sésame et SAJ attestent que</p><div class="nom">${esc(nom)}</div>
<p>prépare ${conc ? `le concours ${esc(conc)}` : "les concours administratifs"} dans l'espace abonnés des Cours Sésame et SAJ et, à la date du ${dateFr(auj())}, y a accompli le travail suivant :</p>
<ul><li>${c.jours} jours de révision au cours des 120 derniers jours ;</li><li>${c.lus} contenus étudiés (sujets corrigés, fiches, ouvrages, textes officiels) ;</li><li>${c.qcm} réponses à des QCM, dont ${taux} % de bonnes réponses.</li></ul>
<p class="mention">Document établi à partir de l'activité enregistrée dans l'espace abonnés de coursesesame.com. Il décrit un travail de préparation et ne vaut ni diplôme, ni titre, ni résultat à un concours.</p>
<div class="pied"><span>Fait à Abidjan, le ${dateFr(auj())}</span><span>Les Cours Sésame et SAJ<br>coursesesame.com</span></div>
</div><script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
    w.document.close();
  }
  // Ma progression par matière : les plus faibles d'abord, les matières pas encore commencées ensuite
  function progressionHTML() {
    const ms = matieresQcm().map(progresMatiere);
    if (!ms.length) return "";
    const commencees = ms.filter(x => x.taux != null).sort((a, b) => a.taux - b.taux || b.revoir - a.revoir);
    const nonCommencees = ms.filter(x => x.taux == null);
    const priorites = [...commencees.filter(x => x.taux < 70), ...nonCommencees].slice(0, 3);
    const ligne = x => `<tr><th scope="row">${esc(x.m)}</th>
        <td>${x.taux == null ? `<span class="ea-aide">pas commencée</span>` : `<span class="ea-barre ea-barre-${x.taux < 50 ? "faible" : x.taux < 70 ? "moyen" : "bon"}"><i style="width:${x.taux}%"></i></span><b>${x.taux} %</b>`}</td>
        <td>${x.vues}/${x.total}</td><td>${x.ok}</td>
        <td><button class="btn btn-ghost btn-sm" type="button" data-taction="reviser" data-m="${esc(x.m)}">Réviser${x.revoir ? ` (${x.revoir} à revoir)` : ""}</button></td></tr>`;
    return `<h4>Ma progression par matière</h4>
        ${priorites.length ? `<p class="ea-tb-priorite"><b>À réviser en priorité :</b> ${priorites.map(x => `${esc(x.m)} (${x.taux == null ? "pas encore commencée" : x.taux + " % de bonnes réponses"})`).join(", ")}.</p>`
          : `<p class="ea-tb-priorite"><b>Bravo :</b> au moins 70 % de bonnes réponses dans chaque matière. Continuez la révision du jour pour ne rien oublier.</p>`}
        <div class="ea-tb-progression"><table><thead><tr><th scope="col">Matière</th><th scope="col">Bonnes réponses</th><th scope="col">Questions vues</th><th scope="col">Maîtrisées</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead>
        <tbody>${[...commencees, ...nonCommencees].map(ligne).join("")}</tbody></table></div>
        <p class="ea-aide">Calculé sur vos réponses dans la révision du jour. Une question est « maîtrisée » après trois bonnes réponses espacées.</p>`;
  }
  function outilTableau(corps, marque) {
    const s = stats || { jours: [], serie: 0, contenus_lus: 0, qcm_bonnes: 0, qcm_erreurs: 0 };
    const j = joursAvant(), p = PLANNING();
    const semaine = j != null && j >= 0 && j < 84 ? 12 - Math.floor(j / 7) : null;
    const actifs = new Set(s.jours || []);
    const cases = Array.from({ length: 56 }, (_, k) => dansJours(k - 55));
    const notes = echanges.filter(e => e.note != null).slice(0, 6);
    const reste = etat.abo.actif && etat.abo.fin ? joursJusqua(etat.abo.fin) : null;
    corps.innerHTML = `<div class="ea-outil ea-tableau">
        <form class="ea-tb-concours" id="eaConcours">
          <label for="eaDateConcours">Date de mon concours</label>
          <input id="eaDateConcours" type="date" value="${esc(etat.profil.date_concours || "")}" min="${auj()}">
          <button class="btn btn-ghost btn-sm" type="submit">Enregistrer</button>
        </form>
        <div class="ea-tb-chiffres">
          <div><b>${j == null ? "–" : j < 0 ? "Passé" : "J-" + j}</b><span>avant le concours</span></div>
          <div><b>${s.serie}</b><span>jour${s.serie > 1 ? "s" : ""} de révision d'affilée</span></div>
          <div><b>${s.contenus_lus}</b><span>contenu${s.contenus_lus > 1 ? "s" : ""} ouvert${s.contenus_lus > 1 ? "s" : ""} sur ${contenus.length}</span></div>
          <div><b>${reste == null ? "–" : reste}</b><span>jour${reste > 1 ? "s" : ""} d'abonnement restant${reste > 1 ? "s" : ""}</span></div>
        </div>
        ${semaine && p ? `<p class="ea-outil-fait">Vous êtes dans la <b>semaine ${semaine} sur 12</b> du planning de révision. <button class="btn btn-ghost btn-sm" type="button" data-taction="planning">Ouvrir le planning</button></p>` : ""}
        <h4>Les huit dernières semaines</h4>
        <div class="ea-calendrier" aria-label="Jours de révision des huit dernières semaines">${cases.map(d => `<i class="${actifs.has(d) ? "ea-actif" : ""}" title="${dateFr(d)}"></i>`).join("")}</div>
        ${progressionHTML()}
        ${notes.length ? `<h4>Vos dernières notes (agent de révision)</h4><p>${notes.map(e => `<span class="ea-tb-note">${noteFr(e.note)}/20</span>`).join(" ")}</p>` : ""}
        <h4>Vos badges</h4>
        <div class="ea-badges">${badges().map(([t, d, ok]) => `<div class="${ok ? "ea-badge-ok" : ""}"><b>${ok ? "★" : "☆"} ${t}</b><span>${d}</span></div>`).join("")}</div>
        ${attestationHTML()}
      </div>`;
    poserFiligrane(corps, marque);
    corps.onclick = e => {
      const a = e.target.closest("[data-taction]");
      if (a && a.dataset.taction === "planning" && p) ouvrirContenu(p, marque);
      if (a && a.dataset.taction === "reviser") outilRevision(corps, marque, a.dataset.m);
      if (a && a.dataset.taction === "attestation") imprimerAttestation();
    };
    corps.onsubmit = async e => {
      e.preventDefault();
      const v = $("#eaDateConcours", corps).value || null;
      const { error } = await client.from("profils").update({ date_concours: v }).eq("id", etat.uid);
      if (error) { toast(messageErreur(error)); return; }
      etat.profil.date_concours = v;
      toast(v ? "Date du concours enregistrée." : "Date du concours effacée.");
      outilTableau(corps, marque);
      majOutils();
    };
  }

  /* ---------- Concours blanc ---------- */
  // Épreuve à date et heure fixes (table concours_blancs, créée depuis l'administration). Le sujet n'arrive qu'au début ;
  // la copie s'enregistre toutes les 30 secondes et part d'elle-même à la fin. Après la fin, la copie rendue est
  // corrigée et notée par l'agent de révision, telle quelle ; la base retient la note et calcule le rang (anonyme).
  let blancs = [];
  const heureFr = d => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const jourHeure = d => `${dateFr(d)} à ${heureFr(d)}`;
  const dureeTxt = m => m % 60 ? `${Math.floor(m / 60) ? Math.floor(m / 60) + " h " : ""}${m % 60} min` : `${m / 60} h`;
  const restant = ms => { const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), x = t % 60; return `${h ? h + " h " : ""}${String(m).padStart(h ? 2 : 1, "0")} min ${String(x).padStart(2, "0")} s`; };
  async function chargerBlancs() { const r = await client.rpc("mes_concours_blancs"); blancs = r.error ? [] : r.data || []; }
  // Épreuve mise en avant : en cours, sinon la prochaine, sinon la plus récente
  function blancEnVue() {
    const t = Date.now();
    return blancs.find(b => new Date(b.debut) <= t && t <= new Date(b.fin)) ||
      [...blancs].filter(b => new Date(b.debut) > t).sort((x, y) => new Date(x.debut) - new Date(y.debut))[0] || blancs[0] || null;
  }
  function carteBlanc() {
    const b = blancEnVue(); if (!b) return "";
    const t = Date.now(), debut = new Date(b.debut), fin = new Date(b.fin);
    const texte = t < debut ? `${esc(b.titre)}, le ${jourHeure(b.debut)}.` : t <= fin ? `${esc(b.titre)} : l'épreuve est en cours, jusqu'à ${heureFr(b.fin)}.` : b.note != null ? `${esc(b.titre)} : ${noteFr(b.note)}/20, rang ${b.rang} sur ${b.notes}.` : `${esc(b.titre)} : épreuve terminée, ${agent && agent.acces && agent.actif ? "faites corriger votre copie" : "lisez le corrigé-type"}.`;
    return `<button class="ea-outil-carte" type="button" data-outil="blanc"><b>Concours blanc</b><span>${texte}</span><small>${EXERCICES[b.exercice] || ""}, ${dureeTxt(b.duree_minutes)}, en conditions réelles</small></button>`;
  }
  // Classement général (espace VIP, classement_blancs) : moyenne sur les concours blancs notés des douze derniers mois,
  // sans aucun nom ; seule la ligne de l'abonné est signalée.
  const moyFr = n => Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  function classementHTML(d) {
    if (!d.participants) return `<h4>Classement général <span class="ea-vip-marque">VIP</span></h4><p class="ea-vide">Aucune copie notée sur les douze derniers mois : le classement s'ouvrira avec les premières notes.</p>`;
    const m = d.moi, tranches = ["moins de 8", "8 à 10", "10 à 12", "12 à 14", "14 à 16", "16 et plus"];
    const max = Math.max(...d.repartition, 1);
    const tete = d.tete.map(x => `<tr${x.moi ? ` class="ea-classement-moi"` : ""}><td>${x.rang}${x.rang === 1 ? "er" : "e"}</td><td>${x.moi ? "Vous" : "Anonyme"}</td><td>${moyFr(x.moyenne)}/20</td><td>${x.n} épreuve${x.n > 1 ? "s" : ""}</td></tr>`).join("");
    const parcours = d.parcours.map(x => `<li>${esc(x.titre)}, ${dateFr(x.debut)} : <b>${noteFr(x.note)}/20</b>, rang ${x.rang} sur ${x.notes}</li>`).join("");
    return `<h4>Classement général <span class="ea-vip-marque">VIP</span></h4>
      <p>${d.participants} candidat${d.participants > 1 ? "s" : ""} classé${d.participants > 1 ? "s" : ""} sur ${d.epreuves} épreuve${d.epreuves > 1 ? "s" : ""} notée${d.epreuves > 1 ? "s" : ""} en douze mois, par moyenne des notes.</p>
      ${m ? `<div class="ea-blanc-note"><b>${m.rang}${m.rang === 1 ? "er" : "e"}</b><span>sur ${d.participants}, avec ${moyFr(m.moyenne)}/20 de moyenne sur ${m.n} épreuve${m.n > 1 ? "s" : ""}. ${m.rang <= Math.ceil(d.participants / 10) ? "Vous êtes dans les 10 % de tête." : m.rang <= Math.ceil(d.participants / 4) ? "Vous êtes dans le premier quart." : ""}</span></div>` : `<p>Faites corriger une copie de concours blanc : votre moyenne entrera dans le classement.</p>`}
      <div class="ea-classement-table"><table><caption class="sr-only">Tête du classement</caption><thead><tr><th scope="col">Rang</th><th scope="col">Candidat</th><th scope="col">Moyenne</th><th scope="col">Notes</th></tr></thead><tbody>${tete}</tbody></table></div>
      <p class="ea-aide">Répartition des moyennes</p>
      <ul class="ea-classement-barres">${d.repartition.map((n, i) => `<li><span>${tranches[i]}</span><i style="width:${Math.round(n / max * 100)}%"></i><b>${n}</b></li>`).join("")}</ul>
      ${parcours ? `<p class="ea-aide">Vos épreuves</p><ul class="ea-oral-liste">${parcours}</ul>` : ""}`;
  }
  function outilBlanc(corps, marque, id) {
    const b = id ? blancs.find(x => x.id === id) : blancEnVue();
    if (!b) { corps.innerHTML = `<p class="ea-vide">Aucun concours blanc pour le moment.</p>`; return; }
    let minuterie = null, sauvegarde = null, envoye = false;
    arretOutil = () => { clearInterval(minuterie); clearInterval(sauvegarde); };
    const autres = blancs.filter(x => x !== b);
    const tete = `<p class="ea-rev-tete"><span>${EXERCICES[b.exercice] || ""}${b.matiere ? ", " + esc(b.matiere) : ""}</span><span>${jourHeure(b.debut)}, ${dureeTxt(b.duree_minutes)}</span></p><h4>${esc(b.titre)}</h4>`;
    const pied = autres.length ? `<h4>Autres épreuves</h4><ul class="ea-oral-liste">${autres.map(x => `<li><button type="button" data-blanc="${x.id}">${esc(x.titre)}, ${dateFr(x.debut)}</button></li>`).join("")}</ul>` : "";
    const t = Date.now(), debut = new Date(b.debut), fin = new Date(b.fin), limite = fin.getTime() + 5 * 60000;
    const sujetHTML = b.sujet ? `<div class="ea-blanc-sujet">${mettreEnForme(b.sujet)}</div>` : "";
    if (t < debut) {
      corps.innerHTML = `<div class="ea-outil">${tete}<p>Le sujet s'affichera ici le <b>${jourHeure(b.debut)}</b>. Vous aurez ${dureeTxt(b.duree_minutes)}, comme au concours : préparez de quoi écrire au brouillon, puis saisissez votre copie dans l'espace prévu. Elle s'enregistre seule et part automatiquement à la fin.</p>
        <p class="ea-blanc-chrono">Début dans <b id="eaBlancChrono">${restant(debut - t)}</b></p>${pied}</div>`;
      minuterie = setInterval(() => { const r = new Date(b.debut) - Date.now(); if (r <= 0) { arretOutil(); chargerBlancs().then(() => outilBlanc(corps, marque, b.id)); return; } const c = $("#eaBlancChrono"); if (c) c.textContent = restant(r); }, 1000);
      corps.onclick = ouvrirAutre;
    } else if (t <= limite && !b.rendue_le) {
      corps.innerHTML = `<div class="ea-outil">${tete}${sujetHTML}
        <p class="ea-blanc-chrono">Temps restant : <b id="eaBlancChrono">${restant(fin - t)}</b></p>
        <label class="ea-blanc-label" for="eaBlancCopie">Votre copie</label>
        <textarea class="ea-blanc-copie" id="eaBlancCopie" rows="18" maxlength="40000" spellcheck="true">${esc(b.copie || "")}</textarea>
        <p class="ea-blanc-etat" id="eaBlancEtat" aria-live="polite">${b.copie ? "Copie reprise là où vous l'aviez laissée." : "La copie s'enregistre toutes les 30 secondes."}</p>
        <div class="ea-outil-boutons"><button class="btn btn-gold" type="button" data-bl="rendre">Rendre ma copie</button></div></div>`;
      const zone = $("#eaBlancCopie"), etatTxt = $("#eaBlancEtat");
      let dernier = zone.value;
      const enregistrer = async rendre => {
        if (envoye) return;
        if (!rendre && zone.value === dernier) return;
        const texte = zone.value;
        const { error } = await client.rpc("enregistrer_copie_blanc", { p_concours: b.id, p_copie: texte, p_rendre: !!rendre });
        if (error) { etatTxt.textContent = messageErreur(error); return; }
        dernier = texte; b.copie = texte;
        etatTxt.textContent = `Enregistrée à ${heureFr(new Date())}.`;
        if (rendre) { envoye = true; clearInterval(minuterie); clearInterval(sauvegarde); b.rendue_le = new Date().toISOString(); toast("Copie rendue."); outilBlanc(corps, marque, b.id); }
      };
      sauvegarde = setInterval(() => enregistrer(false), 30000);
      // Fermeture de la visionneuse pendant l'épreuve : dernier enregistrement
      arretOutil = () => { clearInterval(minuterie); clearInterval(sauvegarde); enregistrer(false); };
      minuterie = setInterval(() => { const r = new Date(b.fin) - Date.now(); const c = $("#eaBlancChrono"); if (c) c.textContent = r > 0 ? restant(r) : "temps écoulé"; if (r <= 0) enregistrer(true); }, 1000);
      corps.onclick = e => { if (e.target.closest("[data-bl=rendre]") && confirm("Rendre votre copie maintenant ? Vous ne pourrez plus la modifier.")) enregistrer(true); else ouvrirAutre(e); };
      return;
    } else {
      const ouvert = agent && agent.acces && (agent.actif || etat.admin);
      const copie = (b.copie || "").trim();
      let resultat;
      if (!copie) resultat = `<p class="ea-vide">Vous n'avez pas rendu de copie pour cette épreuve.</p>`;
      else if (t <= fin) resultat = `<p>Copie rendue. La correction s'ouvre à la fin de l'épreuve, à ${heureFr(b.fin)}.</p>`;
      else if (b.note != null) resultat = `<div class="ea-blanc-note"><b>${noteFr(b.note)}/20</b><span>Rang ${b.rang} sur ${b.notes} ${b.notes > 1 ? "copies notées" : "copie notée"}. Moyenne ${noteFr(b.moyenne)}, meilleure note ${noteFr(b.meilleure)}.</span></div>${echanges.some(x => x.sujet && x.sujet.trim() === (b.sujet || "").trim() && x.note != null) ? `<div class="ea-outil-boutons"><button class="btn btn-ghost" type="button" data-bl="voir">Relire la correction</button></div>` : ""}`;
      else if (copie.length < 200) resultat = `<p>Votre copie est trop courte pour être corrigée par l'agent (200 caractères au moins).</p>`;
      else if (!ouvert) resultat = `<p>${agent && agent.acces ? "La correction notée par l'agent de révision n'est pas encore ouverte." : "La correction notée par l'agent de révision est réservée à l'abonnement VIP."} Comparez votre copie au corrigé-type et notez-la vous-même avec sa grille d'auto-évaluation.</p>`;
      else resultat = `<p>L'épreuve est terminée. Faites corriger et noter votre copie, telle que vous l'avez rendue, par l'agent de révision. Votre note entre ensuite dans le classement.</p><div class="ea-outil-boutons"><button class="btn btn-gold" type="button" data-bl="corriger">Faire corriger ma copie</button></div><p class="ea-agent-progres" id="eaBlancProgres"></p>`;
      corps.innerHTML = `<div class="ea-outil">${tete}${sujetHTML}${copie ? `<h4>Votre copie</h4><div class="ea-blanc-rendue">${mettreEnForme(copie)}</div>` : ""}${resultat}<div id="eaBlancCorrige"></div><div class="ea-classement" id="eaBlancClassement"></div>${pied}</div>`;
      const zc = $("#eaBlancClassement");
      if (etat.vip) client.rpc("classement_blancs").then(r => { if (!r.error && r.data && zc.isConnected) zc.innerHTML = classementHTML(r.data); });
      else {
        zc.innerHTML = `<p class="ea-classement-vip"><span class="ea-vip-marque">VIP</span> Le classement général des concours blancs, votre moyenne et votre rang sur douze mois sont réservés à l'espace VIP. <a href="#eaVip" data-fermer-visionneuse>Découvrir le VIP</a></p>`;
        $("[data-fermer-visionneuse]", zc).addEventListener("click", () => fermerVisionneuse());
      }
      // Corrigé-type de l'épreuve, publié à sa fin (concours_blancs.corrige_id, livré par corrige_blanc)
      let corrige = null;
      if (t > fin) client.rpc("corrige_blanc", { p_concours: b.id }).then(async r => {
        if (r.error || !r.data) return;
        corrige = contenus.find(x => x.id === r.data);
        if (!corrige) { const q = await client.from("contenus").select("id, titre, description, type, fichier, texte, lien, concours, matiere, publie_le, vip, avant_premiere, video_ouverte").eq("id", r.data).maybeSingle(); corrige = q.data; }
        const z = $("#eaBlancCorrige");
        if (corrige && z) z.innerHTML = `<div class="ea-outil-boutons"><button class="btn btn-navy" type="button" data-bl="corrige">Lire le corrigé-type et sa grille</button></div>`;
      });
      corps.onclick = async e => {
        const a = e.target.closest("[data-bl]");
        if (a && a.dataset.bl === "corrige" && corrige) { arretOutil(); ouvrirContenu(corrige, marque); return; }
        if (a && a.dataset.bl === "voir") { const x = echanges.find(y => y.sujet && y.sujet.trim() === (b.sujet || "").trim() && y.note != null); if (x) ouvrirEchange(x); return; }
        if (a && a.dataset.bl === "corriger") {
          const { data: { session } } = await client.auth.getSession();
          if (!session) { afficher(); return; }
          a.disabled = true; agentEnCours = true;
          const prog = $("#eaBlancProgres");
          prog.textContent = "Correction en cours. Comptez une à deux minutes et gardez la page ouverte.";
          const d = { exercice: b.exercice, mode: "correction", matiere: b.matiere || "", sujet: b.sujet, copie };
          const { fin: f, erreur } = await appelAgent(d, session, n => { prog.textContent = `Correction en cours, ${n.toLocaleString("fr-FR")} mots…`; });
          agentEnCours = false;
          if (erreur) { a.disabled = false; prog.textContent = erreur; return; }
          const ech = noterEchange(d, f);
          const r = await client.rpc("noter_copie_blanc", { p_concours: b.id, p_echange: f.id });
          if (r.error) toast(messageErreur(r.error));
          await chargerBlancs();
          majOutils();
          ouvrirEchange(ech);
          return;
        }
        ouvrirAutre(e);
      };
    }
    function ouvrirAutre(e) { const o = e.target.closest("[data-blanc]"); if (o) { arretOutil(); outilBlanc(corps, marque, Number(o.dataset.blanc)); } }
  }

  // Épreuves blanches en accès libre (page concours-blancs/), au concours de l'abonné : le cycle supérieur par défaut,
  // les autres cycles s'ouvrent depuis la page
  const BLANCS_DU_CONCOURS = { infj: "magistrature", greffe: "greffe_cs", penitentiaire: "penitentiaire_cs", eppjej: "eppjej_cs", ena: "ena_cs" };
  let nbEpreuvesBlanches = null;
  async function chargerEpreuvesBlanches() {
    const id = BLANCS_DU_CONCOURS[etat.profil && etat.profil.concours];
    nbEpreuvesBlanches = null;
    if (!id) return;
    const r = await client.rpc("epreuves_blanches_liste", { p_concours: id });
    nbEpreuvesBlanches = r.error ? null : (r.data || []).length;
  }
  function carteEpreuvesBlanches() {
    const id = BLANCS_DU_CONCOURS[etat.profil && etat.profil.concours];
    const lien = `${ROOT}concours-blancs/${id ? `?concours=${id}` : ""}`;
    const texte = id && nbEpreuvesBlanches ? `${nbEpreuvesBlanches} épreuves blanches ${id === "magistrature" ? "de la magistrature" : `du concours ${esc(nomConcours(etat.profil.concours))}`}, chronométrées.` : "Des séries complètes pour chaque concours, chronométrées.";
    return `<a class="ea-outil-carte" href="${lien}"><b>Épreuves blanches</b><span>${texte}</span><small>Corrigé dès la copie rendue</small></a>`;
  }

  const OUTILS = {
    blanc: ["Concours blanc", outilBlanc],
    revision: ["Révision du jour", outilRevision],
    oral: ["Simulateur de grand oral", outilOral],
    sujet: ["Sujet de la semaine", outilSujet],
    tableau: ["Mon tableau de bord", outilTableau],
    cartes: ["Articles à savoir par cœur", outilCartes],
    plan: ["Mon plan de révision", outilPlan]
  };
  function outilsHTML() {
    const aFaire = seance(null).length, oral = oralQuestions.length, c = sujetSemaine(), j = joursAvant(), s = stats || { serie: 0 };
    const carte = (id, titre, texte, pied) => `<button class="ea-outil-carte" type="button" data-outil="${id}"><b>${titre}</b><span>${texte}</span><small>${pied}</small></button>`;
    return `<div class="ea-outils" id="eaOutils">
        ${carteBlanc()}
        ${carteEpreuvesBlanches()}
        ${toutesQuestions().length ? carte("revision", "Révision du jour", aFaire ? `${aFaire} question${aFaire > 1 ? "s" : ""} de QCM à travailler aujourd'hui.` : "Tout est à jour pour aujourd'hui.", "Méthode des boîtes, quelques minutes par jour") : ""}
        ${etat.vip ? carte("cartes", "Articles à savoir par cœur", cartesArt ? `${seanceCartes(null).length} carte${seanceCartes(null).length > 1 ? "s" : ""} à réciter aujourd'hui.` : "Le texte exact des articles que les correcteurs attendent.", "Espace VIP, méthode des boîtes")
          : `<button class="ea-outil-carte ea-outil-vip" type="button" data-vip-teaser><b>Articles à savoir par cœur <span class="ea-vip-marque">VIP</span></b><span>Le texte exact de 169 articles, à réciter par répétition espacée.</span><small>Réservé à l'espace VIP</small></button>`}
        ${etat.vip ? carte("plan", "Mon plan de révision", j != null && j >= 0 ? `J-${j} : votre programme de la semaine est prêt.` : "Indiquez la date de votre concours : le plan se construit tout seul.", "Espace VIP, semaine par semaine")
          : `<button class="ea-outil-carte ea-outil-vip" type="button" data-vip-teaser><b>Mon plan de révision <span class="ea-vip-marque">VIP</span></b><span>Votre programme semaine par semaine jusqu'au concours, coché au fil de vos lectures.</span><small>Réservé à l'espace VIP</small></button>`}
        ${oral ? carte("oral", "Grand oral", `${oral} questions du jury, avec chrono et enregistrement.`, "Préparation 1 min, réponse 3 min") : ""}
        ${c ? carte("sujet", "Sujet de la semaine", esc(c.titre), "Nouveau sujet chaque lundi") : ""}
        ${carte("tableau", "Mon tableau de bord", `${s.serie} jour${s.serie > 1 ? "s" : ""} de révision d'affilée${j != null && j >= 0 ? `, J-${j} avant le concours` : ""}.`, "Progression, planning et badges")}
      </div>`;
  }
  // Pour bien commencer : trois premiers gestes, cochés d'après l'usage réel. L'encadré disparaît quand tout est fait
  // ou quand l'abonné le masque (mémorisé sur cet appareil)
  const CLE_DEMARRAGE = "ea-demarrage-masque";
  const demarrageMasque = () => { try { return localStorage.getItem(CLE_DEMARRAGE) === "1"; } catch (e) { return false; } };
  function demarrageHTML() {
    if (!etat.abo.actif || !stats || demarrageMasque()) return "";
    const etapes = [
      [Number(stats.contenus_lus) > 0, "Ouvrir un document de votre bibliothèque", "Un ouvrage, un sujet corrigé ou un texte officiel, dans l'onglet Bibliothèque.", `<button class="btn btn-ghost btn-sm" type="button" data-demarrage="biblio">Voir la bibliothèque</button>`],
      [Number(stats.qcm_bonnes) + Number(stats.qcm_erreurs) > 0, "Faire votre première révision du jour", "Quelques questions de QCM, qui reviendront ensuite au bon moment.", toutesQuestions().length ? `<button class="btn btn-ghost btn-sm" type="button" data-outil="revision">Commencer</button>` : ""],
      [!!(etat.profil && etat.profil.date_concours), "Indiquer la date de votre concours", "Votre tableau de bord affiche alors le compte à rebours et un planning.", `<button class="btn btn-ghost btn-sm" type="button" data-outil="tableau">Indiquer la date</button>`]
    ];
    const faites = etapes.filter(x => x[0]).length;
    if (faites === etapes.length) return "";
    return `<section class="ea-demarrage" id="eaDemarrage" aria-labelledby="eaDemTitre">
        <div class="ea-demarrage-tete"><h3 id="eaDemTitre">Pour bien commencer</h3><span>${faites} sur ${etapes.length}</span>
          <button class="ea-demarrage-masquer" type="button" data-demarrage="masquer">Masquer</button></div>
        <ol>${etapes.map(([fait, titre, aide, action]) => `<li${fait ? ` class="fait"` : ""}><span class="ea-demarrage-coche" aria-hidden="true">${fait ? "✓" : ""}</span>
          <span><b>${titre}</b>${fait ? `<small>C'est fait.</small>` : `<small>${aide}</small>`}</span>${fait ? "" : action}</li>`).join("")}</ol>
      </section>`;
  }
  // Parrainage : code reçu par lien (espace-abonnes/?parrain=CODE), gardé le temps de la visite ; encadré de l'abonné
  const CLE_PARRAIN = "ea-parrain";
  function codeParrainRecu() {
    const q = new URLSearchParams(location.search).get("parrain");
    try {
      if (q) sessionStorage.setItem(CLE_PARRAIN, q.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12));
      return sessionStorage.getItem(CLE_PARRAIN) || "";
    } catch (e) { return q || ""; }
  }
  // Invitation à installer le site (visible seulement si le navigateur le propose, ou sur iPhone : app.js, style.css)
  const installerHTML = () => `<div class="ea-installer"><p><b>Installez l'application Sésame et SAJ</b> : votre espace s'ouvre d'un geste depuis l'écran d'accueil, comme une application.</p>
      <button class="btn btn-gold btn-sm" type="button" data-install>Installer</button>
      <p class="ea-installer-ios">Sur iPhone : dans Safari, touchez le bouton de partage, puis « Sur l'écran d'accueil ».</p></div>`;
  // Notifications sur le téléphone (Web Push) : une notification à la sortie de chaque vidéo du jour. L'abonnement du
  // navigateur est rangé dans push_abonnements ; la fonction notifications envoie à 19 h. Absent si le navigateur ne
  // sait pas recevoir de notifications (sur iPhone : seulement depuis l'application installée sur l'écran d'accueil).
  const pushPossible = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
  const notifHTML = () => pushPossible() && Notification.permission !== "denied" ? `<div class="ea-installer ea-notif" id="eaNotif"><p><b>Notifications</b> : soyez prévenu sur ce téléphone à la sortie de chaque vidéo du jour, à 19 h.</p>
      <button class="btn btn-navy btn-sm" type="button" data-notif="activer">Activer les notifications</button></div>` : "";
  const base64Octets = t => { const p = "=".repeat((4 - t.length % 4) % 4), b = atob((t + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  async function majNotif() {
    const z = $("#eaNotif");
    if (!z || !pushPossible()) return;
    try {
      const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") z.innerHTML = `<p><b>Notifications activées</b> sur cet appareil : vous êtes prévenu à la sortie de chaque vidéo du jour.</p><button class="btn btn-ghost btn-sm" type="button" data-notif="couper">Désactiver</button>`;
    } catch (e) { /* sans service worker */ }
  }
  async function basculerNotif(action) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (action === "couper") {
        const sub = await reg.pushManager.getSubscription();
        if (sub) { await client.from("push_abonnements").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
        toast("Notifications désactivées sur cet appareil.");
        const z = $("#eaNotif"); if (z) z.outerHTML = notifHTML();
        return;
      }
      if (await Notification.requestPermission() !== "granted") { toast("Notifications refusées : vous pouvez les autoriser dans les réglages du navigateur."); return; }
      const { data: cle, error } = await client.rpc("push_cle_publique");
      if (error || !cle) throw error || new Error("clé absente");
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Octets(cle) });
      const j = sub.toJSON();
      const { error: e2 } = await client.from("push_abonnements").insert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
      if (e2 && e2.code !== "23505") throw e2;
      toast("Notifications activées.");
      majNotif();
    } catch (e) { toast("Activation impossible sur ce navigateur pour le moment."); }
  }
  // Compteur (mon_parrainage) : amis inscrits avec le code, amis abonnés (récompensés), jours gagnés
  let parrainage = null;
  const lienParrain = code => `${new URL(ROOT + "espace-abonnes/", location.href).href}?parrain=${code}#inscription`;
  function parrainageHTML() {
    const code = etat.profil && etat.profil.code_parrain;
    if (!code || !etat.abo.actif) return "";
    const msg = `Je prépare mes concours avec l'espace abonnés des Cours Sésame et SAJ : sujets corrigés, fiches de révision, QCM, textes officiels et concours blancs, dès 500 FCFA la journée. Inscris-toi avec mon code ${code} :\n${lienParrain(code)}`;
    const p = parrainage || { inscrits: 0, abonnes: 0, jours: 0 };
    return `<section class="ea-parrainage" id="eaParrainage"><div class="ea-parrainage-texte"><h3>Parrainez un ami, gagnez 7 jours</h3>
        <p>Votre code : <b class="ea-code">${esc(code)}</b>. Votre ami l'indique en créant son compte, ou ouvre simplement votre lien. Dès son premier abonnement payé, <b>7 jours vous sont offerts</b>, ajoutés à la suite de votre abonnement. Sans limite : 4 amis abonnés, c'est près d'un mois gratuit.</p>
        <ul class="ea-parrainage-compteur"><li><b>${p.inscrits}</b>${p.inscrits > 1 ? "amis inscrits" : "ami inscrit"}</li><li><b>${p.abonnes}</b>${p.abonnes > 1 ? "amis abonnés" : "ami abonné"}</li><li><b>${p.jours}</b>${p.jours > 1 ? "jours gagnés" : "jour gagné"}</li></ul></div>
        <div class="ea-parrainage-boutons"><a class="btn btn-wa btn-sm" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icone("i-wa")}Inviter sur WhatsApp</a>
        <button class="btn btn-ghost btn-sm" type="button" data-copier-lien="${esc(lienParrain(code))}">Copier mon lien</button></div>
      </section>`;
  }
  async function majOutils() {
    try { const r = await client.rpc("mes_statistiques"); if (!r.error) stats = r.data; } catch (e) { /* hors ligne */ }
    const jb = $("#eaJour");
    if (jb) jb.outerHTML = jourHTML();
    const b = $("#eaOutils"), d = $("#eaDemarrageZone");
    if (d) d.innerHTML = demarrageHTML();
    if (b) b.outerHTML = outilsHTML();
  }
  const ouvrirOutil = id => ouvrirContenu({ outil: OUTILS[id][1], titre: OUTILS[id][0], type: "texte" }, marqueLecteur());

  /* ---------- Espace connecté : quatre onglets ---------- */
  // Aujourd'hui (programme du jour, reprise, premiers pas), Bibliothèque, Outils (révision, concours blancs, copie du mois),
  // Mon compte (abonnement, VIP, parrainage, réglages). Menu fixé en bas de l'écran sur téléphone, en haut sur ordinateur.
  // L'onglet ouvert est gardé le temps de la visite ; l'adresse #bibliotheque, #outils ou #compte ouvre l'onglet voulu.
  const ICONES_VUE = {
    jour: '<path d="M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/><circle cx="12" cy="12" r="4"/>',
    bibliotheque: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10v16H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M10 4h4.5A1.5 1.5 0 0 1 16 5.5V20h-6"/><path d="m16 6 3.2-.9a1 1 0 0 1 1.2.7l.6 2.1-4.9 1.4"/>',
    outils: '<path d="M9 11 4 6l2-2 5 5"/><path d="m14 4 6 6-9.5 9.5H4.5v-6z"/>',
    compte: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
  };
  const VUES = [["jour", "Aujourd'hui"], ["bibliotheque", "Bibliothèque"], ["outils", "Outils"], ["compte", "Mon compte"]];
  const CLE_VUE = "ea-vue";
  let vue = null;
  const vueValide = v => VUES.some(x => x[0] === v);
  function vueInitiale() {
    const h = location.hash.slice(1);
    if (vueValide(h)) return h;
    if (h === "eaVip") return "compte";
    if (vue) return vue;
    try { const v = sessionStorage.getItem(CLE_VUE); if (vueValide(v)) return v; } catch (e) { /* stockage indisponible */ }
    return "jour";
  }
  const navHTML = () => `<nav class="ea-nav" aria-label="Rubriques de l'espace abonnés">${VUES.map(([id, nom]) => `<button type="button" data-vers-vue="${id}"${vue === id ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONES_VUE[id]}</svg><span>${nom}</span></button>`).join("")}</nav>`;
  function montrerVue(v, defiler) {
    if (!vueValide(v)) v = "jour";
    vue = v;
    try { sessionStorage.setItem(CLE_VUE, v); } catch (e) { /* stockage indisponible */ }
    $$(".ea-vue", racine).forEach(z => { z.hidden = z.dataset.vue !== v; });
    $$(".ea-nav [data-vers-vue]", racine).forEach(b => { if (b.dataset.versVue === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    if (defiler) racine.scrollIntoView({ block: "start" });
  }
  // En-tête de l'espace connecté : prénom, état de l'abonnement en une ligne
  function enteteHTML() {
    const { profil, abo, admin } = etat, essai = etat.essai || {};
    const j = abo.actif ? joursJusqua(abo.fin) : null;
    const ligne = !abo.actif ? (admin ? "Vous voyez l'espace tel que vos abonnés le voient." : "")
      : essai.en_cours ? `Essai gratuit ouvert jusqu'au ${dateFr(abo.fin)} au soir`
      : `Accès ouvert jusqu'au ${dateFr(abo.fin)}${j <= JOURS_RENOUVELLEMENT ? `, ${j <= 0 ? "dernier jour" : `plus que ${j} jour${j > 1 ? "s" : ""}`}` : ""}`;
    return `<header class="ea-tete">
        <div><span class="eyebrow">${admin && !abo.actif ? "Administrateur" : "Espace abonnés"}</span>
        <h2>Bonjour${profil.prenom ? " " + esc(profil.prenom) : ""}</h2>
        ${ligne ? `<p>${ligne}${etat.vip ? ` <span class="ea-vip-marque">VIP</span>` : ""}</p>` : ""}</div>
        ${admin ? `<a class="btn btn-gold btn-sm" href="${ROOT}espace-abonnes/admin/">Administration</a>` : ""}
      </header>`;
  }
  // Encart VIP de l'onglet Aujourd'hui (abonné en formule normale) : ce que le VIP ajoute, renvoi vers l'onglet Mon compte
  function vipEncartHTML() {
    if (!etat.abo.actif || etat.vip || (etat.essai || {}).en_cours || !tarifsVip().length) return "";
    const o = contenus.filter(c => rubrique(c) === "ouvrages" && verrouille(c)).length;
    const v = contenus.filter(c => c.type === "video" && !c.video_ouverte).length;
    return `<button class="ea-vip-encart" type="button" data-vers-vue="compte" data-vers-ancre="eaVip">
        <span class="ea-vip-marque">VIP</span>
        <b>${o ? `${o} ouvrage${o > 1 ? "s" : ""} complet${o > 1 ? "s" : ""}` : "Les ouvrages complets"}${v ? `, ${v} vidéos réservées` : ""}${etat.copies ? "" : " et la copie corrigée du mois"}</b>
        <span>Découvrir l'espace VIP${icone("i-arrow")}</span>
      </button>`;
  }
  // Statut détaillé : dans l'onglet Aujourd'hui quand il demande un geste (renouvellement proche, essai), sinon dans Mon compte
  const statutUrgent = () => etat.abo.actif && ((etat.essai || {}).en_cours || joursJusqua(etat.abo.fin) <= JOURS_RENOUVELLEMENT);

  // Compte associé : marque lue par associe.js, qui masque sur tout le site les rubriques que ce compte n'ouvre pas
  function marquerAssocie() {
    const oui = !!(etat.session && etat.associe && !etat.abo.actif && !etat.admin);
    try { if (oui) localStorage.setItem("sesame-associe", "1"); else localStorage.removeItem("sesame-associe"); } catch (e) { /* stockage indisponible */ }
    document.documentElement.classList.toggle("compte-associe", oui);
  }

  async function afficher(onglet) {
    racine.setAttribute("aria-busy", "true");
    try {
      etat = await chargerEtat();
      marquerAssocie();
    } catch (e) {
      racine.innerHTML = `<div class="ea-carte-info"><h3>L'espace abonnés est momentanément indisponible.</h3><p>${esc(messageErreur(e))}</p><button class="btn btn-navy" type="button" id="eaReessayer">Réessayer</button></div>`;
      $("#eaReessayer").addEventListener("click", () => afficher());
      racine.removeAttribute("aria-busy");
      return;
    }
    if (etat.codeAttendu) {
      racine.removeAttribute("aria-busy");
      await formulaireCode(racine);
      return afficher();
    }
    document.body.classList.toggle("ea-connecte", false);
    if (!etat.session) {
      memoLecture = null; favoris = null; vuAvant = null; qcmFiche = null; noterFiche = null;
      racine.innerHTML = `<div class="ea-accueil">${formulairesHTML(onglet || (!avisAppareil && location.hash === "#inscription" ? "inscription" : "connexion"))}${await apercuHTML()}</div>`;
      brancherFormulaires();
    } else if (etat.abo.actif || etat.admin) {
      const [{ data, error }] = await Promise.all([
        client.from("contenus").select("id, titre, description, type, fichier, texte, lien, concours, matiere, publie_le, vip, avant_premiere, video_ouverte").eq("publie", true).order("publie_le", { ascending: false }),
        chargerAgent().catch(() => { agent = null; }),
        chargerOutils().catch(() => { /* outils indisponibles : la bibliothèque reste accessible */ }),
        chargerCopies().catch(() => { mesCopies = []; })
      ]);
      contenus = error ? [] : data;
      if (etat.abo.actif) { try { const r = await client.rpc("mon_parrainage"); parrainage = r.error ? null : r.data; } catch (e) { parrainage = null; } }
      // Visite précédente sur cet appareil : relevée une fois par chargement de la page, puis remplacée
      if (vuAvant === null) { const v = lu(cleAbonne("visite"), 0); vuAvant = v ? new Date(v) : false; ecrit(cleAbonne("visite"), Date.now()); }
      memoLecture = (c, page) => { if (c && c.id) ecrit(cleAbonne("reprise"), { id: c.id, page: Number(page) || 1 }); };
      favoris = crochetFavoris;
      qcmFiche = n => toutesQuestions().filter(x => x.q.fiche === n);
      noterFiche = (x, juste) => { if (x) enregistrerReponse(x, juste); };
      vue = vueInitiale();
      document.body.classList.add("ea-connecte");
      const urgent = statutUrgent(), statut = etat.abo.actif ? statutHTML() : "";
      const zone = (id, html) => `<div class="ea-vue" data-vue="${id}"${vue === id ? "" : " hidden"}>${html}</div>`;
      racine.innerHTML = enteteHTML() + navHTML()
        + zone("jour", await datesHTML() + await annoncesHTML() + (urgent ? statut : "") + jourHTML() + repriseHTML()
          + `<div id="eaDemarrageZone">${demarrageHTML()}</div>` + notifHTML() + vipEncartHTML())
        + zone("bibliotheque", bibliothequeHTML())
        + zone("outils", copiesHTML() + outilsHTML() + agentHTML())
        + zone("compte", (urgent ? "" : statut) + vipHTML() + parrainageHTML() + installerHTML() + compteHTML(true));
      brancherCompte();
      majNotif();
      if (location.hash === "#eaVip") { const v = $("#eaVip"); if (v) v.scrollIntoView({ block: "start" }); }
    } else if (etat.associe) {
      // Associé : la base ne lui livre que ses rubriques (contenu_associe). Ni offre d'abonnement, ni autres outils
      await chargerOutils().catch(() => { /* progression des QCM indisponible : la bibliothèque reste accessible */ });
      const { data, error } = await client.from("contenus").select("id, titre, description, type, fichier, texte, lien, concours, matiere, publie_le, vip, avant_premiere, video_ouverte").eq("publie", true).order("publie_le", { ascending: false });
      contenus = error ? [] : data;
      qcmFiche = n => toutesQuestions().filter(x => x.q.fiche === n);
      noterFiche = (x, juste) => { if (x) enregistrerReponse(x, juste); };
      if (vuAvant === null) { const v = lu(cleAbonne("visite"), 0); vuAvant = v ? new Date(v) : false; ecrit(cleAbonne("visite"), Date.now()); }
      memoLecture = (c, page) => { if (c && c.id) ecrit(cleAbonne("reprise"), { id: c.id, page: Number(page) || 1 }); };
      favoris = crochetFavoris;
      document.body.classList.add("ea-connecte");
      // Premier affichage : la liste des ouvrages, tous concours confondus
      if (portee === null) { portee = "tous"; if (filtre === "tous") filtre = "ouvrages"; }
      racine.innerHTML = compteHTML() + repriseHTML() + (error ? `<p class="ea-msg" role="alert">${esc(messageErreur(error))}</p>` : bibliothequeHTML());
      brancherCompte();
    } else {
      memoLecture = null; favoris = null; qcmFiche = null; noterFiche = null;
      racine.innerHTML = compteHTML() + await annoncesHTML() + `<div class="ea-accueil ea-accueil-inscrit">${statutHTML()}${await apercuHTML()}</div>`;
      brancherCompte();
    }
    racine.removeAttribute("aria-busy");
    ouvrirRubriqueDemandee();
    if (rubriqueDemandee && !etat.session) setTimeout(() => racine.scrollIntoView({ block: "start" }), 60);
  }

  racine.addEventListener("click", async e => {
    const b = e.target.closest("#eaEssai");
    if (!b || b.disabled) return;
    b.disabled = true;
    const msg = $("#eaEssaiMsg");
    const { error } = await client.rpc("demarrer_essai");
    if (error) {
      b.disabled = false;
      if (msg) msg.textContent = error.message && !/fetch|network/i.test(error.message) ? error.message : "Connexion impossible. Vérifiez votre accès à Internet, puis réessayez.";
      return;
    }
    afficher();
  });

  function brancherFormulaires() {
    $$(".ea-onglets [data-onglet]", racine).forEach(b => b.addEventListener("click", () => {
      const o = b.dataset.onglet;
      $$(".ea-onglets [data-onglet]", racine).forEach(x => x.setAttribute("aria-selected", x === b));
      $("#eaConnexion").hidden = o !== "connexion";
      $("#eaInscription").hidden = o !== "inscription";
      $("#eaOubli").hidden = true;
      history.replaceState(null, "", "#" + o);
      $(o === "connexion" ? "#cEmail" : "#iPrenom").focus();
    }));
    $$("[data-oubli]", racine).forEach(b => b.addEventListener("click", () => {
      const ouvrir = b.dataset.oubli === "ouvrir";
      $("#eaConnexion").hidden = ouvrir;
      $("#eaOubli").hidden = !ouvrir;
      if (ouvrir) { $("#oEmail").value = $("#cEmail").value; $("#oEmail").focus(); } else $("#cEmail").focus();
    }));
    $("#eaOubli").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.currentTarget, msg = $(".ea-msg", f), bouton = $("button[type=submit]", f);
      const email = $("#oEmail").value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = "Indiquez une adresse e-mail valide."; $("#oEmail").focus(); return; }
      bouton.disabled = true; msg.textContent = "Envoi…";
      const { data, error } = await client.functions.invoke("mot-de-passe-oublie", { body: { email } });
      bouton.disabled = false;
      msg.textContent = error ? await erreurFonction(error) : data.message;
    });
    $("#eaConnexion").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.currentTarget, msg = $(".ea-msg", f), bouton = $("button[type=submit]", f);
      const email = $("#cEmail").value.trim(), password = $("#cMdp").value;
      if (!email || !password) { msg.textContent = "Indiquez votre e-mail et votre mot de passe."; return; }
      bouton.disabled = true; msg.textContent = "";
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (!error) await client.rpc("prendre_appareil");
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      avisAppareil = false;
      // Retour à la page d'où vient le candidat (corrigé d'un concours blanc)
      let retour = null;
      try { retour = sessionStorage.getItem("sesame-retour"); sessionStorage.removeItem("sesame-retour"); } catch (err) { /* stockage bloqué */ }
      if (retour && /^concours-blancs\/(#epreuve-\d+)?$/.test(retour)) { location.href = ROOT + retour; return; }
      if (!/^#corrige-/.test(location.hash)) history.replaceState(null, "", location.pathname);
      afficher().then(ouvrirDepuisLien);
    });
    $("#eaInscription").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.currentTarget, msg = $(".ea-msg", f), bouton = $("button[type=submit]", f);
      const d = {
        prenom: $("#iPrenom").value.trim(), nom: $("#iNom").value.trim(), telephone: $("#iTel").value.trim(),
        concours: $("#iConcours").value, email: $("#iEmail").value.trim(), motDePasse: $("#iMdp").value, parrain: $("#iParrain").value.trim()
      };
      const manque = [["#iPrenom", d.prenom], ["#iNom", d.nom], ["#iTel", d.telephone], ["#iEmail", d.email], ["#iMdp", d.motDePasse]].find(x => !x[1]);
      if (manque) { msg.textContent = "Merci de remplir tous les champs."; $(manque[0]).focus(); return; }
      if (d.motDePasse.length < 8) { msg.textContent = "Le mot de passe doit compter au moins 8 caractères."; $("#iMdp").focus(); return; }
      if (!$("#iAccord").checked) { msg.textContent = "Merci de cocher la case d'accord."; $("#iAccord").focus(); return; }
      bouton.disabled = true; msg.textContent = "Création du compte…";
      const { error } = await client.functions.invoke("inscription", { body: d });
      if (error) { bouton.disabled = false; msg.textContent = await erreurFonction(error); return; }
      const r = await client.auth.signInWithPassword({ email: d.email, password: d.motDePasse });
      if (!r.error) await client.rpc("prendre_appareil");
      const dateConcours = $("#iDate").value;
      if (!r.error && dateConcours && r.data.user) await client.from("profils").update({ date_concours: dateConcours }).eq("id", r.data.user.id);
      bouton.disabled = false;
      if (r.error) { msg.textContent = messageErreur(r.error); return; }
      history.replaceState(null, "", location.pathname);
      toast("Compte créé. Bienvenue !");
      afficher();
    });
  }

  function brancherCompte() {
    $("#eaSortir").addEventListener("click", async () => { await client.auth.signOut(); toast("Vous êtes déconnecté."); afficher(); });
    $("#eaMonCompte").addEventListener("click", e => {
      const p = $("#eaPanneau"); p.hidden = !p.hidden; e.currentTarget.setAttribute("aria-expanded", !p.hidden);
    });
    $("#eaConcoursForm").addEventListener("submit", async e => {
      e.preventDefault();
      const msg = $(".ea-msg", e.currentTarget), v = $("#mConcours").value;
      if (!v) { msg.textContent = "Choisissez un concours."; return; }
      const { error } = await client.from("profils").update({ concours: v }).eq("id", etat.uid);
      if (error) { msg.textContent = messageErreur(error); return; }
      etat.profil.concours = v; portee = null; filtre = "tous";
      toast("Concours enregistré.");
      afficher();
    });
    $("#eaTel").addEventListener("submit", async e => {
      e.preventDefault();
      const msg = $(".ea-msg", e.currentTarget), tel = $("#mTel").value.replace(/[^0-9+]/g, "");
      if (!/^\+?[0-9]{8,15}$/.test(tel)) { msg.textContent = "Numéro invalide."; return; }
      const { error } = await client.from("profils").update({ telephone: tel }).eq("id", etat.uid);
      msg.textContent = error ? messageErreur(error) : "Numéro enregistré.";
      if (!error) etat.profil.telephone = tel;
    });
    $("#eaEmails").addEventListener("change", async e => {
      const f = e.currentTarget, oui = f.nouveautes.checked, msg = $(".ea-msg", f);
      const { error } = await client.from("profils").update({ emails_nouveautes: oui }).eq("id", etat.uid);
      if (error) { msg.textContent = messageErreur(error); f.nouveautes.checked = !oui; return; }
      etat.profil.emails_nouveautes = oui;
      msg.textContent = oui ? "Vous recevrez l'annonce des nouveautés." : "Vous ne recevrez plus l'annonce des nouveautés.";
    });
    $("#eaMdp").addEventListener("submit", async e => {
      e.preventDefault();
      const msg = $(".ea-msg", e.currentTarget), mdp = $("#mMdp").value;
      if (mdp.length < 8) { msg.textContent = "8 caractères au moins."; return; }
      if (await motDePasseFuite(mdp)) { msg.textContent = MSG_FUITE; return; }
      const { error } = await client.auth.updateUser({ password: mdp });
      msg.textContent = error ? messageErreur(error) : "Mot de passe changé.";
      if (!error) $("#mMdp").value = "";
    });
  }

  // Agent de révision : envoi de la demande, champ de la copie selon le type de demande, bloc ouvert ou fermé
  racine.addEventListener("submit", e => {
    if (e.target.id === "eaTextesForm") { e.preventDefault(); chercherTextes($("#eaTextesQ").value); return; }
    if (e.target.id === "eaPaiement") { e.preventDefault(); envoyerDemande(e.target); return; }
    if (e.target.id === "eaSuppressionForm") {
      e.preventDefault();
      const f = e.target, msg = $(".ea-msg", f), b = $("button[type=submit]", f);
      if (!confirm("Demander la suppression définitive de votre compte ?\n\nVotre compte et vos données seront effacés au plus tard dans les 30 jours. Un abonnement en cours n'est pas remboursé.")) return;
      b.disabled = true;
      client.rpc("demander_suppression_compte", { p_motif: $("#mSupMotif").value.trim() || null }).then(async ({ error }) => {
        b.disabled = false;
        if (error) { msg.textContent = messageErreur(error); return; }
        toast("Demande de suppression enregistrée.");
        await afficher();
      });
      return;
    }
    if (e.target.id === "eaCopieForm") { e.preventDefault(); deposerCopie(e.target); return; }
    if (e.target.id === "eaDateForm") {
      e.preventDefault();
      const f = e.target;
      client.from("echeances").insert({ titre: f.titre.value.trim(), date_echeance: f.date.value, detail: f.detail.value.trim() || null })
        .then(({ error }) => { toast(error ? messageErreur(error) : "Date enregistrée. Vous recevrez un e-mail une semaine avant."); if (!error) majDates(); });
      return;
    }
    if (e.target.id !== "eaAgentForm") return;
    e.preventDefault();
    if (!agentEnCours) lancerAgent(e.target);
  });
  racine.addEventListener("change", e => {
    if (e.target.name === "mode" && e.target.closest("#eaAgentForm")) $("#aCopieChamp").hidden = e.target.value !== "correction";
  });
  racine.addEventListener("toggle", e => { if (e.target.id === "eaAgent") agentOuvert = e.target.open; }, true);
  // Recherche dans la bibliothèque
  racine.addEventListener("input", e => {
    if (e.target.id !== "eaCherche") return;
    recherche = e.target.value; nbAffiches = TRANCHE;
    const b = $(".ea-biblio", racine);
    if (!b) return;
    const pos = e.target.selectionStart;
    b.outerHTML = bibliothequeHTML();
    const champ = $("#eaCherche", racine);
    champ.focus();
    champ.setSelectionRange(pos, pos);
  });
  // Lien direct vers un contenu depuis le site public : espace-abonnes/#corrige-<adresse du sujet>
  function ouvrirDepuisLien() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (!/^corrige-[a-z0-9-]+$/.test(h) || !etat.session || !(etat.abo.actif || etat.admin)) return;
    const c = contenus.find(x => (x.fichier || "").includes("-" + h + ".pdf"));
    if (c) ouvrirContenu(c, etat.abo.actif ? marqueDe(etat.profil) : "Aperçu administrateur");
  }

  // Bibliothèque : filtres et ouverture des contenus (un seul écouteur pour toute la page)
  racine.addEventListener("click", async e => {
    const ds = e.target.closest("[data-date-suppr]");
    if (ds) {
      if (!confirm("Retirer cette date ?")) return;
      const { error } = await client.from("echeances").delete().eq("id", Number(ds.dataset.dateSuppr));
      toast(error ? messageErreur(error) : "Date retirée.");
      majDates();
      return;
    }
    if (e.target.closest("[data-suppression=annuler]")) {
      const { error } = await client.rpc("annuler_suppression_compte");
      if (error) { toast(messageErreur(error)); return; }
      toast("Demande de suppression annulée.");
      await afficher();
      return;
    }
    const nb = e.target.closest("[data-notif]");
    if (nb) { basculerNotif(nb.dataset.notif); return; }
    const mc = e.target.closest("[data-ma-copie]");
    if (mc) {
      // Fenêtre ouverte tout de suite (sinon bloquée sur téléphone), adresse signée ensuite
      const w = window.open("", "_blank");
      const { data, error } = await client.storage.from("exclusif").createSignedUrl(mc.dataset.maCopie, 600);
      if (error) { if (w) w.close(); toast(messageErreur(error)); return; }
      if (w) { w.opener = null; w.location = data.signedUrl; } else location.href = data.signedUrl;
      return;
    }
    const vv = e.target.closest("[data-vers-vue]");
    if (vv) {
      montrerVue(vv.dataset.versVue, !vv.dataset.versAncre);
      const a = vv.dataset.versAncre && $("#" + vv.dataset.versAncre);
      if (a) a.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (e.target.closest("[data-plus]") && $(".ea-biblio", racine)) {
      const avant = nbAffiches; nbAffiches += TRANCHE;
      $(".ea-biblio", racine).outerHTML = bibliothequeHTML();
      const cartes = $$(".ea-grille .ea-carte", racine); if (cartes[avant]) cartes[avant].focus({ preventScroll: true });
      return;
    }
    const po = e.target.closest("[data-portee]");
    if (po && $(".ea-biblio", racine)) {
      portee = po.dataset.portee; filtre = "tous"; recherche = ""; nbAffiches = TRANCHE;
      $(".ea-biblio", racine).outerHTML = bibliothequeHTML();
      return;
    }
    if (e.target.closest("[data-reprise]")) {
      const r = lireReprise();
      if (r) ouvrirContenu(Object.assign({}, r.c, { page: r.page }), etat.admin && !etat.abo.actif ? "Aperçu administrateur" : marqueDe(etat.profil));
      return;
    }
    const pa = e.target.closest("[data-paiement]");
    if (pa) {
      if (pa.dataset.paiement === "modifier") { const z = $("#eaPaiementZone"); if (z) { z.hidden = false; $("#pRef").focus(); } return; }
      if (!confirm("Annuler votre demande d'activation ?")) return;
      const { error } = await client.rpc("retirer_demande_activation");
      if (error) { toast(messageErreur(error)); return; }
      toast("Demande annulée.");
      afficher();
      return;
    }
    if (e.target.closest("#eaInstaller") && invitationInstall) {
      const inv = invitationInstall; invitationInstall = null;
      e.target.closest("#eaInstaller").hidden = true;
      inv.prompt();
      return;
    }
    const ch = e.target.closest("[data-filtre]");
    if (ch && $(".ea-biblio", racine)) {
      filtre = ch.dataset.filtre; recherche = ""; nbAffiches = TRANCHE;
      $(".ea-biblio", racine).outerHTML = bibliothequeHTML();
      return;
    }
    const res = e.target.closest("[data-texte-res]");
    if (res && resultatsT) {
      const r = resultatsT[Number(res.dataset.texteRes)], c = r && contenus.find(x => x.id === r.contenu_id);
      if (c) ouvrirContenu(Object.assign({}, c, { page: r.page }), etat.admin && !etat.abo.actif ? "Aperçu administrateur" : marqueDe(etat.profil));
      return;
    }
    const dem = e.target.closest("[data-demarrage]");
    if (dem) {
      if (dem.dataset.demarrage === "masquer") { try { localStorage.setItem(CLE_DEMARRAGE, "1"); } catch (x) { /* stockage indisponible */ } const d = $("#eaDemarrage"); if (d) d.remove(); }
      else montrerVue("bibliotheque", true);
      return;
    }
    const copie = e.target.closest("[data-copier-lien]");
    if (copie) {
      const lien = copie.dataset.copierLien;
      const fait = () => toast("Lien copié : collez-le dans un message à votre ami.");
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lien).then(fait, () => prompt("Copiez votre lien :", lien));
      else prompt("Copiez votre lien :", lien);
      return;
    }
    if (e.target.closest("[data-vip-teaser]")) {
      const v = $("#eaVip");
      if (v) { montrerVue("compte"); v.scrollIntoView({ behavior: "smooth", block: "start" }); } else toast("Les cartes d'articles sont réservées à l'espace VIP.");
      return;
    }
    const outil = e.target.closest("[data-outil]");
    if (outil && OUTILS[outil.dataset.outil]) { ouvrirOutil(outil.dataset.outil); return; }
    const ech = e.target.closest("[data-echange]");
    if (ech) { const x = echanges.find(y => String(y.id) === ech.dataset.echange); if (x) ouvrirEchange(x); return; }
    const carte = e.target.closest(".ea-carte");
    if (carte && etat.session) {
      const c = contenus.find(x => String(x.id) === carte.dataset.id);
      if (c) ouvrirContenu(verrouille(c) ? Object.assign({}, c, { verrou: msgFormule(c) }) : c, etat.admin && !etat.abo.actif ? "Aperçu administrateur" : marqueDe(etat.profil));
    }
  });

  // Déconnexion depuis un autre onglet ou session expirée
  client.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT" && etat.session) afficher(); });
  // Boutons « Créer mon compte » et « Se connecter » de la page : bon onglet, puis défilement jusqu'au formulaire
  const versFormulaire = () => {
    const o = location.hash.slice(1);
    if (o !== "connexion" && o !== "inscription") return;
    const b = !etat.session && $(`.ea-onglets [data-onglet="${o}"]`, racine);
    if (b && b.getAttribute("aria-selected") !== "true") b.click();
    racine.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  window.addEventListener("hashchange", () => {
    versFormulaire(); ouvrirDepuisLien();
    if (rubriqueLien()) { rubriqueDemandee = rubriqueLien(); ouvrirRubriqueDemandee(); }
    // Onglet demandé par l'adresse (#bibliotheque, #outils, #compte) ou renvoi vers l'offre VIP (#eaVip)
    const h = location.hash.slice(1);
    if (etat.session && $(".ea-nav", racine) && (vueValide(h) || h === "eaVip")) {
      montrerVue(h === "eaVip" ? "compte" : h, h !== "eaVip");
      const v = h === "eaVip" && $("#eaVip"); if (v) v.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
  // Contrôle de l'appareil toutes les minutes et au retour sur la page
  surRefus = controlerAppareil;
  setInterval(controlerAppareil, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) controlerAppareil(); });
  // Lien « ne plus recevoir l'annonce des nouveautés » des e-mails : fonctionne sans connexion
  const desinscription = new URLSearchParams(location.search).get("desinscription");
  if (desinscription) {
    history.replaceState(null, "", location.pathname + location.hash);
    fetch(`${CONF.url}/functions/v1/emails`, { method: "POST", headers: { "Content-Type": "application/json", apikey: CONF.cle }, body: JSON.stringify({ action: "desinscrire", jeton: desinscription }) })
      .then(r => r.json()).then(r => toast(r.ok ? "C'est noté. Vous ne recevrez plus l'annonce des nouveautés ni les rappels par e-mail." : (r.error || "Lien invalide.")))
      .catch(() => toast("La désinscription n'a pas abouti. Réessayez plus tard."));
  }
  // Installation du site comme une application (Android, ordinateur) : bouton dans la barre du compte
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); invitationInstall = e; const b = $("#eaInstaller"); if (b) b.hidden = false; });
  window.addEventListener("appinstalled", () => { invitationInstall = null; const b = $("#eaInstaller"); if (b) b.hidden = true; toast("Application installée."); });

  // Lien « choisir un nouveau mot de passe » des e-mails (fonction mot-de-passe-oublie) : espace-abonnes/?reinit=<jeton>
  async function reinitialiser(jeton) {
    racine.innerHTML = `<div class="ea-auth"><p class="ea-attente">Vérification du lien…</p></div>`;
    await client.auth.signOut({ scope: "local" }).catch(() => {});
    const { error } = await client.auth.verifyOtp({ token_hash: jeton, type: "recovery" });
    if (error) {
      racine.innerHTML = `<div class="ea-carte-info"><h3>Ce lien n'est plus valable.</h3><p>Il a peut-être déjà servi ou expiré. Demandez-en un nouveau depuis le formulaire de connexion, rubrique « Mot de passe oublié ? ».</p><button class="btn btn-navy" type="button" id="eaRetourConnexion">Revenir à la connexion</button></div>`;
      $("#eaRetourConnexion").addEventListener("click", () => afficher("connexion"));
      return false;
    }
    await client.rpc("prendre_appareil");
    return new Promise(tenir => {
      racine.innerHTML = `<div class="ea-auth"><form class="form ea-form" id="eaNouveauMdp" novalidate>
          <h3 class="full">Choisissez votre nouveau mot de passe</h3>
          <div class="field full"><label for="nMdp">Nouveau mot de passe (8 caractères au moins)</label><input id="nMdp" type="password" autocomplete="new-password" minlength="8" required></div>
          <p class="ea-msg" role="alert"></p>
          <button class="btn btn-navy" type="submit">Enregistrer et ouvrir mon espace</button>
        </form></div>`;
      const f = $("#eaNouveauMdp"), msg = $(".ea-msg", f);
      $("#nMdp").focus();
      f.addEventListener("submit", async e => {
        e.preventDefault();
        const mdp = $("#nMdp").value;
        if (mdp.length < 8) { msg.textContent = "8 caractères au moins."; return; }
        $("button[type=submit]", f).disabled = true;
        if (await motDePasseFuite(mdp)) { $("button[type=submit]", f).disabled = false; msg.textContent = MSG_FUITE; return; }
        const { error: err } = await client.auth.updateUser({ password: mdp });
        $("button[type=submit]", f).disabled = false;
        if (err) { msg.textContent = messageErreur(err); return; }
        toast("Mot de passe changé.");
        tenir();
      });
    });
  }
  const jetonReinit = new URLSearchParams(location.search).get("reinit");
  if (jetonReinit) {
    history.replaceState(null, "", location.pathname);
    reinitialiser(jetonReinit).then(ok => { if (ok !== false) afficher(); });
  } else afficher().then(() => { versFormulaire(); ouvrirDepuisLien(); });
})();
