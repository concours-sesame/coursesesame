/* Les Cours Sésame & SAJ : interactions du site (toutes les pages).
   Contenus : data.js. Affichage partagé avec le générateur : render.js. */
(function () {
  "use strict";

  const { CONCOURS, ABO_MENTION, parsePrice, fmt, svg, slugify, plural, setRoot, ouvrageURL, coverParts, coverHTML, bookHTML, groupHTML, packTotals } = window.SESAME;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const on = (sel, ev, fn) => { const el = typeof sel === "string" ? $(sel) : sel; if (el) el.addEventListener(ev, fn); };
  const WA_URL = "https://wa.me/" + WA;
  const CART_KEY = "sesame-cart-v2";
  const PROMO_MIN = 3;
  const ROOT = document.body.dataset.root || "";
  setRoot(ROOT);
  const PAGE_CAT = document.body.dataset.cat || "";
  const byCat = id => OUVRAGES.filter(o => o.categorie === id);
  const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  // Mesure des clics utiles dans GoatCounter (sans cookies) : WhatsApp et espace abonnés, avec la page d'origine
  function compter(nom) {
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: `${nom} ${location.pathname}`, title: nom, event: true }); } catch (e) { /* mesure indisponible */ }
  }
  document.addEventListener("click", e => {
    const a = e.target.closest("a[href]");
    if (!a) return;
    if (/wa\.me\//.test(a.href)) compter("clic-whatsapp");
    else if (/\/espace-abonnes\//.test(a.href) && !/\/espace-abonnes\//.test(location.pathname)) compter("clic-espace-abonnes");
  });

  function openWhatsApp(text, toNumber = true) {
    compter("clic-whatsapp");
    const url = (toNumber ? WA_URL : "https://wa.me/") + "?text=" + encodeURIComponent(text);
    const w = window.open(url, "_blank", "noopener");
    if (!w) location.href = url;
  }

  /* ---------- Panier ---------- */
  // Le panier est enregistré par titre et concours (et non par position dans la liste),
  // pour rester juste quand on ajoute un ouvrage dans data.js.
  const keyOf = o => o.titre + "|" + o.categorie;
  let cart = [];
  try {
    // Les anciens titres séparaient l'édition ou le tome par un tiret cadratin (\u2014) : on les retrouve sous leur forme actuelle
    const saved = (JSON.parse(localStorage.getItem(CART_KEY)) || []).map(k => String(k).replace(/ \u2014 (Édition \d{4}|Tome [IV]+)\|/, ", $1|"));
    cart = saved.map(k => OUVRAGES.findIndex(o => keyOf(o) === k)).filter((i, at, all) => i > -1 && all.indexOf(i) === at);
    localStorage.removeItem("sesame-cart-v1");
  } catch (e) { cart = []; }
  // Version choisie pour les ouvrages vendus en numérique et en papier (par défaut, le numérique)
  const VERSIONS_KEY = "sesame-cart-versions";
  let versions = {};
  try { versions = JSON.parse(localStorage.getItem(VERSIONS_KEY)) || {}; } catch (e) { versions = {}; }
  const estPapier = i => !!OUVRAGES[i].papier && versions[keyOf(OUVRAGES[i])] === "papier";
  const prixDe = i => estPapier(i) ? OUVRAGES[i].papier : OUVRAGES[i].prix;
  // Ouvrage livré : papier choisi, ou ouvrage vendu sans version numérique
  const livre = i => { const o = OUVRAGES[i]; return !o.numerique && (!o.papier || estPapier(i)); };
  const versionTexte = i => { const o = OUVRAGES[i]; return o.numerique ? "version numérique" : o.papier ? (estPapier(i) ? "version papier" : "version numérique") : ""; };
  function choisirVersion(i, v) {
    const k = keyOf(OUVRAGES[i]);
    if (v === "papier" && OUVRAGES[i].papier) versions[k] = "papier"; else delete versions[k];
  }
  const saveCart = () => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart.map(i => keyOf(OUVRAGES[i]))));
      const garder = new Set(cart.map(i => keyOf(OUVRAGES[i])));
      Object.keys(versions).forEach(k => { if (!garder.has(k)) delete versions[k]; });
      localStorage.setItem(VERSIONS_KEY, JSON.stringify(versions));
    } catch (e) {}
  };
  const totals = () => {
    const t = packTotals(cart.map(i => Object.assign({}, OUVRAGES[i], { prix: prixDe(i) })));
    return Object.assign(t, { promo: cart.length >= PROMO_MIN });
  };

  function bump() {
    const cc = $("#cartCount");
    if (!cc) return;
    cc.classList.remove("bump"); void cc.offsetWidth; cc.classList.add("bump");
  }

  function afterCartChange() {
    saveCart();
    updateCart();
    renderBooks();
    initReplis();
    syncAddButtons();
    if (modalIdx !== null) syncModalBtn();
  }

  // Boutons d'ajout affichés en dehors du catalogue (page d'un ouvrage, suggestions)
  const IC = 'fill="none" stroke="currentColor" stroke-width="2.6"';
  function paintBigAdd(b, inCart) {
    b.classList.toggle("btn-gold", inCart);
    b.classList.toggle("btn-navy", !inCart);
    b.innerHTML = inCart ? svg("i-check", IC) + "Dans le panier" : svg("i-plus", IC) + "Ajouter au panier";
  }
  function syncAddButtons() {
    $$("[data-add]").forEach(b => {
      if (b.closest("#books")) return;
      const inCart = cart.includes(+b.dataset.add);
      if (b.classList.contains("add-btn")) {
        b.classList.toggle("in", inCart);
        b.innerHTML = inCart ? svg("i-check") + "Ajouté" : svg("i-plus") + "Panier";
      } else if (b.classList.contains("p-add")) {
        // Boutons d'une page ouvrage (sur fond bleu) : un par version quand l'ouvrage existe aussi en papier
        const idx = +b.dataset.add, papier = b.dataset.version === "papier";
        const actif = inCart && (!OUVRAGES[idx].papier || estPapier(idx) === papier);
        b.classList.toggle("btn-gold", !actif && !papier);
        b.classList.toggle("btn-ghost", actif || papier);
        b.innerHTML = actif ? svg("i-check", IC) + "Dans le panier" : svg("i-plus", IC) + (papier ? "Ajouter la version papier" : OUVRAGES[idx].papier ? "Ajouter la version numérique" : "Ajouter au panier");
      }
    });
  }

  function toggleCart(idx, version) {
    const at = cart.indexOf(idx);
    const papierVoulu = version === "papier";
    if (at > -1 && version && OUVRAGES[idx].papier && estPapier(idx) !== papierVoulu) {
      // Déjà au panier dans l'autre version : on change seulement de version
      choisirVersion(idx, version);
      toast(papierVoulu ? "Version papier choisie" : "Version numérique choisie");
    } else if (at > -1) cart.splice(at, 1);
    else {
      choisirVersion(idx, version);
      cart.push(idx);
      const left = PROMO_MIN - cart.length;
      toast(left > 0 ? `Ajouté. Encore ${left} pour -10 %` : cart.length === PROMO_MIN ? "Remise de 10 % débloquée !" : "Ajouté au panier");
      bump();
    }
    afterCartChange();
  }

  function addMany(ids) {
    const fresh = ids.filter(i => OUVRAGES[i] && !cart.includes(i));
    if (!fresh.length) { toast("Ces ouvrages sont déjà dans votre panier"); return; }
    cart.push(...fresh);
    toast(`${plural(fresh.length, "ouvrage")} ajouté${fresh.length > 1 ? "s" : ""}${cart.length >= PROMO_MIN ? ", remise de 10 % incluse" : ""}`);
    bump();
    afterCartChange();
  }

  function updateCart() {
    const t = totals();
    const n = cart.length;
    const cc = $("#cartCount");
    cc.textContent = n;
    cc.classList.toggle("show", n > 0);

    $("#cartBody").innerHTML = n ? cart.map(i => {
      const o = OUVRAGES[i];
      const choix = o.papier ? `<label class="c-version"><span class="sr-only">Version de ${o.titre.replace(/"/g, "&quot;")}</span><select data-version-of="${i}"><option value="numerique"${estPapier(i) ? "" : " selected"}>Numérique, ${o.prix} FCFA</option><option value="papier"${estPapier(i) ? " selected" : ""}>Papier, ${o.papier} FCFA</option></select></label>` : "";
      return `<div class="c-item"><span class="c-mini" aria-hidden="true">${coverHTML(o)}</span><div><b>${o.titre}</b><small>${o.concours}${o.numerique ? ", version numérique" : ""}</small>${choix || `<span class="c-price">${o.prix} FCFA</span>`}</div><button class="c-remove" data-remove="${i}" aria-label="Retirer ${o.titre.replace(/"/g, "&quot;")}">${svg("i-x")}</button></div>`;
    }).join("") : `<div class="c-empty"><b>Votre panier est vide</b>Ajoutez des ouvrages depuis le catalogue.</div>`;
    suggestions();
    const note = $("#cartNote");
    if (note) note.textContent = cart.some(livre)
      ? "Livraison en plus pour les ouvrages papier, selon le lieu. Nous vous indiquons son prix et le total à payer sur WhatsApp, avant tout paiement."
      : "Commande numérique, sans frais de livraison. Nous vous confirmons la commande sur WhatsApp avant tout paiement.";

    const meter = $("#promoMeter");
    meter.classList.toggle("ok", t.promo);
    meter.innerHTML = (t.promo ? "Remise de 10 % appliquée" : `Encore ${plural(PROMO_MIN - n, "ouvrage")} pour obtenir -10 %`) +
      `<div class="bar"><i style="width:${Math.min(100, (n / PROMO_MIN) * 100)}%"></i></div>`;
    $("#cartSub").textContent = fmt(t.sub) + " FCFA";
    $("#rowDisc").hidden = !t.promo;
    $("#cartDisc").textContent = "-" + fmt(t.disc) + " FCFA";
    $("#cartTotal").textContent = fmt(t.total) + " FCFA";
    $("#cartSend").disabled = !n;

    $("#cartBarTotal").textContent = fmt(t.total) + " FCFA";
    $("#cartBarCount").textContent = `${plural(n, "ouvrage")}${t.promo ? ", -10 % inclus" : ""}`;
    $("#cartBar").classList.toggle("show", n > 0);
    document.body.classList.toggle("has-cart-bar", n > 0 && matchMedia("(max-width:960px)").matches);
  }

  on("#cartBody", "click", e => {
    const r = e.target.closest("[data-remove]");
    if (r) toggleCart(+r.dataset.remove);
  });
  on("#cartBody", "change", e => {
    const s = e.target.closest("[data-version-of]");
    if (!s) return;
    choisirVersion(+s.dataset.versionOf, s.value);
    afterCartChange();
  });

  // Suggestions dans le panier : d'autres ouvrages du même concours, de la même étape d'abord
  function suggestions() {
    const zone = $("#cartSuggest");
    if (!zone) return;
    const n = cart.length;
    if (!n) { zone.hidden = true; zone.innerHTML = ""; return; }
    const dernier = OUVRAGES[cart[n - 1]];
    const dejaTitres = new Set(cart.map(i => OUVRAGES[i].titre));
    const vus = new Set();
    const candidats = OUVRAGES.map((o, i) => [o, i]).filter(([o]) => o.categorie === dernier.categorie && !dejaTitres.has(o.titre) && !vus.has(o.titre) && vus.add(o.titre));
    const memePhase = ([o]) => dernier.phase && o.phase === dernier.phase;
    const liste = [...candidats.filter(memePhase), ...candidats.filter(c => !memePhase(c))].slice(0, 3);
    if (!liste.length) { zone.hidden = true; zone.innerHTML = ""; return; }
    const reste = PROMO_MIN - n;
    zone.innerHTML = `<p class="c-suggest-titre">${reste > 0 ? `Ajoutez-en ${reste} pour obtenir -10 %` : "Souvent commandés avec"}</p>` +
      liste.map(([o, i]) => `<div class="c-suggest-item"><div><b>${o.titre}</b><small>${o.prix} FCFA</small></div><button class="btn btn-ghost btn-sm" data-add="${i}">${svg("i-plus")}Ajouter</button></div>`).join("");
    zone.hidden = false;
  }

  // Nom et ville, facultatifs, gardés sur l'appareil pour la prochaine commande
  const COORD_KEY = "sesame-commande-coord";
  try {
    const c = JSON.parse(localStorage.getItem(COORD_KEY)) || {};
    if ($("#cartNom") && c.nom) $("#cartNom").value = c.nom;
    if ($("#cartVille") && c.ville) $("#cartVille").value = c.ville;
  } catch (e) {}

  on("#cartSend", "click", () => {
    const t = totals();
    const nom = $("#cartNom") ? $("#cartNom").value.trim() : "";
    const ville = $("#cartVille") ? $("#cartVille").value.trim() : "";
    try { localStorage.setItem(COORD_KEY, JSON.stringify({ nom, ville })); } catch (e) {}
    const aLivrer = cart.some(livre);
    let msg = "Bonjour Les Cours Sésame & SAJ,\n\nJe souhaite commander les ouvrages suivants :\n\n";
    cart.forEach((i, k) => { const o = OUVRAGES[i]; const v = versionTexte(i); msg += `${k + 1}. ${o.titre}${v ? ` (${v})` : ""}\n   ${o.concours} · ${prixDe(i)} FCFA\n\n`; });
    if (t.promo) msg += `🎁 Remise 10% (3+ ouvrages) : -${fmt(t.disc)} FCFA\n`;
    msg += (t.promo ? "\n" : "") + (aLivrer ? `💰 Total des ouvrages : ${fmt(t.total)} FCFA, hors frais de livraison\n` : `💰 Total à payer : ${fmt(t.total)} FCFA\n`);
    if (nom || ville) msg += `\n${nom ? `👤 ${nom}\n` : ""}${ville ? `📍 ${ville}\n` : ""}`;
    msg += aLivrer ? "\nMerci de m'indiquer les frais de livraison et le total à payer." : "\nMerci de me confirmer la commande et le moyen de paiement.";
    openWhatsApp(msg);
  });

  let lastFocus = null;
  function setDrawer(open) {
    if (open) lastFocus = document.activeElement;
    $("#drawer").classList.toggle("open", open);
    document.body.classList.toggle("panier-ouvert", open);
    $("#drawer").setAttribute("aria-hidden", !open);
    $("#overlay").classList.toggle("open", open);
    document.body.style.overflow = open ? "hidden" : "";
    if (open) $("#drawerClose").focus(); else if (lastFocus) lastFocus.focus();
  }
  on("#cartBtn", "click", () => setDrawer(true));
  on("#cartBarBtn", "click", () => setDrawer(true));
  on("#drawerClose", "click", () => setDrawer(false));
  on("#overlay", "click", () => { setDrawer(false); setModal(false); });

  /* ---------- Fiche ouvrage ---------- */
  let modalIdx = null;
  function openModal(idx) {
    const o = OUVRAGES[idx];
    modalIdx = idx;
    $("#mCover").innerHTML = coverHTML(o, true);
    $("#mConcours").textContent = o.concours;
    $("#mTitle").textContent = o.titre;
    $("#mDesc").textContent = o.desc;
    $("#mSpecs").innerHTML = (o.vvip ? `<span class="spec spec-vvip">Ouvrage VVIP</span>` : "") + (o.phase ? `<span class="spec">${o.phase}</span>` : "") + `<span class="spec">Niveaux ${o.niveau}</span>` +
      (o.numerique ? `<span class="spec spec-num">Version numérique uniquement</span>` : o.papier ? `<span class="spec">Papier : ${o.papier} FCFA, livré partout en CI</span>` : `<span class="spec">Livraison partout en CI</span>`) + `<span class="spec">Paiement Mobile Money</span>` +
      (o.abonnement ? `<span class="spec spec-abo">${ABO_MENTION}</span>` : "");
    $("#mPrice").innerHTML = `${o.prix}<small>FCFA</small>${o.papier ? `<em class="price-version">Version numérique</em>` : ""}`;
    // Ouvrage vendu en deux versions : choix de la version dans la commande rapide
    const ver = $("#fVersionBloc");
    if (ver) {
      ver.hidden = !o.papier;
      $("#fVersion").innerHTML = o.papier ? `<option value="numerique">Numérique, ${o.prix} FCFA</option><option value="papier">Papier, ${o.papier} FCFA</option>` : "";
    }
    const ex = $("#mExtrait");
    if (ex) {
      ex.hidden = !o.extrait;
      if (o.extrait) ex.href = ROOT + "assets/extraits/" + o.extrait;
    }
    const pg = $("#mPage");
    if (pg) pg.href = ouvrageURL(o);
    const abo = $("#mAbo");
    if (abo) abo.hidden = !o.abonnement;
    syncModalBtn();
    $(".quick").open = false;
    setModal(true);
  }
  function syncModalBtn() {
    paintBigAdd($("#mAdd"), cart.includes(modalIdx));
  }
  function setModal(open) {
    if (open) lastFocus = document.activeElement;
    $("#modal").classList.toggle("open", open);
    $("#modal").setAttribute("aria-hidden", !open);
    if (!$("#drawer").classList.contains("open")) {
      $("#overlay").classList.toggle("open", open);
      document.body.style.overflow = open ? "hidden" : "";
    }
    if (open) $("#modalClose").focus(); else if (lastFocus && modalIdx !== null) lastFocus.focus();
    if (!open) modalIdx = null;
  }
  on("#mAdd", "click", () => toggleCart(modalIdx));
  on("#modalClose", "click", () => setModal(false));
  on("#modal", "click", e => { if (e.target === $("#modal")) setModal(false); });

  on("#quickForm", "submit", e => {
    e.preventDefault();
    const v = id => $(id).value.trim();
    let ok = true;
    ["#fPrenom", "#fNom", "#fTel", "#fVille"].forEach(id => { const bad = !v(id); $(id).classList.toggle("err", bad); if (bad && ok) { $(id).focus(); ok = false; } });
    if (!ok) return toast("Merci de remplir prénom, nom, téléphone et ville");
    const o = OUVRAGES[modalIdx];
    const papier = !!o.papier && $("#fVersion") && $("#fVersion").value === "papier";
    const m = v("#fMsg");
    const msg = ["Bonjour Les Cours Sésame & SAJ,", "", "Je souhaite passer une commande :", "",
      `📚 ${o.titre}${o.numerique ? " (version numérique)" : papier ? " (version papier)" : o.papier ? " (version numérique)" : ""}`, `📂 ${o.concours}`, `📊 ${o.niveau}`, `💰 ${papier ? o.papier : o.prix} FCFA`, `🔢 Quantité : ${v("#fQte") || 1}`, "",
      "Mes coordonnées :", `👤 ${v("#fPrenom")} ${v("#fNom")}`, `📞 ${v("#fTel")}`, `📍 ${v("#fVille")}`, m ? `\n💬 ${m}` : "", "", "Merci !"].join("\n");
    openWhatsApp(msg);
    setModal(false);
  });

  // Clics sur les ouvrages et les packs, où qu'ils soient dans la page
  document.addEventListener("click", e => {
    const add = e.target.closest("[data-add]");
    if (add) return toggleCart(+add.dataset.add, add.dataset.version);
    const pack = e.target.closest("[data-pack]");
    if (pack) return addMany(pack.dataset.pack.split(",").map(Number));
    const open = e.target.closest("[data-open]");
    if (open) return openModal(+open.dataset.open);
    const share = e.target.closest("[data-share]");
    if (share) {
      const url = share.dataset.share, title = share.dataset.title || document.title;
      if (navigator.share) navigator.share({ title, url }).catch(() => {});
      else openWhatsApp(`${title}\n${url}`, false);
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if ($("#modal").classList.contains("open")) setModal(false);
    else if ($("#drawer").classList.contains("open")) setDrawer(false);
    else if ($("#mobileMenu").classList.contains("open")) setMenu(false);
  });

  /* ---------- Catalogue (accueil) et rayon (page concours) ---------- */
  const state = { cat: "tous", q: "", sort: "default" };

  function renderChips() {
    if (!$("#chips")) return;
    const all = [{ id: "tous", court: "Tous" }, ...CONCOURS];
    $("#chips").innerHTML = all.map(c => {
      const n = c.id === "tous" ? OUVRAGES.length : byCat(c.id).length;
      return `<button class="chip" data-cat="${c.id}" aria-pressed="${state.cat === c.id}">${c.court}<span class="n">${n}</span></button>`;
    }).join("");
    $$("#chips .chip").forEach(b => b.addEventListener("click", () => setCat(b.dataset.cat)));
  }
  function setCat(cat) {
    state.cat = cat;
    $$("#chips .chip").forEach(b => b.setAttribute("aria-pressed", b.dataset.cat === cat));
    renderBooks();
  }

  function renderBooks() {
    const box = $("#books");
    if (!box) return;
    if (PAGE_CAT) { box.innerHTML = groupHTML(byCat(PAGE_CAT), OUVRAGES, cart, true); return; }

    let list = OUVRAGES.slice();
    if (state.cat !== "tous") list = list.filter(o => o.categorie === state.cat);
    if (state.q) {
      const q = norm(state.q);
      list = list.filter(o => norm(o.titre + " " + o.desc + " " + o.concours).includes(q));
    }
    if (state.sort === "price-asc") list.sort((a, b) => parsePrice(a.prix) - parsePrice(b.prix));
    if (state.sort === "price-desc") list.sort((a, b) => parsePrice(b.prix) - parsePrice(a.prix));
    if (state.sort === "alpha") list.sort((a, b) => a.titre.localeCompare(b.titre, "fr"));

    const grouped = !state.q && state.sort === "default";
    // En recherche ou en tri, un même ouvrage proposé à plusieurs concours n'apparaît qu'une fois
    if (!grouped) {
      const seen = new Map();
      list = list.filter(o => {
        const k = o.titre + "|" + o.prix;
        if (seen.has(k)) { seen.get(k).push(o); return false; }
        seen.set(k, [o]);
        return true;
      }).map(o => {
        const same = seen.get(o.titre + "|" + o.prix);
        return same.length > 1 ? { ...o, concours: "Concours de Côte d'Ivoire", concoursListe: same.map(x => CONCOURS.find(c => c.id === x.categorie).court).join(", ") } : o;
      });
    }
    const idxOf = o => OUVRAGES.findIndex(x => x.titre === o.titre && x.categorie === o.categorie);

    const label = state.cat === "tous" ? "tous concours" : CONCOURS.find(c => c.id === state.cat).long;
    $("#resultInfo").textContent = `${plural(list.length, "ouvrage")}, ${label}`;
    if (!list.length) {
      box.innerHTML = `<div class="empty"><b>Aucun ouvrage trouvé</b>Essayez un autre mot, ou <a href="${WA_URL}" target="_blank" rel="noopener">demandez-nous sur WhatsApp</a>.</div>`;
      return;
    }
    if (grouped) {
      const groups = state.cat === "tous" ? CONCOURS : CONCOURS.filter(c => c.id === state.cat);
      box.innerHTML = groups.map(c => {
        const items = list.filter(o => o.categorie === c.id);
        return `<h3 class="group-title">${c.court}<small>${plural(items.length, "ouvrage")}</small><a class="group-link" href="${ROOT}concours/${c.slug}/">Page du concours</a></h3>${groupHTML(items, OUVRAGES, cart, false)}`;
      }).join("");
    } else {
      box.innerHTML = `<div class="books">${list.map(o => bookHTML(o, idxOf(o), cart.includes(idxOf(o)))).join("")}</div>`;
    }
  }
  let searchTimer;
  on("#search", "input", e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.q = e.target.value.trim(); renderBooks(); }, 120);
  });
  on("#sort", "change", e => { state.sort = e.target.value; renderBooks(); });

  /* ---------- Méthode (accueil) ---------- */
  function renderMethodo() {
    if (!$("#mTabs")) return;
    $("#mTabs").innerHTML = METHODO.map((m, i) => `<button class="m-tab" role="tab" aria-selected="${i === 0}" data-i="${i}">${m.concours.replace("INFJ ", "")}<small>${plural(m.epreuves.split(",").length, "épreuve")}</small></button>`).join("");
    const show = i => {
      const m = METHODO[i];
      const c = CONCOURS.find(x => x.long === m.concours) || CONCOURS.find(x => m.concours.includes(x.court));
      $("#mPanel").innerHTML = `<div class="m-panel" role="tabpanel"><span class="eyebrow">${m.concours}</span>
        <div class="m-label">Épreuves principales</div>
        <div class="pills">${m.epreuves.split(",").map(e => `<span class="pill">${e.trim()}</span>`).join("")}</div>
        <div class="m-label">Ce qu'il faut savoir</div><p>${m.conseil}</p>
        ${c ? `<a class="m-link" href="${ROOT}concours/${c.slug}/">Tout sur le concours ${c.court} ${svg("i-arrow")}</a>` : ""}</div>`;
      $$("#mTabs .m-tab").forEach(b => b.setAttribute("aria-selected", +b.dataset.i === i));
    };
    $$("#mTabs .m-tab").forEach(b => b.addEventListener("click", () => show(+b.dataset.i)));
    show(0);

    $("#epTabs").innerHTML = EPREUVES.map((e, i) => `<button class="ep-tab" role="tab" aria-selected="${i === 0}" data-i="${i}">${e.nom}</button>`).join("");
    const showEp = i => {
      $("#epPanel").innerHTML = `<div class="ep-panel" role="tabpanel">${EPREUVES[i].contenu}</div>`;
      $$("#epTabs .ep-tab").forEach(b => b.setAttribute("aria-selected", +b.dataset.i === i));
    };
    $$("#epTabs .ep-tab").forEach(b => b.addEventListener("click", () => showEp(+b.dataset.i)));
    showEp(0);
  }

  /* ---------- Sujets corrigés ---------- */
  function wireCorrige(scope) {
    const c = $(".corrige", scope), more = $(".more-btn", scope);
    if (!c || !more) return;
    if (c.scrollHeight <= c.clientHeight + 10) { more.parentElement.remove(); return; }
    more.addEventListener("click", () => {
      const open = c.classList.toggle("open");
      more.textContent = open ? "Réduire le corrigé" : "Lire tout le corrigé";
      if (!open) c.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  function renderSujets() {
    if (!$("#sTabs")) return;
    $("#sTabs").innerHTML = SUJETS.map((s, i) => `<button class="s-tab" role="tab" aria-selected="${i === 0}" data-i="${i}">${s.concours}</button>`).join("");
    const show = i => {
      const s = SUJETS[i];
      $("#sPanel").innerHTML = `<div class="paper" role="tabpanel">
        <div class="paper-side"><span class="tag">${s.concours}</span><h3>${s.titre}</h3><div class="meta">${s.meta.replace(/ · /g, ", ")}</div>
          <div class="enonce"><b>Sujet</b><p>${s.enonce}</p></div></div>
        <div class="paper-main">
          ${s.reserve ? `<div class="corrige copie-apercu">${s.corrige}</div>
          <div class="corrige-cta"><p><b>La suite du corrigé est réservée aux abonnés.</b> Lisez-le en entier, avec tous nos corrigés, dans l'espace abonnés, dès 500 FCFA la journée. Nos ouvrages complets se lisent dans l'espace VIP.</p><a class="btn btn-gold btn-sm" href="espace-abonnes/">${svg("i-lock", 'fill="none" stroke="currentColor" stroke-width="2.2"')}Accéder à l'espace abonnés</a></div>` : `<div class="corrige">${s.corrige}</div>
          <div class="corrige-more"><button class="btn btn-ghost btn-sm more-btn">Lire tout le corrigé</button></div>
          <div class="corrige-cta"><p>Ce corrigé est un extrait de nos ouvrages. Obtenez la version complète avec tous les sujets.</p><button class="btn btn-wa btn-sm" data-wa-order>${svg("i-wa", 'fill="currentColor"')}Commander l'ouvrage complet</button></div>`}
        </div></div>`;
      wireCorrige($("#sPanel"));
      $$("#sTabs .s-tab").forEach(b => b.setAttribute("aria-selected", +b.dataset.i === i));
    };
    $$("#sTabs .s-tab").forEach(b => b.addEventListener("click", () => show(+b.dataset.i)));
    show(0);
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-wa-order]")) openWhatsApp("Bonjour Les Cours Sésame & SAJ, je souhaite obtenir vos ouvrages complets. Merci !");
  });

  /* ---------- FAQ ---------- */
  function wireFAQ() {
    const items = $$(".faq-item");
    items.forEach(d => d.addEventListener("toggle", () => { if (d.open) items.forEach(o => { if (o !== d) o.open = false; }); }));
  }

  /* ---------- Test « Quel ouvrage pour moi ? » ---------- */
  function initConseiller() {
    const box = $("#csBox");
    if (!box) return;
    const GENERIQUES = ["Annales corrigées", "Guide méthodologique", "Magistrature", "Écrit de la magistrature"];
    const ans = {};
    const steps = [];

    const pool = () => byCat(ans.cat).filter(o => !ans.phase || ans.phase === "tout" || !o.phase || o.phase === ans.phase);
    const matieres = () => {
      const seen = new Map();
      pool().forEach(o => { const p = coverParts(o.titre); if (!GENERIQUES.includes(p.serie)) seen.set(p.sujet.toLowerCase(), p.sujet); });
      return [...seen.values()];
    };

    steps.push({ key: "cat", q: "Quel concours préparez-vous ?", opts: () => CONCOURS.map(c => [c.id, c.court]) });
    steps.push({ key: "phase", q: "Quelle étape préparez-vous ?", when: () => byCat(ans.cat).some(o => o.phase),
      opts: () => [...new Set(byCat(ans.cat).map(o => o.phase).filter(Boolean))].map(p => [p, p]).concat([["tout", "Les deux"]]) });
    steps.push({ key: "matiere", q: "Quelle matière voulez-vous renforcer en priorité ?", opts: () => matieres().map(m => [m, m]).concat([["methode", "Surtout la méthode"]]) });
    steps.push({ key: "temps", q: "Combien de temps vous reste-t-il avant le concours ?", opts: () => [["court", "Moins d'un mois"], ["moyen", "1 à 3 mois"], ["long", "Plus de 3 mois"]] });

    function reco() {
      const items = pool();
      const out = [], why = new Map();
      const add = (o, raison) => { if (o && !out.includes(o)) { out.push(o); why.set(o, raison); } };
      const serie = o => coverParts(o.titre).serie;
      // Guide de méthode et annales propres au concours
      add(items.find(o => serie(o) === "Guide méthodologique"), "Pour maîtriser la méthode attendue par le jury");
      const annales = items.filter(o => serie(o) === "Annales corrigées");
      add(annales.find(o => !/SOG/.test(o.titre)) || annales[0], "Pour vous entraîner sur de vrais sujets corrigés");
      // Matière à renforcer
      if (ans.matiere !== "methode") items.filter(o => coverParts(o.titre).sujet === ans.matiere).forEach(o => add(o, "Votre matière à renforcer"));
      // Selon le temps disponible
      const cours = items.filter(o => !GENERIQUES.includes(serie(o)) && !o.numerique);
      if (ans.temps === "moyen") cours.slice(0, 2).forEach(o => add(o, "Pour consolider les autres matières"));
      if (ans.temps === "long") cours.forEach(o => add(o, "Pour couvrir tout le programme"));
      if (ans.temps === "court") annales.forEach(o => add(o, "Dernière ligne droite : entraînement sur sujets"));
      return { out, why };
    }

    function render(i) {
      let k = i;
      while (steps[k] && steps[k].when && !steps[k].when()) k++;
      if (!steps[k]) return result();
      const s = steps[k];
      const counts = x => !x.when || !ans.cat || x.when();
      const total = steps.filter(counts).length;
      const pos = steps.slice(0, k + 1).filter(counts).length;
      box.innerHTML = `<div class="cs-step" data-k="${k}">
        <div class="cs-progress"><span>Question ${pos} sur ${total}</span><i style="width:${(pos / total) * 100}%"></i></div>
        <h3>${s.q}</h3>
        <div class="cs-opts">${s.opts().map(([v, l]) => `<button class="cs-opt" data-v="${v.replace(/"/g, "&quot;")}">${l}${svg("i-arrow")}</button>`).join("")}</div>
        ${k > 0 ? `<button class="cs-back" data-back="${k}">Retour</button>` : ""}
      </div>`;
      $$(".cs-opt", box).forEach(b => b.addEventListener("click", () => { ans[s.key] = b.dataset.v; render(k + 1); }));
      on($(".cs-back", box), "click", () => { let j = k - 1; while (j > 0 && steps[j].when && !steps[j].when()) j--; render(j); });
    }

    function result() {
      const { out, why } = reco();
      const t = packTotals(out);
      const ids = out.map(o => OUVRAGES.indexOf(o));
      const c = CONCOURS.find(x => x.id === ans.cat);
      box.innerHTML = `<div class="cs-result">
        <span class="eyebrow">Notre suggestion pour le concours ${c.court}</span>
        <h3>${plural(out.length, "ouvrage")} pour votre préparation</h3>
        <ul class="cs-list">${out.map(o => `<li><button class="cs-book" data-open="${OUVRAGES.indexOf(o)}"><span class="c-mini"></span><span><b>${o.titre}</b><small>${why.get(o)}</small></span><em>${o.prix} FCFA</em></button></li>`).join("")}</ul>
        <div class="cs-total">${t.disc ? `<s>${fmt(t.sub)} FCFA</s>` : ""}<strong>${fmt(t.total)} FCFA</strong>${t.disc ? `<em>remise de 10 % incluse</em>` : ""}</div>
        <div class="cs-actions"><button class="btn btn-gold" data-pack="${ids.join(",")}">${svg("i-plus", 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"')}Tout ajouter au panier</button>
        <button class="btn btn-ghost" id="csRestart">Recommencer</button></div>
        <p class="cs-note">Suggestion indicative. Pour un conseil sur mesure, <a href="${WA_URL}" target="_blank" rel="noopener">écrivez-nous sur WhatsApp</a>.</p>
      </div>`;
      on("#csRestart", "click", () => { Object.keys(ans).forEach(k => delete ans[k]); render(0); });
    }
    render(0);
  }

  /* ---------- Accueil : la question du QCM jouable dans le haut de page ---------- */
  // Question du jour : la question n = jour % total (assets/qj/<n>.json, écrits par tools/build.js), la même pour tous
  // les visiteurs ; la réponse du jour et la série de jours consécutifs restent dans ce navigateur. Sans réseau ou
  // sans stockage, la question de méthode écrite dans la page reste jouable.
  function initEssai() {
    const box = $(".essai");
    if (!box) return;
    const verdict = $(".essai-verdict", box), CLE = "sesame-question-du-jour";
    const jour = Math.floor(Date.now() / 864e5); // heure d'Abidjan = temps universel
    let bonne = Number(box.dataset.bonne), etat = null;
    try { etat = JSON.parse(localStorage.getItem(CLE) || "null"); } catch (e) { etat = null; }
    const serieTxt = n => n > 1 ? `Série : ${n} jours d'affilée` : "Série : 1 jour";
    const montrer = (choix, enregistrer) => {
      const juste = choix === bonne;
      box.classList.add("fait");
      $$(".essai-opt", box).forEach(x => {
        x.disabled = true;
        if (Number(x.dataset.i) === bonne) x.classList.add("bonne");
        if (Number(x.dataset.i) === choix && !juste) x.classList.add("fausse");
      });
      $(".essai-resultat", box).textContent = juste ? "Bonne réponse." : "Pas tout à fait.";
      verdict.hidden = false;
      if (!box.dataset.qjN) return;
      if (enregistrer) {
        const serie = etat && etat.jour === jour - 1 ? (etat.serie || 0) + 1 : etat && etat.jour === jour ? etat.serie || 1 : 1;
        etat = { jour, serie, choix, n: Number(box.dataset.qjN) };
        try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch (e) { /* stockage indisponible */ }
      }
      const s = $(".essai-serie", box);
      s.textContent = serieTxt(etat.serie);
      s.hidden = false;
      const d = $(".essai-demain", box);
      d.textContent = "Une nouvelle question demain : revenez chaque jour pour allonger votre série.";
      d.hidden = false;
    };
    box.addEventListener("click", e => {
      const b = e.target.closest(".essai-opt");
      if (!b || box.classList.contains("fait")) return;
      montrer(Number(b.dataset.i), true);
    });
    const total = Number(box.dataset.qjTotal);
    if (!total || !window.fetch) return;
    const n = jour % total;
    fetch(`assets/qj/${n}.json?v=${box.dataset.qjV || ""}`).then(r => r.ok ? r.json() : null).then(q => {
      if (!q || box.classList.contains("fait")) return;
      bonne = q.bonne;
      box.dataset.qjN = n;
      $(".essai-titre", box).textContent = `Question du jour, ${q.theme}`;
      $(".essai-q", box).textContent = q.q;
      const opts = $(".essai-opts", box);
      opts.textContent = "";
      q.options.forEach((o, i) => {
        const li = document.createElement("li"), b = document.createElement("button");
        b.className = "essai-opt"; b.type = "button"; b.dataset.i = i; b.textContent = o;
        li.appendChild(b); opts.appendChild(li);
      });
      const p = $(".essai-verdict p", box);
      p.textContent = " " + q.explication;
      const r = document.createElement("b"); r.className = "essai-resultat"; p.prepend(r);
      const suite = $(".essai-suite", box);
      suite.href = q.lien;
      suite.textContent = q.lien.startsWith("qcm/") ? `Le QCM complet : ${q.theme}` : "Les 10 questions du QCM de méthode";
      if (etat && etat.jour === jour && etat.n === n) montrer(etat.choix, false);
      else if (etat && etat.jour === jour - 1 && etat.serie > 1) { const s = $(".essai-serie", box); s.textContent = `Série en cours : ${etat.serie} jours, répondez pour la prolonger`; s.hidden = false; }
    }).catch(() => { /* hors ligne : la question de méthode reste en place */ });
  }

  /* ---------- QCM : méthode (page Méthodes) ou matière (pages qcm/) ---------- */
  function initQCM() {
    const box = $("#qcmBox");
    if (!box || typeof QCM === "undefined") return;
    const theme = box.dataset.theme && typeof QCM_MATIERES !== "undefined" ? QCM_MATIERES.find(t => t.slug === box.dataset.theme) : null;
    const list = theme ? theme.questions : QCM;
    const letters = "ABCD";
    // Les réponses sont présentées dans un ordre différent à chaque partie
    const shuffle = a => { for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; };
    let i = 0, score = 0, order = [];
    function show() {
      const q = list[i];
      order = shuffle(q.options.map((_, k) => k));
      box.innerHTML = `<div class="qcm-card">
        <div class="cs-progress"><span>Question ${i + 1} sur ${list.length}</span><i style="width:${((i + 1) / list.length) * 100}%"></i></div>
        <span class="qcm-tag">${theme ? theme.nom : q.epreuve}</span>
        <h3>${q.q}</h3>
        <div class="qcm-opts">${order.map((k, pos) => `<button class="qcm-opt" data-k="${k}"><span>${letters[pos]}</span>${q.options[k]}</button>`).join("")}</div>
        <div class="qcm-expl" hidden></div>
      </div>`;
      $$(".qcm-opt", box).forEach(b => b.addEventListener("click", () => answer(+b.dataset.k)));
    }
    function answer(k) {
      const q = list[i];
      const good = k === q.bonne;
      if (good) score++;
      $$(".qcm-opt", box).forEach(b => { const j = +b.dataset.k; b.disabled = true; if (j === q.bonne) b.classList.add("ok"); else if (j === k) b.classList.add("ko"); });
      const ex = $(".qcm-expl", box);
      ex.hidden = false;
      ex.innerHTML = `<b>${good ? "Bonne réponse !" : "Pas tout à fait."}</b> ${q.explication}${theme ? "" : ` <a href="#${slugify(q.epreuve)}">Revoir la fiche</a>`}
        <button class="btn btn-navy btn-sm" id="qcmNext">${i + 1 < list.length ? "Question suivante" : "Voir mon score"}${svg("i-arrow", 'fill="none" stroke="currentColor" stroke-width="2.4"')}</button>`;
      on("#qcmNext", "click", () => { i++; i < list.length ? show() : end(); });
      $("#qcmNext").focus({ preventScroll: true });
    }
    function end() {
      const pct = Math.round((score / list.length) * 100);
      const msg = theme
        ? (pct >= 80 ? "Excellent ! Vos connaissances sont solides." : pct >= 50 ? "Bonne base. Quelques notions à revoir avant le concours." : "Ces notions tombent régulièrement : nos ouvrages vous aident à les maîtriser.")
        : (pct >= 80 ? "Excellent ! Votre méthode est solide." : pct >= 50 ? "Bonne base. Quelques points de méthode à consolider." : "La méthode fait la différence au concours : nos fiches et guides sont faits pour vous.");
      box.innerHTML = `<div class="qcm-card qcm-end">
        <div class="qcm-score"><b>${score}</b><span>/ ${list.length}</span></div>
        <h3>${msg}</h3>
        <div class="cs-actions">
          <button class="btn btn-wa" id="qcmShare">${svg("i-wa", 'fill="currentColor"')}Défier un ami sur WhatsApp</button>
          <button class="btn btn-ghost" id="qcmRestart">Recommencer</button>
        </div></div>`;
      const sujet = theme ? `au ${theme.titre}` : "au test de méthode des concours (SOG, cas pratique, note de synthèse…)";
      on("#qcmShare", "click", () => openWhatsApp(`J'ai eu ${score}/${list.length} ${sujet} des Cours Sésame et SAJ. À toi de jouer : ${location.href.split("#")[0]}#qcm`, false));
      on("#qcmRestart", "click", () => { i = 0; score = 0; show(); });
    }
    show();
  }

  /* ---------- Sujets corrigés : filtre par concours ---------- */
  function initSujetsFiltre() {
    const box = $("#sujetsFiltre");
    if (!box) return;
    const cartes = $$(".sujets-grid .sujet-card");
    const PAS = 8;
    let filtre = "tous", limite = PAS;
    const suite = document.createElement("p");
    suite.className = "repli-suite";
    suite.innerHTML = `<button class="btn btn-ghost" type="button"></button>`;
    $(".sujets-grid").after(suite);
    const peindre = () => {
      $$(".chip", box).forEach(b => b.setAttribute("aria-pressed", b.dataset.f === filtre));
      const bons = cartes.filter(a => filtre === "tous" || a.dataset.concours.split(" ").includes(filtre));
      cartes.forEach(a => { a.hidden = !bons.includes(a) || bons.indexOf(a) >= limite; });
      const reste = bons.length - limite;
      suite.hidden = reste <= 0;
      if (reste > 0) $("button", suite).textContent = `Voir ${reste > 1 ? "les " + reste + " autres sujets" : "le dernier sujet"}`;
    };
    $("button", suite).addEventListener("click", () => { limite = Infinity; peindre(); });
    $$(".chip", box).forEach(b => b.addEventListener("click", () => {
      filtre = b.dataset.f; limite = PAS; peindre();
      history.replaceState(null, "", filtre === "tous" ? location.pathname : "#" + filtre);
    }));
    const h = location.hash.slice(1);
    if (CONCOURS.some(c => c.id === h)) filtre = h;
    peindre();
  }

  /* ---------- Taille du texte des pages de lecture ---------- */
  // Fiches, sujets corrigés, méthodes et fiches de l'espace abonnés : trois boutons (réduire, normal, agrandir)
  // placés en tête du texte. Le choix vaut pour tout le site et reste mémorisé dans le navigateur.
  const LECTURE_CLE = "sesame-taille-texte";
  const LECTURE_PAS = [0.9, 1, 1.15, 1.3];
  const LECTURE_ZONES = ".fiche-libre, .sujet-main, article.fiche, .ea-fiche";
  function lectureNiveau() {
    let n = 1;
    try { n = parseInt(localStorage.getItem(LECTURE_CLE), 10); } catch (e) { /* stockage indisponible */ }
    return LECTURE_PAS[n] ? n : 1;
  }
  function lectureAppliquer(n) {
    document.documentElement.style.setProperty("--lecture", LECTURE_PAS[n]);
    $$(".lecture-taille").forEach(g => {
      $("[data-taille='-1']", g).disabled = n === 0;
      $("[data-taille='1']", g).disabled = n === LECTURE_PAS.length - 1;
      $("[data-taille='0']", g).setAttribute("aria-pressed", n === 1);
    });
  }
  function lectureBoutons(zone) {
    if (zone.dataset.lecture) return;
    zone.dataset.lecture = "1";
    // Page Méthodes : une seule rangée de boutons, avant la première fiche
    const prec = zone.previousElementSibling;
    if (prec && prec.matches("article.fiche")) return;
    const g = document.createElement("div");
    g.className = "lecture-taille";
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", "Taille du texte");
    g.innerHTML = `<span aria-hidden="true">Taille du texte</span><button type="button" data-taille="-1" aria-label="Réduire le texte">A<small>−</small></button><button type="button" data-taille="0" aria-label="Taille normale du texte">A</button><button type="button" data-taille="1" aria-label="Agrandir le texte">A<small>+</small></button>`;
    zone.prepend(g);
    lectureAppliquer(lectureNiveau());
  }
  function initLecture() {
    lectureAppliquer(lectureNiveau());
    $$(LECTURE_ZONES).forEach(lectureBoutons);
    document.addEventListener("click", e => {
      const b = e.target.closest(".lecture-taille button");
      if (!b) return;
      const d = +b.dataset.taille;
      const n = d === 0 ? 1 : Math.min(LECTURE_PAS.length - 1, Math.max(0, lectureNiveau() + d));
      try { localStorage.setItem(LECTURE_CLE, n); } catch (err) { /* stockage indisponible */ }
      lectureAppliquer(n);
    });
    // Espace abonnés : les fiches s'affichent après le chargement de la page
    if ("MutationObserver" in window && location.pathname.includes("espace-abonnes") && $("main")) {
      new MutationObserver(() => $$(".ea-fiche").forEach(lectureBoutons)).observe($("main"), { childList: true, subtree: true });
    }
  }

  /* ---------- Page Ouvrages : recherche et filtre par concours ---------- */
  // Tant qu'une recherche ou un concours est choisi, toutes les rubriques s'ouvrent et seules les cartes
  // correspondantes restent visibles. Sans filtre, la page retrouve ses onglets et ses listes repliées.
  function initOuvragesFiltre() {
    const champ = $("#ouvQ"), box = $("#ouvFiltre"), liste = $("#liste");
    if (!champ || !box || !liste) return;
    const norm = t => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    const cartes = $$(".book[data-texte]", liste);
    const groupes = $$("[data-rubrique]", liste);
    const nav = $("[data-rubriques]", liste), compte = $("#ouvCompte"), vide = $("#ouvVide");
    let filtre = "tous", avant = null;
    const appliquer = () => {
      const mots = norm(champ.value).split(/\s+/).filter(Boolean);
      const actif = mots.length > 0 || filtre !== "tous";
      liste.classList.toggle("filtrage", actif);
      $$(".chip", box).forEach(b => b.setAttribute("aria-pressed", b.dataset.f === filtre));
      if (actif && !avant) {
        // État de départ (onglet ouvert, cartes repliées), rétabli quand le filtre est retiré
        avant = [...cartes, ...groupes, ...$$(".repli-suite", liste)].map(el => [el, el.hidden]);
      }
      if (!actif) {
        if (avant) avant.forEach(([el, h]) => { el.hidden = h; });
        avant = null;
        nav.hidden = false; compte.hidden = true; vide.hidden = true;
        return;
      }
      nav.hidden = true;
      $$(".repli-suite", liste).forEach(el => { el.hidden = true; });
      const vus = new Set();
      let n = 0;
      cartes.forEach(c => {
        // Un même ouvrage peut figurer dans deux rubriques : on ne l'affiche qu'une fois
        const cle = c.dataset.texte;
        const bon = (filtre === "tous" || c.dataset.concours.split(" ").includes(filtre)) && mots.every(m => cle.includes(m)) && !vus.has(cle);
        if (bon) { vus.add(cle); n++; }
        c.hidden = !bon;
      });
      groupes.forEach(g => { g.hidden = !$$(".book[data-texte]", g).some(c => !c.hidden); });
      compte.hidden = n === 0;
      compte.textContent = n > 1 ? `${n} ouvrages trouvés` : n ? "1 ouvrage trouvé" : "";
      vide.hidden = n > 0;
    };
    let minuterie;
    champ.addEventListener("input", () => { clearTimeout(minuterie); minuterie = setTimeout(appliquer, 120); });
    $("#ouvRecherche").addEventListener("submit", e => { e.preventDefault(); appliquer(); champ.blur(); liste.scrollIntoView({ behavior: "smooth" }); });
    $$(".chip", box).forEach(b => b.addEventListener("click", () => { filtre = b.dataset.f; appliquer(); }));
  }

  /* ---------- Listes longues : affichage par tranches et par rubrique ---------- */
  // [data-repli="N"] : seuls les N premiers éléments s'affichent, un bouton découvre les autres.
  // Sans JavaScript, toute la liste reste visible.
  function initReplis() {
    $$("[data-repli]").forEach(liste => {
      // data-repli-mobile : tranche plus courte sur téléphone, où les cartes s'empilent
      const n = parseInt(matchMedia("(max-width:640px)").matches && liste.dataset.repliMobile || liste.dataset.repli, 10);
      const items = [...liste.children];
      // Une liste déjà traitée, ou réaffichée après que le visiteur l'a dépliée (panier modifié), reste telle quelle
      if (liste.dataset.repliFait || liste.closest("[data-replis-ouverts]")) return;
      liste.dataset.repliFait = "1";
      if (!n || items.length <= n + 2) return;
      const ancre = location.hash.slice(1);
      if (ancre && items.some(el => el.id === ancre || el.querySelector("#" + CSS.escape(ancre)))) return;
      const caches = items.slice(n);
      caches.forEach(el => { el.hidden = true; });
      const suite = document.createElement("p");
      suite.className = "repli-suite";
      suite.innerHTML = `<button class="btn btn-ghost" type="button">Voir les ${caches.length} autres ${liste.dataset.repliNom || "éléments"}</button>`;
      liste.after(suite);
      $("button", suite).addEventListener("click", () => {
        caches.forEach(el => { el.hidden = false; });
        suite.hidden = true;
        const hote = liste.closest("#books");
        if (hote) hote.dataset.replisOuverts = "1";
        const premier = caches[0].matches("a,button,summary") ? caches[0] : caches[0].querySelector("a,button,summary");
        if (premier) premier.focus({ preventScroll: true });
      });
    });
  }
  // [data-rubriques] : une rubrique à la fois (les liens .pill servent d'onglets), « Toutes » les montre ensemble.
  function initRubriques() {
    const nav = $("[data-rubriques]");
    if (!nav) return;
    const liens = $$("a.pill", nav);
    const groupes = $$("[data-rubrique]");
    if (!groupes.length) return;
    const montrer = id => {
      const tout = id === "toutes";
      groupes.forEach(g => { g.hidden = !tout && g.id !== id; });
      liens.forEach(a => {
        const actif = a.hash === "#" + id;
        a.classList.toggle("actif", actif);
        if (actif) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
      });
    };
    liens.forEach(a => a.addEventListener("click", e => {
      e.preventDefault();
      const id = a.hash.slice(1);
      montrer(id);
      history.replaceState(null, "", id === groupes[0].id ? location.pathname + location.search : "#" + id);
    }));
    // L'adresse peut désigner une rubrique (fiches/#droit-ohada), à l'arrivée comme en cours de visite
    const selonAdresse = () => {
      const h = location.hash.slice(1);
      const cible = h && document.getElementById(h);
      const groupe = cible && cible.closest("[data-rubrique]");
      montrer(h === "toutes" ? "toutes" : groupe ? groupe.id : groupes[0].id);
      if (groupe && cible !== groupe) cible.scrollIntoView();
    };
    selonAdresse();
    window.addEventListener("hashchange", selonAdresse);
  }

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(text) {
    $("#toastText").textContent = text;
    $("#toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 2600);
  }

  /* ---------- En-tête, menu, bannière ---------- */
  function setMenu(open) {
    $("#mobileMenu").classList.toggle("open", open);
    $("#mobileMenu").setAttribute("aria-hidden", !open);
    $("#menuBtn").setAttribute("aria-expanded", open);
    document.body.style.overflow = open ? "hidden" : "";
    if (open) $("#menuClose").focus();
  }
  on("#menuBtn", "click", () => setMenu(true));
  on("#menuClose", "click", () => setMenu(false));
  $$("#mobileMenu a").forEach(a => a.addEventListener("click", () => setMenu(false)));

  function syncTopHeight() {
    // Sur téléphone, seule la barre du menu reste collée en haut : le bandeau de remise défile avec la page
    const promo = $("#promo");
    const promoH = promo && !promo.hidden && matchMedia("(max-width:640px)").matches ? promo.offsetHeight : 0;
    const h = $("#siteTop").offsetHeight - promoH;
    document.documentElement.style.setProperty("--promo-h", promoH + "px");
    document.documentElement.style.setProperty("--top-h", h + "px");
    document.documentElement.style.scrollPaddingTop = h + 16 + "px";
  }
  try { if (sessionStorage.getItem("promo-hidden")) $("#promo").hidden = true; } catch (e) {}
  on("#promoClose", "click", () => {
    $("#promo").hidden = true;
    try { sessionStorage.setItem("promo-hidden", "1"); } catch (e) {}
    syncTopHeight();
  });

  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { $("#header").classList.toggle("scrolled", scrollY > 10); ticking = false; });
  }, { passive: true });

  // Lien actif dans le menu (sections de la page courante)
  const navLinks = $$(".nav a").filter(a => a.hash && a.pathname === location.pathname);
  if (navLinks.length) {
    const spy = new IntersectionObserver(entries => {
      entries.forEach(en => { if (en.isIntersecting) navLinks.forEach(a => a.classList.toggle("active", a.hash === "#" + en.target.id)); });
    }, { rootMargin: "-45% 0px -50% 0px" });
    navLinks.forEach(a => { const t = document.getElementById(a.hash.slice(1)); if (t) spy.observe(t); });
  }

  /* ---------- Vidéos ---------- */
  // Sans JavaScript, chaque vidéo garde ses commandes natives. Ici : un grand bouton de lecture
  // sur l'affiche, les commandes natives dès la lecture, et une seule vidéo à la fois.
  function initVideos() {
    const vids = $$("video.v-media");
    // Affiches différées (data-poster) : posées à l'approche de l'écran, y compris en faisant défiler une rangée
    const differees = vids.filter(v => v.dataset.poster);
    const poser = v => { v.poster = v.dataset.poster; v.removeAttribute("data-poster"); };
    if (!("IntersectionObserver" in window)) differees.forEach(poser);
    else if (differees.length) {
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { poser(e.target); io.unobserve(e.target); } }), { rootMargin: "400px" });
      differees.forEach(v => io.observe(v));
    }
    vids.forEach(v => {
      const frame = v.closest(".v-frame");
      if (!frame) return;
      v.controls = false;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "v-play";
      b.setAttribute("aria-label", "Regarder la vidéo : " + (v.getAttribute("aria-label") || ""));
      b.innerHTML = '<span class="v-play-pill"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg><span>Regarder</span></span>';
      frame.appendChild(b);
      b.addEventListener("click", () => {
        v.controls = true;
        frame.classList.add("is-playing");
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      });
      v.addEventListener("play", () => {
        frame.classList.add("is-playing");
        v.controls = true;
        vids.forEach(o => { if (o !== v && !o.paused) o.pause(); });
      });
      // En fin de lecture, on revient à l'affiche et au bouton de lecture
      v.addEventListener("ended", () => { frame.classList.remove("is-playing"); v.controls = false; v.load(); });
    });
  }

  /* ---------- Accueil : compte à rebours jusqu'à la prochaine étape officielle d'un concours ---------- */
  // Les dates viennent du calendrier publié par l'administrateur (fonction calendrier_publie), chacune avec sa source.
  // Sans date à venir, le bandeau reste caché.
  function initRebours() {
    const zone = $("#rebours");
    if (!zone || typeof ESPACE_CONFIG === "undefined" || !window.fetch) return;
    const NOMS = { infj: "Magistrature", greffe: "Greffe", penitentiaire: "Administration pénitentiaire", eppjej: "EPPJEJ", ena: "ENA" };
    const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const jour = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
    const maintenant = new Date();
    const auj = Date.UTC(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
    fetch(ESPACE_CONFIG.url + "/rest/v1/rpc/calendrier_publie", {
      method: "POST", headers: { apikey: ESPACE_CONFIG.cle, "Content-Type": "application/json" }, body: "{}"
    }).then(r => r.ok ? r.json() : []).then(lignes => {
      if (!Array.isArray(lignes)) return;
      const prochaine = lignes.filter(l => l.debut && jour(l.debut) > auj).sort((a, b) => jour(a.debut) - jour(b.debut))[0];
      if (!prochaine) return;
      const n = Math.round((jour(prochaine.debut) - auj) / 864e5);
      const date = new Date(jour(prochaine.debut)).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
      $("#reboursTexte").innerHTML = `<b>${esc(NOMS[prochaine.concours] || prochaine.intitule)}</b>, ${esc(prochaine.etape.charAt(0).toLowerCase() + prochaine.etape.slice(1))} <span class="rebours-n">${n > 1 ? `dans ${n} jours` : "demain"}</span>, le ${date}.`;
      zone.hidden = false;
    }).catch(() => { /* hors ligne : le bandeau reste caché */ });
  }

  /* ---------- Accueil : témoignages d'admis publiés (table temoignages_admis, validés par l'administrateur) ---------- */
  function initReussites() {
    const zone = $("#reussite");
    if (!zone || typeof ESPACE_CONFIG === "undefined" || !window.fetch) return;
    const NOMS = { infj: "Magistrature", greffe: "Greffe", penitentiaire: "Pénitentiaire", eppjej: "EPPJEJ", ena: "ENA", autre: "Concours" };
    const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    fetch(ESPACE_CONFIG.url + "/rest/v1/rpc/temoignages_publies", {
      method: "POST", headers: { apikey: ESPACE_CONFIG.cle, "Content-Type": "application/json" }, body: "{}"
    }).then(r => r.ok ? r.json() : []).then(liste => {
      if (!Array.isArray(liste) || !liste.length) return;
      $("#admis").innerHTML = liste.map(t => `<figure class="review review-admis"><blockquote>« ${esc(t.texte)} »</blockquote><figcaption><cite>${esc(t.prenom)} ${esc(t.initiale)}.</cite>, <small>admis${t.detail ? ", " + esc(t.detail) : ""}, ${esc(NOMS[t.concours] || "Concours")} ${Number(t.annee)}</small></figcaption></figure>`).join("");
      zone.hidden = false;
    }).catch(() => { /* hors ligne : le bloc reste caché */ });
  }

  /* ---------- Installation sur l'écran d'accueil ---------- */
  // Chrome et Edge proposent l'installation du site (manifest.webmanifest) : le bouton du pied de page
  // n'apparaît que dans ce cas. Sur iPhone, l'ajout se fait depuis le bouton de partage de Safari (voir la FAQ).
  function initInstallation() {
    // Service worker (sw.js, écrit par tools/build.js) : pages publiques déjà visitées lisibles hors connexion
    if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("/sw.js").catch(() => { /* sans service worker */ });
    let invite = null;
    // html[data-installable] : installation proposée par le navigateur ; html[data-ios] : iPhone hors application installée.
    // Les invitations ajoutées plus tard dans la page (espace abonnés) suivent ces attributs (style.css).
    const racine = document.documentElement;
    const boutons = (visible) => { $$("[data-install]").forEach(b => { b.hidden = !visible; }); if (visible) racine.dataset.installable = "1"; else delete racine.dataset.installable; };
    const installe = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    if (!installe && /iphone|ipad|ipod/i.test(navigator.userAgent)) racine.dataset.ios = "1";
    window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); invite = e; boutons(true); });
    window.addEventListener("appinstalled", () => { invite = null; boutons(false); });
    document.addEventListener("click", async e => {
      if (!e.target.closest("[data-install]") || !invite) return;
      const i = invite; invite = null;
      i.prompt();
      try { await i.userChoice; } catch (err) { /* sans suite */ }
      boutons(false);
    });
  }

  /* ---------- Apparition des blocs au défilement ---------- */
  function initApparitions() {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const blocs = $$(".section-head, .concours-card, .annonce-series li, .book, .review, .promise, .faq-item, .v-card, .ep-card, .hero-pages")
      .filter(el => el.getBoundingClientRect().top > innerHeight);
    const vus = new IntersectionObserver(entrees => entrees.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add("vu");
      vus.unobserve(e.target);
    }), { rootMargin: "0px 0px -8% 0px" });
    blocs.forEach(el => {
      // Décalage entre voisins d'une même grille, plafonné pour ne pas faire attendre
      const rang = [...el.parentElement.children].indexOf(el) % 4;
      el.style.setProperty("--rv-i", rang);
      el.classList.add("rv");
      vus.observe(el);
    });
  }

  /* ---------- Démarrage ---------- */
  initInstallation();
  renderChips();
  renderBooks();
  renderMethodo();
  renderSujets();
  $$(".paper-static").forEach(wireCorrige);
  wireFAQ();
  initConseiller();
  initQCM();
  initEssai();
  initReussites();
  initRebours();
  initSujetsFiltre();
  initOuvragesFiltre();
  initLecture();
  initRubriques();
  initReplis();
  initVideos();
  updateCart();
  syncAddButtons();
  syncTopHeight();
  initApparitions();
  window.addEventListener("resize", () => { syncTopHeight(); updateCart(); });
  const y = $("#year"); if (y) y.textContent = new Date().getFullYear();
})();
