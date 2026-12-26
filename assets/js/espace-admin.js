/* Administration de l'espace abonnés : activation des abonnements après paiement, relances WhatsApp,
   mots de passe provisoires, ajout et publication des contenus exclusifs, suivi des paiements.
   Réservée aux comptes inscrits dans la table « admins » : la base refuse toute autre demande. */
(function () {
  "use strict";
  const racine = document.querySelector("#admin");
  if (!racine) return;
  const E = window.Espace;
  if (!E || !E.OUVERT) { racine.innerHTML = `<div class="ea-carte-info"><h3>L'espace abonnés n'est pas encore configuré.</h3></div>`; return; }
  const { client, esc, dateFr, auj, joursJusqua, fcfa, numeroWa, lienWa, TYPES, CONC, nomConcours, icone, messageErreur, erreurFonction, toast, ouvrirContenu, lienSur, lireQcm, referenceCompte } = E;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const ROOT = document.body.dataset.root || "";
  const URL_ESPACE = new URL(ROOT + "espace-abonnes/", location.href).href;
  const MOYENS = ["Orange Money", "MTN MoMo", "Wave", "Moov Money", "Espèces", "Autre"];
  // Durées proposées : j = jours, m = mois. Les prix servent à préremplir le montant (modifiable), au tarif VIP quand
  // la case VIP est cochée : seule une période VIP ouvre les ouvrages complets et les vidéos réservées.
  const DUREES = [["j1", "1 jour"], ["j7", "1 semaine"], ["j14", "2 semaines"], ["m1", "1 mois"], ["m2", "2 mois"], ["m3", "3 mois"], ["m6", "6 mois"], ["m12", "12 mois"], ["mx", "Autre nombre de mois…"], ["date", "Jusqu'à une date…"]];
  const PRIX = Object.fromEntries((typeof TARIFS_ABONNEMENT !== "undefined" && TARIFS_ABONNEMENT.length ? TARIFS_ABONNEMENT : [
    { cle: "j1", prix: "500" }, { cle: "j7", prix: "2 000" }, { cle: "j14", prix: "3 500" }, { cle: "m1", prix: "5 000" },
    { cle: "m2", prix: "9 000" }, { cle: "m3", prix: "12 500" }, { cle: "m6", prix: "22 500" }, { cle: "m12", prix: "40 000" }
  ]).concat(typeof TARIFS_VIP !== "undefined" ? TARIFS_VIP : []).filter(t => t.cle).map(t => [t.cle, String(t.prix).replace(/\D/g, "")]));
  const prixFormule = (duree, vip) => PRIX[(vip ? "vip-" : "") + duree];
  const plusJours = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const MATIERES = ["Droit civil", "Droit pénal", "Procédure pénale", "Droit administratif", "Droit commercial OHADA", "Organisation judiciaire", "Droits de l'enfant", "SOG", "Méthodologie", "Culture générale",
    // Textes publics : lecture sans plafond, texte complet téléchargeable, hors du calcul des 5 % (matière commençant ainsi)
    "Texte officiel · Institutions", "Texte officiel · Droit pénal", "Texte officiel · Droit civil", "Texte officiel · OHADA", "Texte officiel · Droit administratif",
    "Jurisprudence · CCJA", "Jurisprudence · Droit administratif", "Jurisprudence · Droit civil", "Jurisprudence · Droit pénal"];
  const EXTENSIONS = { "video/mp4": "mp4", "video/webm": "webm", "application/pdf": "pdf" };
  const TAILLE_MAX = 50 * 1024 * 1024;

  let moi = null, abonnes = [], paiements = [], contenus = [];
  let copies = []; // copies déposées par les abonnés VIP, à corriger et noter sur 20
  let demandes = []; // demandes d'activation envoyées depuis l'espace abonnés (référence du paiement Mobile Money)
  let retourAFaire = ""; // message après une action lancée depuis « À faire aujourd'hui »
  let commandes = [], notes = new Map(), lectures = [], annonces = [], journal = [], blancs = [], epreuvesB = [];
  let suiviAssocies = { ouvertures: [], pages: [], tele: [] };
  let telechargements = [], pagesLues = [], limitesTele = null, rechercheT = "";
  let visites = [], visitesJours = [], provenances = [], retombeesFb = [], prospects = [], temoignages = [], calendrier = [], filtreV = "tous", minuterieVisites = null; // onglet Visites (site public)
  let emailsReglages = null, emailsEnvoyes = [], etatBrevo = null;
  let capacite = null, sauvegardes = []; // onglet Capacité : place occupée (admin_capacite) et sauvegardes hors de Supabase
  let alertes = []; // pannes des envois automatiques des 7 derniers jours (fonction admin_alertes de la base)
  let essai = null; // essai gratuit : réglage et compteurs (fonction admin_essai de la base)
  let entonnoir = null, periodeVentes = 30, chargementVentes = false; // onglet Ventes (admin_entonnoir, chargé à l'ouverture)
  let deuxEtapes = true; // validation en deux étapes activée pour ce compte
  let facteurs = []; // applications d'authentification validées (téléphone, clés de secours)
  let telechargement = false; // archive .zip ou texte pour l'agent en préparation : la page ne se redessine pas
  let agentReglages = null, agentConsignes = new Map(), agentEchanges = []; // agent de révision (réglages, méthode, demandes des 62 derniers jours)
  let bilanPassages = null; // texte préparé pour l'agent de révision, par contenu (pages, pages sans texte, caractères)
  // Au-delà de ce nombre d'appareils en 7 jours, le compte est signalé comme peut-être partagé
  const SEUIL_PARTAGE = 3;
  // Un abonné est « en ligne » si sa page de l'espace abonnés s'est signalée depuis moins de 3 minutes
  // (elle le fait à l'ouverture puis chaque minute tant qu'elle est affichée)
  const EN_LIGNE_MS = 3 * 60 * 1000;
  let onglet = "direct", filtre = "tous", recherche = "";
  let filtreC = "tous", rechercheC = "", matiereC = "", limiteC = 50; // recherche, filtres et pagination de l'onglet Contenus
  const PAS_C = 50; // contenus affichés à la fois (près de 1 000 contenus : tout afficher ralentissait la page)
  const retours = {}; // messages affichés sous une ligne après une action (par compte ou contenu)
  // Suivi en direct : changements reçus de Supabase Realtime, et actualisation de secours toutes les 30 secondes
  let canal = null, enDirect = false, majEnAttente = false, derniereMaj = null, minuterieDirect = null, attenteSignal = null;
  let retourDirect = ""; // dernier message d'action affiché en tête du suivi en direct

  /* ---------- Outils ---------- */
  const lendemain = d => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  const heure = d => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  function ilYa(t) {
    if (!t) return "jamais";
    const m = Math.floor((Date.now() - new Date(t)) / 60000);
    if (m < 1) return "à l'instant";
    if (m < 60) return `il y a ${m} min`;
    const h = Math.floor(m / 60);
    return h < 24 ? `il y a ${h} h` : `le ${dateFr(t)}`;
  }
  const enLigne = a => !!a.vu_le && Date.now() - new Date(a.vu_le) < EN_LIGNE_MS;
  // Abonné en cours qui n'est pas passé dans l'espace depuis JOURS_INACTIF jours (à défaut de passage : début de la période)
  const JOURS_INACTIF = 5;
  const dernierPassage = a => a.vu_le || a.derniere_connexion || ((periodeCourante(a) || {}).debut ? periodeCourante(a).debut + "T00:00:00Z" : null);
  const joursSansPassage = a => { const t = dernierPassage(a); return t ? Math.floor((Date.now() - new Date(t)) / 864e5) : 0; };
  const inactif = a => a.actif && !a.suspendu_depuis && joursSansPassage(a) >= JOURS_INACTIF;
  // Jours restants (aujourd'hui compris) ; pendant une suspension, jours gardés en réserve
  // Accès offert (sans VIP) : copie du mois et ouvrages, sauf ceux réservés au VIP (table acces_particuliers)
  let accesOfferts = new Map();
  // Identités d'avant chaque changement de nom ou de numéro (table profils_anciens), pour rattacher un filigrane à son compte
  let anciens = new Map();
  // Demandes de suppression de compte envoyées par les abonnés (« Mon compte »), à exécuter sous 30 jours
  let suppressions = [];
  const accesOffert = a => { const x = accesOfferts.get(a.user_id); return x && (!x.jusqu_au || x.jusqu_au >= auj()) ? x : null; };
  const boutonOffert = a => estVipAbonne(a) ? "" : accesOffert(a)
    ? `<button class="btn btn-ghost btn-sm" type="button" data-action="acces-offert" title="Copie du mois et ouvrages, sauf ceux réservés au VIP${accesOffert(a).jusqu_au ? `, jusqu'au ${dateFr(accesOffert(a).jusqu_au)}` : ""}">Retirer l'accès offert</button>`
    : a.actif ? `<button class="btn btn-ghost btn-sm" type="button" data-action="acces-offert" title="Copie du mois et ouvrages, sauf ceux réservés au VIP, sans passer en VIP">Offrir copie et ouvrages</button>` : "";
  // Accès associé (table associes) : ouvrages, fiches, QCM, vidéos et textes officiels, sans abonnement ni date de fin
  let associes = new Set();
  const estAssocie = a => associes.has(a.user_id);
  const boutonAssocie = a => `<button class="btn btn-ghost btn-sm" type="button" data-action="acces-associe" title="Ouvrages, fiches, QCM, vidéos et textes officiels, gratuitement et sans date de fin, sans l'administration">${estAssocie(a) ? "Retirer l'accès associé" : "Donner l'accès associé"}</button>`;
  const joursRestants = a => !a.fin ? 0 : Math.max(0, (a.suspendu_depuis ? Math.round((new Date(a.fin + "T00:00:00Z") - new Date(a.suspendu_depuis + "T00:00:00Z")) / 864e5) : joursJusqua(a.fin)) + 1);
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  function statut(a) {
    if (a.suspendu_depuis) return { cle: "suspendu", texte: `Suspendu depuis le ${dateFr(a.suspendu_depuis)}` };
    if (a.actif) {
      const j = joursJusqua(a.fin);
      return j <= 7 ? { cle: "bientot", texte: `Fin le ${dateFr(a.fin)}` } : { cle: "actif", texte: `Actif jusqu'au ${dateFr(a.fin)}` };
    }
    if (estAssocie(a)) return { cle: "associe", texte: "Associé" };
    if (a.fin && joursJusqua(a.fin) > 0) return { cle: "avenir", texte: `Commence le ${dateFr((periodeCourante(a) || {}).debut || a.fin)}` };
    if (a.fin) return { cle: "expire", texte: `Terminé le ${dateFr(a.fin)}` };
    return { cle: "attente", texte: "En attente d'activation" };
  }
  const enCours = a => a.actif || !!a.suspendu_depuis;
  // VIP : période VIP en cours ou à venir (les paiements sont marqués par admin_periodes_vip)
  const jourAuj = () => new Date().toISOString().slice(0, 10);
  const estVipAbonne = a => paiements.some(x => x.user_id === a.user_id && x.vip && x.fin >= jourAuj());
  const aPeriodeOuverte = a => paiements.some(x => x.user_id === a.user_id && x.fin >= jourAuj());
  const NOM_FORMULE = { j1: "1 jour", j7: "1 semaine", j14: "2 semaines", m1: "1 mois", m2: "2 mois", m3: "3 mois", m6: "6 mois", m12: "12 mois" };
  const nomFormule = k => { const b = String(k || "").replace(/^vip-/, ""); return NOM_FORMULE[b] ? (b !== k ? "VIP, " : "") + NOM_FORMULE[b] : k; };
  const demandeDe = uid => demandes.find(d => d.user_id === uid && d.statut === "en_attente") || null;
  const demandesEnAttente = () => demandes.filter(d => d.statut === "en_attente");
  // Le montant d'une demande est déclaré par l'abonné : il est comparé au prix de la formule (tarifs de data.js),
  // et un écart s'affiche en alerte pour être vérifié dans l'application Mobile Money avant de valider
  const prixAttendu = d => { const p = Number(PRIX[(d.vip ? "vip-" : "") + d.formule]); return p > 0 ? p : null; };
  const ecartMontant = d => { const p = prixAttendu(d); return p != null && d.montant != null && Number(d.montant) !== p ? p : null; };
  const detailDemande = d => `${esc(nomFormule((d.vip ? "vip-" : "") + d.formule))}${d.montant != null ? `, ${fcfa(d.montant)}` : ""}${ecartMontant(d) != null ? ` <span class="ad-badge ad-ecart" title="Montant déclaré par l'abonné, différent du prix de la formule">Prix de la formule : ${fcfa(ecartMontant(d))}</span>` : ""}, ${esc(d.moyen)}, référence <b>${esc(d.reference)}</b>`;
  // Compte inscrit depuis plus de 30 jours sans aucun paiement : faux compte ou inscription abandonnée
  const jamaisActive = a => !estAssocie(a) && !Number(a.nb_paiements) && !a.fin && joursJusqua(String(a.inscrit_le).slice(0, 10)) < -30;
  // Période en cours (ou, à défaut, prochaine période) d'un compte, d'après l'historique des paiements
  function periodeCourante(a) {
    const p = paiements.filter(x => x.user_id === a.user_id).sort((x, y) => (x.debut < y.debut ? -1 : 1));
    const jour = auj();
    return p.find(x => x.debut <= jour && jour <= x.fin) || p.find(x => x.debut > jour) || null;
  }
  const FILTRES = [["tous", "Tous", () => true], ["attente", "En attente", a => statut(a).cle === "attente"],
    ["actif", "En cours", a => a.actif && !a.suspendu_depuis], ["vip", "VIP", a => estVipAbonne(a)], ["associes", "Associés", a => estAssocie(a)], ["enligne", "En ligne", a => enLigne(a)],
    ["bientot", "Fin sous 7 jours", a => statut(a).cle === "bientot"], ["inactif", "Inactifs", a => inactif(a)], ["suspendu", "Suspendus", a => !!a.suspendu_depuis],
    ["expire", "Terminés", a => statut(a).cle === "expire"], ["anciens", "Jamais activés, +30 jours", a => jamaisActive(a)]];
  const estOuvrage = c => /^ouvrage/i.test(c.matiere || "");
  const FILTRES_C = [["tous", "Tous", () => true], ["ouvrages", "Ouvrages complets", estOuvrage], ["fiches", "Fiches de révision", c => /^fiches/i.test(c.matiere || "")],
    ["pdf", "Autres PDF", c => c.type === "pdf" && !estOuvrage(c) && !/^fiches/i.test(c.matiere || "")], ["texte", "Textes et QCM", c => c.type === "texte"],
    ["video", "Vidéos", c => c.type === "video"], ["brouillons", "Brouillons et programmés", c => !c.publie || programme(c)]];
  // Recherche sans accents ni majuscules ; tous les mots tapés doivent se retrouver (titre, matière, présentation, concours)
  const sansAccents = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function contenusFiltres() {
    const mots = sansAccents(rechercheC).split(/\s+/).filter(Boolean);
    const test = (FILTRES_C.find(f => f[0] === filtreC) || FILTRES_C[0])[2];
    return contenus.filter(test).filter(c => !matiereC || (c.matiere || "") === matiereC).filter(c => {
      const t = sansAccents(`${c.titre} ${c.matiere || ""} ${c.description || ""} ${(c.concours || []).map(nomConcours).join(" ")} ${(c.concours || []).join(" ")}`);
      return mots.every(m => t.includes(m));
    });
  }
  function listeContenus() {
    const liste = contenusFiltres(), vus = liste.slice(0, limiteC), reste = liste.length - vus.length;
    return `<p class="ad-note">${liste.length === contenus.length ? pluriel(contenus.length, "contenu") : `${liste.length} sur ${pluriel(contenus.length, "contenu")}`}${reste > 0 ? `, ${vus.length} affichés` : ""}</p>
      ${liste.length ? vus.map(ligneContenu).join("") : `<p class="ea-vide">${contenus.length ? "Aucun contenu ne correspond. Essayez un autre mot ou une autre matière." : "Aucun contenu pour le moment."}</p>`}
      ${reste > 0 ? `<div class="ad-plus"><button class="btn btn-ghost btn-sm" type="button" data-action="contenus-plus">Afficher ${Math.min(PAS_C, reste)} de plus</button><button class="btn btn-ghost btn-sm" type="button" data-action="contenus-tout">Tout afficher (${liste.length})</button></div>` : ""}`;
  }
  function zoneContenus() {
    return `<div class="ad-outils ad-outils-c">
        <label class="search"><span class="sr-only">Rechercher un contenu</span>${icone("i-search")}<input type="search" id="adRechercheC" placeholder="Rechercher un ouvrage par titre, matière ou concours" value="${esc(rechercheC)}" autocomplete="off"></label>
        <label class="ad-matiere-c"><span class="sr-only">Matière</span><select id="adMatiereC" class="select"><option value="">Toutes les matières</option>${[...new Set(contenus.map(c => c.matiere || "").filter(Boolean))].sort((x, y) => x.localeCompare(y, "fr")).map(m => `<option value="${esc(m)}"${m === matiereC ? " selected" : ""}>${esc(m)} (${contenus.filter(c => c.matiere === m).length})</option>`).join("")}</select></label>
        <div class="chips" role="group" aria-label="Filtrer les contenus">${FILTRES_C.map(([v, l, f]) => `<button class="chip" type="button" data-filtrec="${v}" aria-pressed="${filtreC === v}">${l}<span class="n">${contenus.filter(f).length}</span></button>`).join("")}</div>
      </div>
      <div class="ad-liste" id="adListeC">${listeContenus()}</div>`;
  }
  function messageRelance(a) {
    const s = statut(a).cle, debut = `Bonjour ${a.prenom},\n\n`;
    const payer = "réglez votre abonnement par Mobile Money (Orange Money, MTN MoMo, Wave ou Moov Money) et envoyez-nous la référence du paiement.";
    if (s === "attente") return `${debut}Votre compte sur l'espace abonnés des Cours Sésame et SAJ est prêt. Pour l'activer, ${payer}\n\n${URL_ESPACE}`;
    if (s === "actif" && inactif(a)) {
      const recents = contenus.filter(c => c.publie && c.publie_le && Date.now() - new Date(c.publie_le) < 7 * 864e5).length;
      return `${debut}Nous ne vous avons pas vu dans votre espace abonnés des Cours Sésame et SAJ depuis quelques jours. Votre abonnement court jusqu'au ${dateFr(a.fin)} : il vous reste ${pluriel(joursRestants(a), "jour")} pour en profiter.${recents ? `\n\n${recents > 1 ? `${recents} nouveaux contenus ont été ajoutés` : "Un nouveau contenu a été ajouté"} cette semaine.` : ""}\n\nPour reprendre en un quart d'heure : la révision du jour, un sujet corrigé, ou les textes officiels. Si vous avez du mal à vous connecter, répondez-moi ici.\n\n${URL_ESPACE}`;
    }
    if (s === "bientot") return `${debut}Votre abonnement à l'espace abonnés des Cours Sésame et SAJ prend fin le ${dateFr(a.fin)}. Pour le renouveler, ${payer}`;
    if (s === "expire") return `${debut}Votre abonnement à l'espace abonnés des Cours Sésame et SAJ a pris fin le ${dateFr(a.fin)}. Pour retrouver l'accès, ${payer}`;
    if (s === "suspendu") return `${debut}Votre abonnement à l'espace abonnés des Cours Sésame et SAJ est suspendu depuis le ${dateFr(a.suspendu_depuis)}. Vos ${pluriel(joursRestants(a), "jour")} restants sont conservés : ils reprendront le jour de la réactivation.`;
    return debut;
  }
  const messageSuspension = a => `Bonjour ${a.prenom},\n\nVotre abonnement à l'espace abonnés des Cours Sésame et SAJ est suspendu à partir d'aujourd'hui. Vos ${pluriel(joursRestants(a), "jour")} restants sont conservés : ils reprendront le jour de la réactivation.`;
  const messageVip = a => `Bonjour ${a.prenom},\n\nVotre abonnement passe en VIP : l'espace VIP des Cours Sésame et SAJ vous est ouvert jusqu'à la fin de votre abonnement, avec nos ouvrages complets, nos vidéos réservées et les documents VIP.\nConnectez-vous ici : ${URL_ESPACE}`;
  const messageFinVip = a => `Bonjour ${a.prenom},\n\nL'accès VIP de votre abonnement aux Cours Sésame et SAJ est retiré à partir d'aujourd'hui. Votre abonnement continue normalement jusqu'à son terme : sujets corrigés, fiches de révision, QCM, textes et jurisprudence.`;
  const messageReactivation = (a, fin) => `Bonjour ${a.prenom},\n\nVotre abonnement à l'espace abonnés des Cours Sésame et SAJ est réactivé. Votre accès est ouvert jusqu'au ${dateFr(fin)}.\nConnectez-vous ici : ${URL_ESPACE}`;
  const moisCourant = auj().slice(0, 7);
  const encaisseCeMois = () => paiements.filter(p => p.cree_le.slice(0, 7) === moisCourant).reduce((s, p) => s + (p.montant || 0), 0);

  /* ---------- Connexion ---------- */
  function connexion() {
    racine.innerHTML = `<div class="ea-auth ad-connexion">
        <h3>Connexion administrateur</h3>
        <form class="form ea-form" id="adConnexion" novalidate>
          <div class="field full"><label for="aEmail">Adresse e-mail</label><input id="aEmail" type="email" autocomplete="email" required></div>
          <div class="field full"><label for="aMdp">Mot de passe</label><input id="aMdp" type="password" autocomplete="current-password" required></div>
          <p class="ea-msg" role="alert"></p>
          <button class="btn btn-navy" type="submit">Se connecter</button>
        </form>
      </div>`;
  }

  async function demarrer() {
    racine.setAttribute("aria-busy", "true");
    const { data: { session } } = await client.auth.getSession();
    if (!session) { connexion(); racine.removeAttribute("aria-busy"); return; }
    moi = session.user;
    const { data: adm } = await client.from("admins").select("user_id").eq("user_id", moi.id).maybeSingle();
    if (!adm) {
      racine.innerHTML = `<div class="ea-carte-info"><h3>Ce compte n'a pas accès à l'administration.</h3><p>Connecté : ${esc(moi.email)}</p><button class="btn btn-navy" type="button" data-action="sortir">Se déconnecter</button></div>`;
      racine.removeAttribute("aria-busy");
      return;
    }
    // Validation en deux étapes : sans le code, la base refuse les droits d'administrateur
    const etape = await E.etapeCode();
    if (etape === "code") { racine.removeAttribute("aria-busy"); await E.formulaireCode(racine); return demarrer(); }
    deuxEtapes = etape !== "aucun";
    await chargerFacteurs();
    try { await toutCharger(); afficher(); brancherDirect(); } catch (e) {
      racine.innerHTML = `<div class="ea-carte-info"><h3>Chargement impossible.</h3><p>${esc(messageErreur(e))}</p><button class="btn btn-navy" type="button" data-action="recharger">Réessayer</button></div>`;
    }
    racine.removeAttribute("aria-busy");
  }
  // Chargement en deux parties. La partie légère (abonnés, paiements, demandes, alertes) est relue par le suivi
  // en direct ; la partie lourde (contenus, lectures, statistiques, e-mails, agent…) seulement à l'ouverture,
  // après une action de l'administrateur, et au plus une fois tous les quarts d'heure : le trafic de la base
  // (offre gratuite, 5 Go par mois) n'est plus consommé toutes les 30 secondes.
  const DELAI_COMPLET = 15 * 60 * 1000;
  let derniereMajComplete = 0;
  async function toutCharger() {
    await Promise.all([chargerAbonnes(), chargerReste()]);
  }
  async function chargerAbonnes() {
    const [a, p, ap, act, cmd, nt, da, pvip, cv, al, sv] = await Promise.all([
      client.rpc("admin_liste_abonnes"),
      client.rpc("admin_paiements"),
      client.rpc("admin_appareils"),
      client.rpc("admin_activite"),
      client.from("commandes").select("*").order("cree_le", { ascending: false }),
      client.from("notes_abonnes").select("user_id, note"),
      client.from("demandes_activation").select("*").order("cree_le", { ascending: false }).limit(500),
      client.rpc("admin_periodes_vip"),
      client.from("copies_vip").select("*").order("cree_le", { ascending: false }).limit(300),
      client.rpc("admin_alertes", { p_jours: 7 }),
      client.from("sauvegardes").select("*").order("faite_le", { ascending: false }).limit(12)
    ]);
    const err = a.error || p.error;
    if (err) throw err;
    abonnes = a.data;
    try { const r = await client.from("associes").select("user_id"); associes = new Set((r.error ? [] : r.data).map(x => x.user_id)); } catch (e) { associes = new Set(); }
    // Suivi des associés, rechargé avec la liste (toutes les 30 secondes) : ouvertures et téléchargements des 7 derniers jours, pages lues du jour
    suiviAssocies = { ouvertures: [], pages: [], tele: [] };
    if (associes.size) {
      const ids = [...associes], il7j = new Date(Date.now() - 7 * 864e5).toISOString();
      try {
        const [o, pg, tc] = await Promise.all([
          client.from("lectures").select("user_id, contenu_id, ouvert_le").in("user_id", ids).gte("ouvert_le", il7j).order("ouvert_le", { ascending: false }).limit(300),
          client.from("pages_lues").select("user_id, contenu_id, page, lu_le").in("user_id", ids).eq("jour", new Date().toISOString().slice(0, 10)).order("lu_le", { ascending: false }).limit(1000),
          client.from("telechargements").select("user_id, titre, nb, cree_le").in("user_id", ids).gte("cree_le", il7j).order("cree_le", { ascending: false }).limit(100)
        ]);
        suiviAssocies = { ouvertures: o.data || [], pages: pg.data || [], tele: tc.data || [] };
      } catch (e) { /* la page s'affiche sans ce suivi */ }
    }
    try { const r = await client.from("acces_particuliers").select("user_id, copies, ouvrages, jusqu_au"); accesOfferts = new Map((r.error ? [] : r.data).map(x => [x.user_id, x])); } catch (e) { accesOfferts = new Map(); }
    try {
      const r = await client.from("profils_anciens").select("user_id, modifie_le, prenom, nom, telephone").order("modifie_le", { ascending: false }).limit(1000);
      anciens = new Map();
      for (const x of r.error ? [] : r.data) anciens.set(x.user_id, [...(anciens.get(x.user_id) || []), x]);
    } catch (e) { anciens = new Map(); }
    try { const r = await client.from("demandes_suppression").select("id, user_id, cree_le, motif").eq("statut", "en_attente").order("cree_le"); suppressions = r.error ? [] : r.data; } catch (e) { suppressions = []; }
    // Périodes VIP (admin_periodes_vip) : marque vip sur chaque paiement
    const vips = new Set((pvip.data || []).map(x => x.id));
    paiements = p.data.map(x => Object.assign(x, { vip: vips.has(x.id) }));
    copies = cv.data || [];
    // Outils ajoutés en octobre 2026 : tables absentes ou vides, la page fonctionne quand même
    commandes = cmd.data || []; notes = new Map((nt.data || []).map(x => [x.user_id, x.note]));
    demandes = da.data || [];
    // Pannes des envois automatiques (TikTok, Facebook, e-mails, tâches planifiées) : fonction ajoutée en décembre 2026
    alertes = al.error ? [] : (al.data || []);
    sauvegardes = sv.error ? [] : (sv.data || []);
    // Appareils utilisés ces 7 derniers jours (un compte ne s'utilise que sur un appareil à la fois)
    const appareils = new Map((ap.data || []).map(x => [x.user_id, Number(x.appareils_7j)]));
    // Dernier passage sur l'espace abonnés, dernière connexion et suspension en cours
    const activite = new Map((act.data || []).map(x => [x.user_id, x]));
    abonnes.forEach(x => {
      const v = activite.get(x.user_id) || {};
      Object.assign(x, { appareils: appareils.get(x.user_id) || 0, vu_le: v.vu_le || null, derniere_connexion: v.derniere_connexion || null, suspendu_depuis: v.suspendu_depuis || null });
    });
    derniereMaj = new Date(); majEnAttente = false;
  }
  async function chargerReste() {
    const [c, lec, ann, jr, bil, ar, ac, ae, tl, pl, lt, er, ee, cb, eb, vi, vj, pv, fr, pr, cap] = await Promise.all([
      client.from("contenus").select("*").order("publie_le", { ascending: false }),
      client.from("lectures").select("user_id, contenu_id, ouvert_le").gte("ouvert_le", new Date(Date.now() - 90 * 864e5).toISOString()).order("ouvert_le", { ascending: false }).limit(5000),
      client.from("annonces").select("*").order("cree_le", { ascending: false }),
      client.from("journal_admin").select("*").order("quand", { ascending: false }).limit(300),
      client.rpc("admin_bilan_passages"),
      client.from("agent_reglages").select("*").maybeSingle(),
      client.from("agent_consignes").select("cle, texte, maj_le"),
      client.from("agent_echanges").select("id, user_id, exercice, mode, matiere, sujet, note, cout_fcfa, statut, jetons_entree, jetons_sortie, jetons_cache, cree_le")
        .gte("cree_le", new Date(Date.now() - 62 * 864e5).toISOString()).order("cree_le", { ascending: false }).limit(1000),
      client.rpc("admin_telechargements", { p_jours: 60 }),
      client.rpc("admin_pages_lues", { p_jours: 30 }),
      client.rpc("telechargement_limites"),
      client.from("emails_reglages").select("*").maybeSingle(),
      client.from("emails_envoyes").select("*").order("cree_le", { ascending: false }).limit(300),
      client.rpc("admin_concours_blancs"),
      client.from("epreuves_blanches").select("id, concours, serie, ordre, epreuve, titre, nature, duree_minutes, publie").order("serie").order("ordre"),
      client.rpc("admin_visites", { p_heures: 48 }),
      client.rpc("admin_visites_jours", { p_jours: 30 }),
      client.rpc("admin_provenances", { p_jours: 30 }), client.rpc("admin_facebook_retombees", { p_jours: 90 }),
      client.from("prospects").select("id, cree_le, prenom, email, whatsapp, concours, fiche, source, resultat, accepte_offres, email_envoye, desinscrit_le").order("cree_le", { ascending: false }).limit(500),
      client.rpc("admin_capacite")
    ]);
    if (c.error) throw c.error;
    contenus = c.data;
    lectures = lec.data || []; annonces = ann.data || []; journal = jr.data || [];
    lireBilan(bil);
    emailsReglages = er.data || null; emailsEnvoyes = ee.data || [];
    blancs = cb.data || []; epreuvesB = eb.data || [];
    visites = vi.data || []; visitesJours = vj.data || [];
    provenances = pv.data || []; retombeesFb = fr.data || []; prospects = pr.data || [];
    // Témoignages d'admis (page temoignage/) : à vérifier puis publier sur l'accueil
    try { const es = await client.rpc("admin_essai"); essai = (es.data || [])[0] || null; } catch (e) { essai = null; }
    try { const cal = await client.from("calendrier_concours").select("*").order("debut", { ascending: false }).limit(300); calendrier = cal.data || []; } catch (e) { calendrier = []; }
    try { const tg = await client.from("temoignages_admis").select("*").order("cree_le", { ascending: false }).limit(200); temoignages = tg.data || []; } catch (e) { temoignages = []; }
    telechargements = tl.data || []; pagesLues = pl.data || []; limitesTele = (lt.data || [])[0] || null;
    agentReglages = ar.data || null; agentConsignes = new Map((ac.data || []).map(x => [x.cle, x])); agentEchanges = ae.data || [];
    capacite = cap.error ? null : cap.data;
    derniereMajComplete = Date.now();
  }

  /* ---------- Validation en deux étapes : activation et clés de secours ---------- */
  async function chargerFacteurs() {
    const { data } = await client.auth.mfa.listFactors();
    facteurs = ((data && data.totp) || []).filter(f => f.status === "verified")
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  }
  const estSecours = f => /^Clé de secours/.test(f.friendly_name || "");
  // Inscription d'une application d'authentification (Google Authenticator, Microsoft Authenticator…) par code QR.
  // Une « clé de secours » est un second facteur du même type : sa clé, recopiée sur papier ou scannée sur un
  // autre appareil, permet de se connecter si le téléphone habituel est perdu (Supabase n'a pas de codes de secours).
  async function activerDeuxEtapes(bouton, secours) {
    const zone = $("#adSecurite");
    bouton.disabled = true;
    // Une activation commencée puis abandonnée laisse un facteur non vérifié : on le retire avant d'en créer un autre
    const { data: l } = await client.auth.mfa.listFactors();
    for (const f of ((l && l.all) || []).filter(x => x.status !== "verified")) await client.auth.mfa.unenroll({ factorId: f.id });
    const nom = (secours ? "Clé de secours " : "Téléphone ") + new Date().toISOString().slice(0, 16).replace("T", " ");
    const { data, error } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: nom, issuer: "Les Cours Sésame et SAJ" });
    if (error) { bouton.disabled = false; toast(messageErreur(error)); return; }
    zone.classList.add("ad-securite-ouverte");
    zone.innerHTML = secours ? `<form class="form ea-form" data-form="mfa" data-secours="1" data-facteur="${esc(data.id)}" novalidate>
        <h3 class="full">Créer une clé de secours</h3>
        <ol class="ad-mfa-etapes full">
          <li>Recopiez cette clé <b>sur papier</b>, lettre par lettre, et rangez-la en lieu sûr, loin du téléphone (par exemple avec vos papiers importants) :
            <code class="ad-mdp ad-cle">${esc(data.totp.secret)}</code>
            <small>Vous pouvez aussi scanner ce code avec un second appareil (tablette, ancien téléphone) qui ne reste pas avec le premier :</small>
            <img class="ad-qr" src="${esc(data.totp.qr_code)}" width="200" height="200" alt="Code QR de la clé de secours"></li>
          <li>Pour vérifier la clé, ajoutez-la maintenant dans une application d'authentification (« Saisir une clé », puis tapez-la), puis saisissez le code à 6 chiffres affiché. Vous pourrez ensuite la retirer de cette application si elle reste sur le même téléphone.</li>
          <li>Si votre téléphone est perdu : installez une application d'authentification sur le nouveau, choisissez « Saisir une clé », tapez la clé recopiée, puis connectez-vous avec le code affiché.</li>
        </ol>
        <p class="ea-aide full">Cette clé vaut un accès complet à l'administration avec votre mot de passe : ne la photographiez pas, ne l'envoyez à personne et ne la gardez pas dans le téléphone.</p>
        <div class="field"><label for="adMfaCode">Code à 6 chiffres</label><input id="adMfaCode" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div>
        <p class="ea-msg" role="alert"></p>
        <button class="btn btn-navy" type="submit">Enregistrer la clé de secours</button>
        <button class="btn btn-ghost" type="button" data-action="secours-fermer">Annuler</button>
      </form>` : `<form class="form ea-form" data-form="mfa" data-facteur="${esc(data.id)}" novalidate>
        <h3 class="full">Activer la validation en deux étapes</h3>
        <ol class="ad-mfa-etapes full">
          <li>Installez sur votre téléphone <b>Google Authenticator</b> ou <b>Microsoft Authenticator</b> (gratuits, Play Store ou App Store).</li>
          <li>Dans l'application, touchez <b>+</b>, puis <b>Scanner un code QR</b>, et visez ce code :
            <img class="ad-qr" src="${esc(data.totp.qr_code)}" width="200" height="200" alt="Code QR à scanner avec l'application d'authentification">
            <small>Impossible de scanner ? Choisissez « Saisir une clé » et tapez : <code class="ad-mdp">${esc(data.totp.secret)}</code></small></li>
          <li>Saisissez ci-dessous le code à 6 chiffres que l'application affiche pour « Les Cours Sésame et SAJ ».</li>
        </ol>
        <div class="field"><label for="adMfaCode">Code à 6 chiffres</label><input id="adMfaCode" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div>
        <p class="ea-msg" role="alert"></p>
        <button class="btn btn-navy" type="submit">Activer</button>
      </form>`;
    $("#adMfaCode").focus();
  }
  // Bandeau de l'administration une fois la validation activée : rappelle de créer une clé de secours
  function blocSecours() {
    const n = facteurs.filter(estSecours).length;
    return n ? `<div class="ad-securite ad-securite-ok" id="adSecurite">
        <div><b>Validation en deux étapes activée</b> · ${facteurs.length} ${facteurs.length > 1 ? "appareils ou clés enregistrés" : "appareil ou clé enregistré"}, dont ${n} ${n > 1 ? "clés" : "clé"} de secours.</div>
        <button class="btn btn-ghost btn-sm" type="button" data-action="secours">Gérer</button>
      </div>` : `<div class="ad-securite" id="adSecurite">
        <div><b>Et si vous perdez votre téléphone ?</b> Sans lui, le code à 6 chiffres ne peut plus être affiché. Créez une clé de secours, à recopier sur papier : elle vous permettra de vous reconnecter depuis un nouveau téléphone.</div>
        <button class="btn btn-gold btn-sm" type="button" data-action="secours">Créer une clé de secours</button>
      </div>`;
  }
  function panneauSecours() {
    const zone = $("#adSecurite");
    zone.classList.add("ad-securite-ouverte");
    zone.innerHTML = `<h3>Appareils et clés de secours</h3>
      <p class="ea-aide">Chacun permet d'afficher le code à 6 chiffres demandé à la connexion. Si un téléphone est perdu, connectez-vous avec une clé de secours, puis retirez-le ici.</p>
      <ul class="ad-facteurs">${facteurs.map(f => `<li><span><b>${esc(f.friendly_name || "Application d'authentification")}</b><small>ajouté le ${dateFr(f.created_at)}</small></span>
        <button class="btn btn-ghost btn-sm" type="button" data-action="retirer-facteur" data-facteur="${esc(f.id)}"${facteurs.length < 2 ? " disabled title=\"Gardez au moins un appareil\"" : ""}>Retirer</button></li>`).join("")}</ul>
      <div class="ad-facteurs-actions">
        <button class="btn btn-gold btn-sm" type="button" data-action="cle-secours">Créer une clé de secours</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="secours-fermer">Fermer</button>
      </div>`;
  }

  /* ---------- Téléchargement des originaux (administrateur) ---------- */
  // Les fichiers du compartiment privé sont les originaux, sans filigrane : le nom de l'abonné n'est ajouté qu'à
  // l'affichage. La base n'en ouvre la lecture qu'à l'administrateur validé par le code (est_admin) et, pour les
  // seuls contenus publiés de leur formule, aux abonnés. Les fiches et QCM (texte) sont enregistrés en Word (.docx).
  const nettoyerNom = t => String(t || "contenu").normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "contenu";
  const extension = c => c.fichier ? (c.fichier.split(".").pop() || "pdf").toLowerCase() : "docx";
  const nomDeFichier = c => `${nettoyerNom(c.titre)}.${extension(c)}`;
  const telechargeable = c => !!c.fichier || c.type === "texte";
  // QCM rendu lisible (questions, propositions, bonne réponse, explication et référence)
  function texteDe(c) {
    const qcm = lireQcm(c);
    if (!qcm) return `${c.titre}\n\n${c.texte || ""}\n`;
    const L = "ABCDEFGH";
    return `${c.titre}\n${qcm.duree ? `Durée conseillée, ${qcm.duree} minutes\n` : ""}\n` + qcm.questions.map((q, i) =>
      `${i + 1}. ${q.q}\n${(q.options || []).map((o, j) => `   ${L[j]}. ${o}`).join("\n")}\n   Bonne réponse, ${L[q.bonne] || "?"}\n${q.explication ? `   Explication. ${q.explication}\n` : ""}${q.reference ? `   Référence. ${q.reference}\n` : ""}`).join("\n");
  }
  // Nom du fichier sans accents ni signes hors ASCII : certains navigateurs remplacent sinon le nom par « download »
  // (le contenu des fichiers, et les noms rangés dans une archive .zip, gardent leurs accents)
  const nomAscii = n => String(n).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/Œ/g, "OE")
    .replace(/æ/g, "ae").replace(/n°\s*/gi, "n ").replace(/[^\x20-\x7e]+/g, " ").replace(/\s+/g, " ").replace(/ \./g, ".").trim() || "fichier";
  const enregistrer = (blob, nom) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = nomAscii(nom);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  // Fichiers Word aux couleurs de la charte (assets/js/word.js) : logo de l'en-tête lu une fois, illustrations
  // des sujets lues sur le site. Cas pratique et commentaire en A4 paysage, le reste en A4 portrait.
  let logoWord = null;
  async function imageDuSite(chemin) {
    const rep = await fetch(ROOT + chemin);
    if (!rep.ok) throw new Error("HTTP " + rep.status);
    const blob = await rep.blob();
    const bmp = await createImageBitmap(blob);
    const im = { octets: new Uint8Array(await blob.arrayBuffer()), largeur: bmp.width, hauteur: bmp.height, ext: /\.png$/i.test(chemin) ? "png" : "jpeg" };
    if (bmp.close) bmp.close();
    return im;
  }
  // Même document en Word ou en PDF (assets/js/pdf-doc.js, qui charge pdf-lib et les polices à la première demande)
  const FORMATS = { word: { ext: "docx", nom: "Word" }, pdf: { ext: "pdf", nom: "PDF" } };
  const typeDe = format => format === "pdf" ? "application/pdf" : Word.TYPE;
  async function fichierDoc(o, format) {
    const outil = format === "pdf" ? window.PdfDoc : window.Word;
    if (!outil) throw new Error(`L'outil ${format === "pdf" ? "PDF" : "Word"} n'est pas chargé. Rechargez la page.`);
    if (logoWord === null) { try { logoWord = await imageDuSite("assets/img/logo-documents.png"); } catch (e) { logoWord = false; } }
    const d = Object.assign({ logo: logoWord || null, image: imageDuSite }, o);
    return format === "pdf" ? PdfDoc.pdf(d, { racine: ROOT }) : Word.docx(d);
  }
  const fichierWord = o => fichierDoc(o, "word");
  const enPaysage = t => /cas.pratique|commentaire/i.test(t || "");
  // Fiche ou QCM en texte : le titre en tête du fichier, la matière en sous-titre et dans l'en-tête
  function wordContenu(c) {
    const corps = lireQcm(c) ? texteDe(c).split("\n").slice(1).join("\n") : c.texte || "";
    const matiere = (c.matiere || "").split("·").pop().trim();
    return fichierWord({ titre: c.titre, sousTitre: c.matiere || "", entete: matiere || undefined, paysage: enPaysage(c.titre), sections: [{ texte: corps }] });
  }
  async function telechargerContenu(c, bouton) {
    if (!c.fichier) {
      try { enregistrer(new Blob([await wordContenu(c)], { type: Word.TYPE }), nomDeFichier(c)); } catch (e) { toast(e && e.message ? e.message : messageErreur(e)); }
      return;
    }
    bouton.disabled = true;
    const { data, error } = await client.storage.from("exclusif").createSignedUrl(c.fichier, 120, { download: nomDeFichier(c) });
    bouton.disabled = false;
    if (error || !data) { toast(messageErreur(error || new Error("Fichier introuvable"))); return; }
    const a = document.createElement("a");
    a.href = data.signedUrl; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
  }
  // Extraction de pages : « 3-7, 12, 20-25 » donne un PDF des seules pages demandées, dans l'ordre saisi,
  // tirées du fichier d'origine (sans filigrane). La bibliothèque pdf-lib n'est chargée qu'à la première demande.
  function lirePages(texte, total) {
    const pages = [];
    for (const morceau of String(texte).split(/[,;\s]+/).filter(Boolean)) {
      const m = morceau.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) throw new Error(`« ${morceau} » n'est pas une page ni un intervalle (exemple : 3-7, 12).`);
      const a = +m[1], b = m[2] ? +m[2] : a;
      if (a < 1 || b < a || b > total) throw new Error(`Pages ${morceau} hors du document, qui compte ${total} pages.`);
      for (let n = a; n <= b; n++) pages.push(n);
    }
    if (!pages.length) throw new Error("Indiquez au moins une page.");
    return pages;
  }
  function formulairePages(c) {
    return `<form class="form ad-form" data-form="pages" novalidate>
        <div class="field full"><label>Pages à télécharger</label><input name="pages" placeholder="Exemple : 3-7, 12, 20-25" autocomplete="off" required></div>
        <small class="ad-note full">Pages du fichier PDF, séparées par des virgules ; un tiret pour un intervalle. Fichier d'origine, sans filigrane.</small>
        <p class="ea-msg full" role="alert"></p>
        <button class="btn btn-gold btn-sm" type="submit">Télécharger ces pages</button>
      </form>`;
  }
  async function telechargerPages(c, texte, f, msg, bouton) {
    bouton.disabled = true;
    msg.textContent = "Préparation du fichier…";
    try {
      await new Promise((ok, ko) => {
        if (window.PDFLib) return ok();
        const s = document.createElement("script");
        s.src = "../../assets/vendor/pdf-lib-1.17.1/pdf-lib.min.js"; s.onload = ok; s.onerror = () => ko(new Error("Chargement de l'outil PDF impossible."));
        document.head.appendChild(s);
      });
      const { data, error } = await client.storage.from("exclusif").createSignedUrl(c.fichier, 300);
      if (error || !data) throw error || new Error("Fichier introuvable");
      const rep = await fetch(data.signedUrl);
      if (!rep.ok) throw new Error("Téléchargement impossible (" + rep.status + ").");
      const source = await PDFLib.PDFDocument.load(await rep.arrayBuffer(), { ignoreEncryption: true });
      const pages = lirePages(texte, source.getPageCount());
      const cible = await PDFLib.PDFDocument.create();
      (await cible.copyPages(source, pages.map(n => n - 1))).forEach(p => cible.addPage(p));
      cible.setTitle(`${c.titre} (pages ${texte.replace(/\s+/g, "")})`);
      const nom = `${nettoyerNom(c.titre)} (p. ${texte.replace(/\s+/g, "").replace(/,/g, ", ")}).pdf`;
      enregistrer(new Blob([await cible.save()], { type: "application/pdf" }), nom);
      msg.textContent = `${pages.length} page${pages.length > 1 ? "s" : ""} sur ${source.getPageCount()} téléchargée${pages.length > 1 ? "s" : ""}.`;
    } catch (e) {
      msg.textContent = e && e.message ? e.message : messageErreur(e);
    }
    bouton.disabled = false;
  }
  // Archive .zip sans compression (les PDF et vidéos sont déjà compressés), noms en UTF-8
  const TABLE_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = o => { let c = 0xffffffff; for (let i = 0; i < o.length; i++) c = TABLE_CRC[(c ^ o[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function archiveZip(fichiers) {
    const enc = new TextEncoder(), parts = [], centre = [], d = new Date();
    const heure = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const jour = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let pos = 0;
    for (const f of fichiers) {
      const nom = enc.encode(f.nom), crc = crc32(f.octets), n = f.octets.length;
      const loc = new DataView(new ArrayBuffer(30));
      loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true);
      loc.setUint16(10, heure, true); loc.setUint16(12, jour, true); loc.setUint32(14, crc, true);
      loc.setUint32(18, n, true); loc.setUint32(22, n, true); loc.setUint16(26, nom.length, true);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
      cen.setUint16(12, heure, true); cen.setUint16(14, jour, true); cen.setUint32(16, crc, true);
      cen.setUint32(20, n, true); cen.setUint32(24, n, true); cen.setUint16(28, nom.length, true); cen.setUint32(42, pos, true);
      parts.push(loc.buffer, nom, f.octets);
      centre.push(cen.buffer, nom);
      pos += 30 + nom.length + n;
    }
    const tailleCentre = centre.reduce((t, x) => t + x.byteLength, 0);
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true);
    fin.setUint32(12, tailleCentre, true); fin.setUint32(16, pos, true);
    return new Blob([...parts, ...centre, fin.buffer], { type: "application/zip" });
  }
  // Rangement dans l'archive : un dossier par famille (Ouvrage, Corrigé, Fiches, QCM…), d'après la matière
  const dossierDe = c => nettoyerNom((c.matiere || "").split("·")[0].trim() || (TYPES[c.type] || {}).nom || "Autres");
  // Tous les contenus, ou les seules fiches de révision (bouton « fiches »)
  const estFiche = c => /^fiches/i.test(c.matiere || "");
  async function telechargerTout(bouton, quoi) {
    const fiches = quoi === "fiches";
    const liste = contenus.filter(telechargeable).filter(c => !fiches || estFiche(c));
    if (!liste.length) { toast("Aucun fichier à télécharger."); return; }
    if (!confirm(fiches
      ? `Télécharger les ${liste.length} fiches de révision en un seul fichier .zip ?\n\nFichiers d'origine, sans filigrane, rangés par matière. Gardez l'archive pour vous.`
      : `Télécharger les ${liste.length} contenus en un seul fichier .zip ?\n\nIl s'agit des fichiers d'origine, sans filigrane. Gardez l'archive pour vous : elle contient vos ouvrages complets.`)) return;
    const libelle = bouton.textContent;
    bouton.disabled = true;
    telechargement = true;
    const fichiers = [], pris = new Set(), echecs = [], total = liste.length;
    let fait = 0;
    const majLibelle = () => { bouton.textContent = `Téléchargement… ${fait} / ${total}`; };
    const suivant = async () => {
      while (liste.length) {
        const c = liste.shift();
        try {
          let octets;
          if (c.fichier) {
            const { data, error } = await client.storage.from("exclusif").createSignedUrl(c.fichier, 300);
            if (error || !data) throw error || new Error("introuvable");
            const rep = await fetch(data.signedUrl);
            if (!rep.ok) throw new Error("HTTP " + rep.status);
            octets = new Uint8Array(await rep.arrayBuffer());
          } else octets = await wordContenu(c);
          const dossier = fiches ? nettoyerNom((c.matiere || "").split("·").slice(1).join(" ").trim() || "Fiches") : dossierDe(c);
          let nom = `${dossier}/${nomDeFichier(c)}`, k = 2;
          while (pris.has(nom.toLowerCase())) nom = `${dossier}/${nettoyerNom(c.titre)} (${k++}).${extension(c)}`;
          pris.add(nom.toLowerCase());
          fichiers.push({ nom, octets });
        } catch (e) { echecs.push(c.titre); }
        fait++;
        majLibelle();
      }
    };
    majLibelle();
    await Promise.all([suivant(), suivant(), suivant()]);
    majLibelle();
    if (fichiers.length) enregistrer(archiveZip(fichiers), `${fiches ? "Fiches de revision" : "Contenus exclusifs"} Cours Sesame ${auj()}.zip`);
    telechargement = false;
    bouton.textContent = libelle;
    bouton.disabled = false;
    const quoiT = fiches ? "fiches téléchargées" : "contenus téléchargés";
    toast(echecs.length ? `${fichiers.length} ${quoiT}. Échec pour ${echecs.length} : ${echecs.slice(0, 3).join(", ")}${echecs.length > 3 ? "…" : ""}` : `${fichiers.length} ${quoiT}.`);
  }

  /* ---------- Agent de révision : texte des contenus pour la recherche ---------- */
  // Le texte de chaque page des PDF est extrait ici, dans le navigateur de l'administrateur, puis enregistré dans la
  // table « passages », réservée à l'administrateur. Une page sans texte lisible (image scannée) est enregistrée
  // vide et le bilan la signale. Les fiches et QCM sont découpés en parties d'environ 3 000 caractères.
  const indexable = c => (c.type === "pdf" && !!c.fichier) || c.type === "texte";
  const nettoyerTexte = t => t.replace(/\u0000/g, "").replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 20000);
  function decouper(texte, taille = 3000) {
    const parts = [];
    let cur = "";
    for (const para of texte.split(/\n{2,}/)) {
      if (cur && cur.length + para.length > taille) { parts.push(cur); cur = ""; }
      cur += (cur ? "\n\n" : "") + para;
    }
    if (cur) parts.push(cur);
    return parts.length ? parts : [""];
  }
  async function pagesDe(c, lib) {
    if (!c.fichier) return decouper(texteDe(c)).map(nettoyerTexte);
    const { data, error } = await client.storage.from("exclusif").createSignedUrl(c.fichier, 300);
    if (error || !data) throw error || new Error("introuvable");
    const rep = await fetch(data.signedUrl);
    if (!rep.ok) throw new Error("HTTP " + rep.status);
    const doc = await lib.getDocument({ data: new Uint8Array(await rep.arrayBuffer()), isEvalSupported: false, enableXfa: false }).promise;
    const pages = [];
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const { items } = await page.getTextContent();
        pages.push(nettoyerTexte(items.map(i => (i.str || "") + (i.hasEOL ? "\n" : "")).join("")));
        page.cleanup();
      }
    } finally { doc.destroy(); }
    return pages;
  }
  const lireBilan = r => { bilanPassages = !r || r.error ? null : new Map((r.data || []).map(x => [x.contenu_id, x])); };
  async function indexerContenus(bouton) {
    const liste = contenus.filter(indexable);
    if (!liste.length) { toast("Aucun contenu à préparer."); return; }
    if (!confirm(`Préparer le texte des ${liste.length} contenus pour l'agent de révision ?\n\nLe texte de chaque page est extrait ici puis enregistré dans la base, où seul l'administrateur peut le lire. Comptez quelques minutes et gardez la page ouverte.`)) return;
    const libelle = bouton.textContent;
    bouton.disabled = true;
    telechargement = true;
    const echecs = [];
    try {
      const lib = await E.chargerPdfJs();
      for (const [k, c] of liste.entries()) {
        bouton.textContent = `Préparation… ${k + 1} / ${liste.length}`;
        try {
          const pages = await pagesDe(c, lib);
          const ancien = await client.from("passages").delete().eq("contenu_id", c.id);
          if (ancien.error) throw ancien.error;
          for (let i = 0; i < pages.length; i += 100) {
            const { error } = await client.from("passages").insert(pages.slice(i, i + 100).map((texte, j) => ({ contenu_id: c.id, page: i + j + 1, texte })));
            if (error) throw error;
          }
        } catch (e) { echecs.push(c.titre); }
      }
      // Fréquence des mots, qui sert à la recherche des passages par l'agent
      await client.rpc("admin_actualiser_lexiques");
      lireBilan(await client.rpc("admin_bilan_passages"));
    } catch (e) { echecs.push(messageErreur(e)); }
    telechargement = false;
    bouton.disabled = false;
    bouton.textContent = libelle;
    redessiner();
    toast(echecs.length ? `Texte préparé, sauf pour ${echecs.length} : ${echecs.slice(0, 3).join(", ")}${echecs.length > 3 ? "…" : ""}` : "Texte de tous les contenus préparé.");
  }
  function blocAgent() {
    const total = contenus.filter(indexable).length;
    if (!total) return "";
    let resume = "Pas encore préparé.";
    if (bilanPassages && bilanPassages.size) {
      const L = [...bilanPassages.values()], somme = k => L.reduce((t, x) => t + Number(x[k] || 0), 0);
      const nb = n => Number(n).toLocaleString("fr-FR");
      const scans = contenus.filter(c => { const x = bilanPassages.get(c.id); return x && x.pages_vides > 0; })
        .map(c => { const x = bilanPassages.get(c.id); return `${esc(c.titre)} (${x.pages_vides} sur ${x.pages})`; });
      resume = `${L.length} contenus sur ${total} préparés, ${nb(somme("pages"))} pages, ${nb(somme("caracteres"))} caractères.`
        + (scans.length ? `<br>Pages sans texte lisible (images scannées) : ${scans.join(", ")}.` : "");
    }
    return `<div class="ad-telecharger">
        <button class="btn btn-ghost btn-sm" type="button" data-action="indexer">Préparer le texte pour l'agent de révision</button>
        <small>${resume} À relancer après l'ajout ou le remplacement d'un fichier.</small>
      </div>`;
  }

  /* ---------- Affichage ---------- */
  function afficher() {
    const actifs = abonnes.filter(a => a.actif && !a.suspendu_depuis).length;
    const enligne = abonnes.filter(enLigne).length;
    const attente = abonnes.filter(a => statut(a).cle === "attente").length;
    const suspendus = abonnes.filter(a => a.suspendu_depuis).length;
    const bientot = abonnes.filter(a => statut(a).cle === "bientot").length;
    racine.innerHTML = `<div class="ea-compte">
        <span>Administration · <b>${esc(moi.email)}</b></span>
        <div class="ea-compte-actions"><a class="btn btn-ghost btn-sm" href="../">Voir l'espace abonnés</a><button class="btn btn-ghost btn-sm" type="button" data-action="sortir">Se déconnecter</button></div>
      </div>
      ${deuxEtapes ? blocSecours() : `<div class="ad-securite" id="adSecurite">
        <div><b>Protégez l'administration.</b> Activez la validation en deux étapes : à chaque connexion, en plus du mot de passe, un code à 6 chiffres affiché par une application sur votre téléphone sera demandé. Un mot de passe volé ne suffira plus.</div>
        <button class="btn btn-gold btn-sm" type="button" data-action="mfa">Activer</button>
      </div>`}
      <div class="ad-stats ad-stats-5">
        <div><b>${actifs}</b><span>Abonnements en cours</span></div>
        <div><b>${enligne}</b><span>En ligne maintenant</span></div>
        <div><b>${attente}</b><span>En attente d'activation</span></div>
        <div><b>${bientot}</b><span>Fin sous 7 jours${suspendus ? ` · ${pluriel(suspendus, "suspendu")}` : ""}</span></div>
        <div><b>${fcfa(encaisseCeMois())}</b><span>Encaissé ce mois-ci</span></div>
      </div>
      ${aFaireHTML()}
      ${ongletsHTML()}
      <div id="adPanneau">${panneau()}</div>`;
    majIndicateur();
  }
  // Quatre rubriques, chacune avec ses onglets ; le nombre entre parenthèses signale ce qui attend une action
  const GROUPES = () => [
    ["abonnes", "Abonnés", [["direct", "En direct"], ["abonnes", `Abonnés (${abonnes.length})`], ["demandes", `Demandes${demandesEnAttente().length + suppressions.length ? ` (${demandesEnAttente().length + suppressions.length})` : ""}`],
      ["relances", `Relances${nbRelances() ? ` (${nbRelances()})` : ""}`], ["paiements", "Paiements"], ["commandes", `Commandes${commandesATraiter() ? ` (${commandesATraiter()})` : ""}`]], demandesEnAttente().length + nbRelances() + commandesATraiter()],
    ["contenus", "Contenus", [["contenus", `Contenus (${contenus.length})`], ["copies", `Copies VIP${copiesACorriger().length ? ` (${copiesACorriger().length})` : ""}`], ["blancs", "Concours blancs"], ["telechargements", "Téléchargements"]], copiesACorriger().length],
    ["communication", "Communication", [["emails", "E-mails"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["agent", "Agent"]], alertes.length],
    ["pilotage", "Pilotage", [["ventes", "Ventes"], ["stats", "Statistiques"], ["visites", "Visites du site"], ["capacite", "Capacité et sauvegardes"], ["journal", "Journal"]], alertesPilotage().length]
  ];
  const groupeDe = o => GROUPES().find(g => g[2].some(t => t[0] === o)) || GROUPES()[0];
  function ongletsHTML() {
    const groupes = GROUPES(), courant = groupeDe(onglet);
    return `<div class="ea-onglets ad-groupes" role="tablist" aria-label="Rubriques de l'administration">
        ${groupes.map(([id, nom, , n]) => `<button type="button" role="tab" data-groupe="${id}" aria-selected="${courant[0] === id}">${nom}${n ? `<span class="ad-pastille-n">${n}</span>` : ""}</button>`).join("")}
      </div>
      <div class="ea-onglets ad-onglets" role="tablist" aria-label="${esc(courant[1])}">
        ${courant[2].map(([v, l]) => `<button type="button" role="tab" data-onglet="${v}" aria-selected="${onglet === v}">${l}</button>`).join("")}
      </div>`;
  }
  // Demande d'activation : ligne avec ses actions (même mécanique que les lignes d'abonnés)
  function ligneDemande(d) {
    const a = abonnes.find(x => x.user_id === d.user_id);
    if (!a) return "";
    const retour = retours[a.user_id] || "";
    return `<article class="ad-ligne ad-ligne-demande" data-uid="${esc(a.user_id)}">
        <div class="ad-ident">
          <div class="ad-nom"><b>${esc(a.prenom)} ${esc(a.nom)}</b><span class="ad-badge ad-${statut(a).cle}">${esc(statut(a).texte)}</span></div>
          <small>${detailDemande(d)} · envoyée ${ilYa(d.cree_le)} · <a href="https://wa.me/${numeroWa(a.telephone)}" target="_blank" rel="noopener">${esc(a.telephone)}</a></small>
        </div>
        <div class="ad-actions">
          <button class="btn btn-navy btn-sm" type="button" data-action="activer">Vérifier et activer</button>
          <button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="refuser-demande">Refuser</button>
        </div>
        <div class="ad-zone"${retour ? "" : " hidden"}>${retour}</div>
      </article>`;
  }
  function aFaireHTML() {
    const att = demandesEnAttente(), m = lireRelances();
    const sansRelance = l => l.filter(a => !relanceRecente(a.user_id, m));
    const fin7 = sansRelance(abonnes.filter(a => statut(a).cle === "bientot"));
    const inactifs = sansRelance(abonnes.filter(a => statut(a).cle === "actif" && inactif(a)));
    const nouveaux = abonnes.filter(a => statut(a).cle === "attente" && !demandeDe(a.user_id) && Date.now() - new Date(a.inscrit_le) < 2 * 864e5);
    const cmd = commandesATraiter();
    const rappels = [
      [fin7.length, fin7.length > 1 ? `${fin7.length} abonnements finissent dans les 7 jours, sans relance récente` : "1 abonnement finit dans les 7 jours, sans relance récente", "relances"],
      [inactifs.length, inactifs.length > 1 ? `${inactifs.length} abonnés payants ne sont pas passés depuis ${JOURS_INACTIF} jours ou plus` : `1 abonné payant n'est pas passé depuis ${JOURS_INACTIF} jours ou plus`, "relances"],
      [nouveaux.length, nouveaux.length > 1 ? `${nouveaux.length} comptes créés depuis 48 heures, sans demande d'activation` : "1 compte créé depuis 48 heures, sans demande d'activation", "abonnes:attente"],
      [cmd, cmd > 1 ? `${cmd} commandes d'ouvrages à traiter` : "1 commande d'ouvrages à traiter", "commandes"],
      [copiesACorriger().length, copiesACorriger().length > 1 ? `${copiesACorriger().length} copies VIP à corriger` : "1 copie VIP à corriger", "copies"],
      ...alertesPilotage().map(t => [1, t, "capacite"])
    ].filter(x => x[0]);
    const pannes = blocAlertes();
    const total = att.length + rappels.length + (pannes ? 1 : 0);
    return `<details class="ad-afaire"${total || retourAFaire ? " open" : ""}>
        <summary><h3>À faire aujourd'hui</h3><span class="n">${total ? `${att.length + rappels.reduce((n, x) => n + x[0], 0) + alertes.length}` : "0"}</span></summary>
        ${retourAFaire ? `<div class="ad-direct-retour">${retourAFaire}<button class="btn btn-ghost btn-sm" type="button" data-action="masquer-retour">Masquer</button></div>` : ""}
        ${pannes}
        ${att.length ? `<h4>${att.length > 1 ? `${att.length} demandes d'activation à vérifier` : "1 demande d'activation à vérifier"}</h4><div class="ad-liste">${att.map(ligneDemande).join("")}</div>` : ""}
        ${rappels.length ? `<ul class="ad-afaire-liste">${rappels.map(([, t, o]) => `<li><span>${t}</span><button class="btn btn-ghost btn-sm" type="button" data-aller="${o}">Voir</button></li>`).join("")}</ul>` : ""}
        ${total ? "" : `<p class="ea-vide">Rien d'urgent. Tout est à jour.</p>`}
      </details>`;
  }
  // Pannes des envois automatiques, en tête de « À faire aujourd'hui » : une ligne par service, avec le détail
  // de chaque échec (date, titre, message d'erreur). Une alerte disparaît d'elle-même au bout de 7 jours,
  // ou dès que la publication est reprogrammée ou annulée.
  const SOURCES_ALERTE = [
    ["tiktok", "publication TikTok en échec", "publications TikTok en échec", "tiktok"],
    ["facebook", "publication Facebook en échec", "publications Facebook en échec", "facebook"],
    ["email", "e-mail non envoyé", "e-mails non envoyés", "emails"],
    ["tache", "tâche planifiée en échec", "tâches planifiées en échec", ""]
  ];
  function blocAlertes() {
    if (!alertes.length) return "";
    const lignes = SOURCES_ALERTE.map(([src, un, plusieurs, ong]) => {
      const l = alertes.filter(x => x.source === src);
      if (!l.length) return "";
      return `<li class="ad-panne"><span><b>${l.length > 1 ? `${l.length} ${plusieurs}` : `1 ${un}`}</b> ces 7 derniers jours</span>${ong ? `<button class="btn btn-ghost btn-sm" type="button" data-aller="${ong}">Voir</button>` : ""}
          <details><summary>Détail</summary><ul>${l.map(x => `<li>${dateHeure(x.quand)}${x.titre ? ` · ${esc(x.titre)}` : ""}<small>${esc(x.erreur || "Sans message d'erreur")}</small></li>`).join("")}</ul></details></li>`;
    }).join("");
    return `<h4 class="ad-pannes-titre">Envois automatiques en panne</h4>
      <ul class="ad-afaire-liste ad-pannes">${lignes}</ul>
      <p class="ad-note">Une publication en échec ou manquée ne repart pas seule. Reprogrammez-la ou annulez-la (onglets TikTok et Facebook), ou demandez-nous de la corriger.</p>`;
  }
  // Onglet Demandes : toutes les demandes d'activation, les plus récentes d'abord
  function panneauDemandes() {
    const att = demandesEnAttente(), autres = demandes.filter(d => d.statut !== "en_attente");
    const nomStatut = { validee: ["actif", "Validée"], refusee: ["partage", "Refusée"] };
    return `<p class="ad-note">Les abonnés envoient leur demande depuis leur espace, avec la formule choisie et la référence de leur paiement Mobile Money. Vérifiez le paiement dans votre application avant de valider. Une demande est marquée « Validée » dès qu'une période d'abonnement est enregistrée pour le compte.</p>
      ${suppressions.length ? `<section class="ad-bloc"><h3>Suppressions de compte demandées <span class="n">${suppressions.length}</span></h3>
        <p class="ad-note">L'abonné a demandé, depuis « Mon compte », la suppression de son compte. La politique de confidentialité promet de la faire au plus tard 30 jours après la demande. La suppression efface le compte, le profil, les lectures, la progression et les copies du mois ; les paiements sont gardés pour la comptabilité, sans nom ni coordonnées.</p>
        <div class="ad-liste">${suppressions.map(x => { const a = abonnes.find(y => y.user_id === x.user_id); const limite = new Date(new Date(x.cree_le).getTime() + 30 * 864e5).toISOString().slice(0, 10); return `<article class="ad-ligne">
          <div class="ad-ident"><div class="ad-nom"><b>${a ? `${esc(a.prenom)} ${esc(a.nom)}` : "Compte"}</b> <span class="ad-badge ad-ecart">À supprimer avant le ${dateFr(limite)}</span></div>
          <small>Demande du ${dateFr(String(x.cree_le).slice(0, 10))}${a ? ` · ${esc(a.email || "")} · ${esc(a.telephone || "")}` : ""}${x.motif ? ` · motif : ${esc(x.motif)}` : ""}</small></div>
          <div class="ad-actions"><button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="suppression-executer" data-uid="${esc(x.user_id)}">Supprimer le compte</button></div>
        </article>`; }).join("")}</div></section>` : ""}
      <section class="ad-bloc"><h3>En attente <span class="n">${att.length}</span></h3>${att.length ? `<div class="ad-liste">${att.map(ligneDemande).join("")}</div>` : `<p class="ea-vide">Aucune demande en attente.</p>`}</section>
      <section class="ad-bloc"><h3>Traitées <span class="n">${autres.length}</span></h3>${autres.length ? `<div class="ad-tableau" role="region" aria-label="Demandes traitées" tabindex="0"><table>
        <thead><tr><th>Envoyée le</th><th>Abonné</th><th>Demande</th><th>État</th><th>Traitée le</th></tr></thead>
        <tbody>${autres.map(d => { const a = abonnes.find(x => x.user_id === d.user_id); const st = nomStatut[d.statut] || ["avenir", d.statut]; return `<tr><td>${dateFr(d.cree_le)}</td><td>${a ? `${esc(a.prenom)} ${esc(a.nom)}` : "Compte supprimé"}</td><td>${detailDemande(d)}</td><td><span class="ad-badge ad-${st[0]}">${st[1]}</span>${d.motif ? `<small>${esc(d.motif)}</small>` : ""}</td><td>${d.traitee_le ? dateFr(d.traitee_le) : ""}</td></tr>`; }).join("")}</tbody>
      </table></div>` : `<p class="ea-vide">Aucune demande traitée pour le moment.</p>`}</section>`;
  }

  // Copies VIP : une par mois et par abonné VIP, à corriger et noter sur 20. Les fichiers (photos ou PDF de la copie)
  // s'ouvrent par un lien signé de quelques minutes ; le corrigé annoté éventuel est rangé dans le dossier de l'abonné.
  const EPREUVES_COPIE = { dissertation: "Dissertation", cas_pratique: "Cas pratique", commentaire: "Commentaire", note_synthese: "Note de synthèse", sog: "SOG", autre: "Autre épreuve" };
  const copiesACorriger = () => copies.filter(x => x.statut === "deposee");
  const nomFichierCopie = ch => ch.split("/").pop();
  function ligneCopie(x) {
    const a = abonnes.find(y => y.user_id === x.user_id);
    const retour = retours["copie" + x.id] || "";
    return `<article class="ad-ligne" data-copie="${x.id}">
        <div class="ad-ident">
          <div class="ad-nom"><b>${a ? `${esc(a.prenom)} ${esc(a.nom)}` : "Compte supprimé"}</b><span class="ad-badge ${x.statut === "corrigee" ? "ad-actif" : "ad-attente"}">${x.statut === "corrigee" ? `Corrigée · ${String(x.note).replace(".", ",")}/20` : "À corriger"}</span></div>
          <small>${esc(EPREUVES_COPIE[x.epreuve] || x.epreuve)} · déposée le ${dateFr(String(x.cree_le).slice(0, 10))} (${ilYa(x.cree_le)})${a ? ` · <a href="https://wa.me/${numeroWa(a.telephone)}" target="_blank" rel="noopener">${esc(a.telephone)}</a>` : ""}</small>
        </div>
        <details class="ad-copie">
          <summary>Sujet, copie et correction</summary>
          <p><b>Sujet :</b> ${esc(x.sujet)}</p>
          ${x.fichiers.length ? `<p class="ad-outils-ligne">${x.fichiers.map((ch, i) => `<button class="btn btn-ghost btn-sm" type="button" data-copie-fichier="${esc(ch)}">Fichier ${i + 1}</button>`).join("")}</p>` : ""}
          ${x.texte ? `<div class="ad-copie-texte">${esc(x.texte).replace(/\n/g, "<br>")}</div>` : ""}
          <form class="form ad-form" data-form="corriger-copie" novalidate>
            <div class="field"><label>Note sur 20</label><input name="note" type="number" min="0" max="20" step="0.25" inputmode="decimal" value="${x.note ?? ""}" required></div>
            <div class="field"><label>Corrigé annoté (PDF ou photo, facultatif)</label><input name="fichier" type="file" accept="application/pdf,image/jpeg,image/png">${x.fichier_corrige ? `<small class="ad-note">Déjà joint : ${esc(nomFichierCopie(x.fichier_corrige))}</small>` : ""}</div>
            <div class="field full"><label>Appréciation générale</label><textarea name="appreciation" maxlength="4000" rows="4">${esc(x.appreciation || "")}</textarea></div>
            <div class="field full"><label>Correction détaillée (facultatif)</label><textarea name="correction" maxlength="60000" rows="8">${esc(x.correction || "")}</textarea></div>
            <p class="ea-msg full" role="alert"></p>
            <button class="btn btn-gold" type="submit">${x.statut === "corrigee" ? "Mettre à jour la correction" : "Envoyer la correction"}</button>
          </form>
        </details>
        <div class="ad-zone"${retour ? "" : " hidden"}>${retour}</div>
      </article>`;
  }
  function panneauCopies() {
    const att = copiesACorriger(), faites = copies.filter(x => x.statut === "corrigee");
    return `<p class="ad-note">Chaque abonné VIP peut déposer une copie par mois civil : texte tapé, ou photos et PDF de sa copie manuscrite. Corrigez-la, notez-la sur 20 et, si vous le souhaitez, joignez la copie annotée : l'abonné lit sa correction dans son espace. Prévenez-le ensuite sur WhatsApp.</p>
      <section class="ad-bloc"><h3>À corriger <span class="n">${att.length}</span></h3>${att.length ? `<div class="ad-liste">${att.slice().reverse().map(ligneCopie).join("")}</div>` : `<p class="ea-vide">Aucune copie en attente.</p>`}</section>
      <section class="ad-bloc"><h3>Corrigées <span class="n">${faites.length}</span></h3>${faites.length ? `<div class="ad-liste">${faites.map(ligneCopie).join("")}</div>` : `<p class="ea-vide">Aucune copie corrigée pour le moment.</p>`}</section>`;
  }

  // Redessine la page (onglets compris) sans bouger la position de lecture
  const redessiner = () => { const y = scrollY; afficher(); scrollTo(0, y); };
  const PANNEAUX = { demandes: () => panneauDemandes(), direct: () => panneauDirect(), visites: () => panneauVisites(), abonnes: () => panneauAbonnes(), relances: () => panneauRelances(), commandes: () => panneauCommandes(),
    contenus: () => panneauContenus(), copies: () => panneauCopies(), paiements: () => panneauPaiements(), stats: () => panneauStats(), ventes: () => panneauVentes(), agent: () => panneauAgent(), blancs: () => panneauBlancs(), telechargements: () => panneauTelechargements(), emails: () => panneauEmails(), tiktok: () => panneauTiktok(), facebook: () => panneauFacebook(), capacite: () => panneauCapacite(), journal: () => panneauJournal() };
  const panneau = () => (PANNEAUX[onglet] || PANNEAUX.direct)();

  /* ---------- Visites du site public, actualisées toutes les 15 secondes ---------- */
  // Chaque page vue du site est enregistrée par assets/js/visite.js : identifiant anonyme propre au navigateur,
  // compte abonné si le visiteur est connecté, page, provenance et appareil (jamais l'adresse IP).
  const EN_VISITE_MS = 5 * 60 * 1000;
  const nomPage = pg => { const x = decodeURIComponent(pg || "/").replace(/^\/|\/$/g, ""); return x ? x.replace(/\//g, " › ").replace(/-/g, " ") : "Accueil"; };
  const visiteurCourt = v => String(v.visiteur || "").slice(0, 4).toUpperCase();
  const quiVisite = v => v.user_id
    ? `<b>${esc(`${v.prenom || ""} ${v.nom || ""}`.trim() || "Compte sans nom")}</b> <span class="ad-badge ad-${v.abonne ? "actif" : "attente"}">${v.abonne ? "Abonné" : "Compte sans abonnement"}</span>`
    : `<b>Visiteur ${esc(visiteurCourt(v))}</b> <span class="ad-badge ad-avenir">Non connecté</span>`;
  // « fb-12 » : arrivé par le lien de la publication Facebook n° 12 du plan (marque ajoutée par la fonction facebook)
  const libelleProvenance = pr => pr === "(site)" ? "page précédente du site" : /^fb-\d+$/.test(pr || "")
    ? `Facebook, publication n° ${pr.slice(3)}` : pr || "accès direct";
  const FILTRES_V = [["tous", "Tous", () => true], ["abonnes", "Abonnés", v => v.user_id && v.abonne], ["comptes", "Comptes sans abonnement", v => v.user_id && !v.abonne], ["anonymes", "Non connectés", v => !v.user_id]];
  function panneauVisites() {
    const t = Date.now(), filtreF = (FILTRES_V.find(f => f[0] === filtreV) || FILTRES_V[0])[2];
    const derniers = new Map();
    visites.filter(v => t - new Date(v.quand) < EN_VISITE_MS).forEach(v => { if (!derniers.has(v.visiteur)) derniers.set(v.visiteur, v); });
    const maintenant = [...derniers.values()];
    const auj = new Date().toISOString().slice(0, 10);
    const jour = visitesJours.find(x => x.jour === auj) || { pages: 0, visiteurs: 0, comptes: 0 };
    const somme = (l, k) => l.reduce((n, x) => n + Number(x[k] || 0), 0);
    const sept = visitesJours.filter(x => t - new Date(x.jour + "T00:00:00Z") < 7 * 864e5);
    const max = Math.max(1, ...visitesJours.map(x => Number(x.visiteurs)));
    const liste = visites.filter(filtreF).slice(0, 300);
    return `<div class="ad-direct-tete">
        <p class="ad-direct-etat"><span class="ad-pastille ad-pastille-ok" aria-hidden="true"></span>Actualisation automatique toutes les 15 secondes.${derniereMaj ? ` Mise à jour à ${heure(derniereMaj)}.` : ""}</p>
        <button class="btn btn-ghost btn-sm" type="button" data-action="actualiser-visites">Actualiser</button>
      </div>
      <div class="ad-stats">
        <div><b>${maintenant.length}</b><span>Sur le site en ce moment (5 min)</span></div>
        <div><b>${Number(jour.visiteurs)}</b><span>Visiteurs aujourd'hui · ${pluriel(Number(jour.pages), "page")} vue${Number(jour.pages) > 1 ? "s" : ""}</span></div>
        <div><b>${Number(jour.comptes)}</b><span>Comptes connectés aujourd'hui</span></div>
        <div><b>${somme(sept, "visiteurs")}</b><span>Visiteurs sur 7 jours (cumul quotidien)</span></div>
      </div>
      <section class="ad-bloc">
        <h3>Sur le site en ce moment <span class="n">${maintenant.length}</span></h3>
        ${maintenant.length ? `<ul class="ad-enligne">${maintenant.map(v => `<li><span class="ad-point" aria-hidden="true"></span>${quiVisite(v)}<small>${esc(nomPage(v.page))} · ${ilYa(v.quand)}</small></li>`).join("")}</ul>`
          : `<p class="ea-vide">Personne sur le site depuis 5 minutes.</p>`}
      </section>
      <section class="ad-bloc">
        <h3>Dernières pages vues (48 heures)</h3>
        <div class="chips" role="group" aria-label="Filtrer les visites">${FILTRES_V.map(([v, l, f]) => `<button class="chip" type="button" data-filtrev="${v}" aria-pressed="${filtreV === v}">${l}<span class="n">${visites.filter(f).length}</span></button>`).join("")}</div>
        ${liste.length ? `<div class="ad-tableau" role="region" aria-label="Dernières pages vues" tabindex="0"><table>
          <thead><tr><th>Quand</th><th>Qui</th><th>Page</th><th>Provenance</th><th>Appareil</th></tr></thead>
          <tbody>${liste.map(v => `<tr><td>${heure(new Date(v.quand))}<small>${ilYa(v.quand)}</small></td><td>${quiVisite(v)}${v.telephone ? `<small><a href="https://wa.me/${numeroWa(v.telephone)}" target="_blank" rel="noopener">${esc(v.telephone)}</a></small>` : ""}</td><td>${esc(nomPage(v.page))}</td><td>${esc(libelleProvenance(v.provenance))}</td><td>${esc(v.appareil || "")}</td></tr>`).join("")}</tbody></table></div>`
          : `<p class="ea-vide">Aucune visite dans cette catégorie depuis 48 heures.</p>`}
        <p class="ad-note">Un visiteur non connecté est désigné par les quatre premiers caractères d'un identifiant anonyme propre à son navigateur : le même code d'une visite à l'autre signale le même navigateur. Son identité n'est pas connue. Un abonné est reconnu lorsqu'il est connecté à son compte.</p>
      </section>
      <section class="ad-bloc">
        <h3>D'où viennent les visiteurs (30 jours)</h3>
        ${provenances.length ? `<div class="ad-tableau" role="region" aria-label="Provenance des visiteurs" tabindex="0"><table>
          <thead><tr><th>Provenance</th><th>Visiteurs</th><th>Pages vues</th><th>Connectés à un compte</th></tr></thead>
          <tbody>${provenances.map(x => `<tr><td>${esc(x.provenance)}</td><td><b>${Number(x.visiteurs)}</b></td><td>${Number(x.pages)}</td><td>${Number(x.comptes)}</td></tr>`).join("")}</tbody></table></div>`
          : `<p class="ea-vide">Le bilan des provenances s'affichera ici dès les premières visites.</p>`}
        <p class="ad-note">Chaque visiteur est compté une fois, d'après la première page qu'il a vue sur la période. « Accès direct » regroupe les adresses tapées, les favoris et les applications qui ne disent pas d'où vient le visiteur. Les liens publiés par la page Facebook portent la marque « ?fb=… » : ces visites sont reconnues même quand l'application Facebook ne le dit pas.</p>
      </section>
      <section class="ad-bloc">
        <h3>Retombées des publications Facebook (90 jours)</h3>
        ${retombeesFb.length ? `<div class="ad-tableau" role="region" aria-label="Retombées des publications Facebook" tabindex="0"><table>
          <thead><tr><th>Publication</th><th>Visiteurs venus par son lien</th><th>Pages vues ensuite</th><th>Connectés à un compte</th></tr></thead>
          <tbody>${retombeesFb.map(x => `<tr><td><b>${esc(x.titre)}</b><small>n° ${Number(x.id)} · ${esc(x.rubrique)} · ${x.publiee_le ? dateFr(String(x.publiee_le).slice(0, 10)) : ""}${x.lien ? "" : " · sans lien vers le site"}</small></td><td><b>${Number(x.visiteurs)}</b></td><td>${Number(x.pages)}</td><td>${Number(x.comptes)}</td></tr>`).join("")}</tbody></table></div>`
          : `<p class="ea-vide">Aucune publication Facebook publiée depuis 90 jours.</p>`}
      </section>
      ${blocTemoignages()}
      ${blocProspects()}
      <section class="ad-bloc">
        <h3>Les 30 derniers jours</h3>
        ${visitesJours.length ? `<div class="ad-tableau" role="region" aria-label="Visites par jour" tabindex="0"><table>
          <thead><tr><th>Jour</th><th>Visiteurs</th><th>Pages vues</th><th>Comptes connectés</th><th><span class="sr-only">Graphique</span></th></tr></thead>
          <tbody>${visitesJours.map(x => `<tr><td>${dateFr(x.jour)}</td><td><b>${Number(x.visiteurs)}</b></td><td>${Number(x.pages)}</td><td>${Number(x.comptes)}</td><td><span class="ad-barre-v" style="width:${Math.round(100 * Number(x.visiteurs) / max)}%"></span></td></tr>`).join("")}</tbody></table></div>`
          : `<p class="ea-vide">Les visites s'afficheront ici dès les premières pages vues.</p>`}
      </section>`;
  }
  // Fiche offerte (pages fiches/) : contacts laissés par les visiteurs ; « déjà inscrit » si l'e-mail ou le numéro
  // correspond à un compte de l'espace
  function blocTemoignages() {
    const etat = t => t.retire_le ? "Retiré" : t.publie ? "Publié" : "À vérifier";
    const NOMS = { autre: "Autre concours" };
    return `<section class="ad-bloc">
        <h3>Témoignages d'admis <span class="n">${temoignages.filter(t => !t.publie && !t.retire_le).length} à vérifier</span></h3>
        <p class="ad-note">Envoyés depuis <a href="../../temoignage/" target="_blank" rel="noopener">coursesesame.com/temoignage</a>, avec l'accord de publication coché. Vérifiez la réussite avec la personne (le contact n'est jamais publié), puis publiez : le témoignage apparaît dans « Ils ont réussi » sur l'accueil, avec le prénom et l'initiale du nom. Si la personne retire son accord, retirez-le.</p>
        ${temoignages.length ? `<div class="ad-tableau" role="region" aria-label="Témoignages d'admis" tabindex="0"><table>
          <thead><tr><th>Reçu</th><th>Qui</th><th>Témoignage</th><th>État</th></tr></thead>
          <tbody>${temoignages.map(t => `<tr><td>${dateFr(String(t.cree_le).slice(0, 10))}<small>accord du ${dateFr(String(t.accord_le).slice(0, 10))}</small></td>
            <td><b>${esc(t.prenom)} ${esc(t.nom)}</b><small>${esc(NOMS[t.concours] || nomConcours(t.concours))} ${Number(t.annee)}${t.detail ? ", " + esc(t.detail) : ""}<br>${/^\+?[0-9 .]{8,}$/.test(t.contact) ? `<a href="https://wa.me/${numeroWa(t.contact)}" target="_blank" rel="noopener">${esc(t.contact)}</a>` : esc(t.contact)}</small></td>
            <td>${esc(t.texte)}</td>
            <td><b>${etat(t)}</b><div class="ad-actions">${t.publie && !t.retire_le ? `<button class="btn btn-ghost btn-sm" type="button" data-action="temoignage-retirer" data-tid="${t.id}">Retirer</button>` : `<button class="btn btn-gold btn-sm" type="button" data-action="temoignage-publier" data-tid="${t.id}">Publier</button>`}<button class="btn btn-ghost btn-sm" type="button" data-action="temoignage-supprimer" data-tid="${t.id}">Supprimer</button></div></td></tr>`).join("")}</tbody></table></div>`
          : `<p class="ea-vide">Aucun témoignage reçu pour le moment. Envoyez le lien coursesesame.com/temoignage à vos admis.</p>`}
      </section>`;
  }
  function blocProspects() {
    const emails = new Set(abonnes.map(a => String(a.email || "").toLowerCase()));
    const numeros = new Set(abonnes.map(a => numeroWa(a.telephone)));
    const inscrit = x => (x.email && emails.has(x.email)) || (x.whatsapp && numeros.has(numeroWa(x.whatsapp)));
    const accord = prospects.filter(x => x.accepte_offres).length;
    return `<section class="ad-bloc">
        <h3>Fiches offertes et test de niveau : contacts recueillis <span class="n">${prospects.length}</span></h3>
        ${prospects.length ? `<p class="ad-note">${pluriel(accord, "personne")} ${accord > 1 ? "acceptent" : "accepte"} de recevoir conseils et offres ; ${pluriel(prospects.filter(inscrit).length, "contact")} ${prospects.filter(inscrit).length > 1 ? "correspondent" : "correspond"} déjà à un compte.</p>
        <div class="ad-tableau" role="region" aria-label="Contacts des fiches offertes et du test de niveau" tabindex="0"><table>
          <thead><tr><th>Quand</th><th>Qui</th><th>Demande</th><th>Conseils et offres</th></tr></thead>
          <tbody>${prospects.map(x => `<tr><td>${dateFr(String(x.cree_le).slice(0, 10))}<small>${ilYa(x.cree_le)}</small></td><td><b>${esc(x.prenom)}</b>${inscrit(x) ? ` <span class="ad-vert">déjà inscrit</span>` : ""}<small>${[x.whatsapp ? `<a href="https://wa.me/${numeroWa(x.whatsapp)}" target="_blank" rel="noopener">${esc(x.whatsapp)}</a>` : "", x.email ? esc(x.email) + (x.email_envoye ? (x.source === "test" ? " (résultat envoyé)" : " (fiche envoyée)") : " (e-mail non parti)") : "", x.concours ? esc(nomConcours(x.concours)) : ""].filter(Boolean).join(" · ")}</small></td><td>${x.source === "test" && x.resultat ? `Test de niveau : <b>${String(Math.round(x.resultat.note / x.resultat.total * 40) / 2).replace(".", ",")}/20</b><small>${(x.resultat.themes || []).map(t => `${esc(t.nom)} ${Number(t.bons)}/${Number(t.total)}`).join(", ")}</small>` : `Fiche n° ${Number(x.fiche)}`}</td><td>${x.desinscrit_le ? "désinscrit" : x.accepte_offres ? "<b>oui</b>" : "non"}</td></tr>`).join("")}</tbody></table></div>
        <p class="ad-note">N'écrivez pour proposer une offre qu'aux personnes qui l'ont accepté (« oui »). Les autres n'ont demandé que la fiche ou leur résultat.</p>`
          : `<p class="ea-vide">Personne n'a encore demandé de fiche offerte ni passé le test de niveau.</p>`}
      </section>`;
  }
  async function rafraichirVisites() {
    if (!moi || document.hidden || onglet !== "visites" || occupe()) return;
    const [vi, vj, pv, fr] = await Promise.all([client.rpc("admin_visites", { p_heures: 48 }), client.rpc("admin_visites_jours", { p_jours: 30 }),
      client.rpc("admin_provenances", { p_jours: 30 }), client.rpc("admin_facebook_retombees", { p_jours: 90 })]);
    if (vi.error || vj.error) return;
    visites = vi.data || []; visitesJours = vj.data || []; derniereMaj = new Date();
    // Bilans ajoutés en octobre 2026 : sans eux, l'onglet s'affiche quand même
    provenances = pv.data || []; retombeesFb = fr.data || [];
    const z = $("#adPanneau");
    if (z && onglet === "visites") { const y = scrollY; z.innerHTML = panneauVisites(); scrollTo(0, y); }
  }

  /* ---------- En direct : abonnements en cours, mis à jour automatiquement ---------- */
  // Associés : présence, dernier document ouvert, ouvertures et téléchargements des 7 derniers jours
  function blocAssocies() {
    const liste = abonnes.filter(estAssocie);
    if (!liste.length) return "";
    const doc = id => contenus.find(c => c.id === id);
    const nomDoc = id => { const c = doc(id); return c ? `${esc(c.titre)} <small>(${[TYPES[c.type] && TYPES[c.type].nom, c.matiere && esc(c.matiere)].filter(Boolean).join(", ")})</small>` : "Contenu retiré du site"; };
    return `<section class="ad-bloc ad-associes">
        <h3>Vos associés <span class="n">${liste.length}</span></h3>
        ${liste.map(a => {
          const o = suiviAssocies.ouvertures.filter(x => x.user_id === a.user_id), t = suiviAssocies.tele.filter(x => x.user_id === a.user_id);
          const pages = suiviAssocies.pages.filter(x => x.user_id === a.user_id), total = pages.length;
          const passage = a.vu_le || a.derniere_connexion;
          const lignes = l => l.map(x => `<li><span>${dateHeure(x.ouvert_le)}</span> ${nomDoc(x.contenu_id)}</li>`).join("");
          return `<article class="ad-suivi">
            <p class="ad-suivi-tete"><b>${esc(a.prenom)} ${esc(a.nom)}</b> ${enLigne(a) ? `<span class="ad-point">En ligne</span>` : `<span class="ad-suivi-hors">Hors ligne</span>`}<small>${passage ? `Dernier passage ${ilYa(passage)}` : "Jamais venu"}</small></p>
            ${o.length ? `<p class="ad-suivi-doc"><small>Dernier document ouvert, ${ilYa(o[0].ouvert_le)}</small>${nomDoc(o[0].contenu_id)}</p>` : `<p class="ea-vide">Aucun document ouvert ces 7 derniers jours.</p>`}
            ${total ? `<p>${pluriel(total, "page")} lue${total > 1 ? "s" : ""} aujourd'hui. La dernière est la page ${pages[0].page} de ${nomDoc(pages[0].contenu_id)}, ${ilYa(pages[0].lu_le)}.</p>` : ""}
            ${o.length > 1 ? `<h4>Ouvertures des 7 derniers jours (${o.length})</h4><ul>${lignes(o.slice(0, 10))}</ul>${o.length > 10 ? `<p class="ad-note">Les 10 plus récentes.</p>` : ""}` : ""}
            ${t.length ? `<h4>Téléchargements des 7 derniers jours (${pluriel(t.reduce((s, x) => s + x.nb, 0), "page")})</h4><ul>${t.slice(0, 10).map(x => `<li><span>${dateHeure(x.cree_le)}</span> ${esc(x.titre)} <small>${pluriel(x.nb, "page")}</small></li>`).join("")}</ul>` : ""}
          </article>`; }).join("")}
        <p class="ad-note">Actualisé toutes les 30 secondes. « En ligne » signifie que l'espace est ouvert à l'écran depuis moins de 3 minutes.</p>
      </section>`;
  }
  function panneauDirect() {
    const enCoursListe = abonnes.filter(enCours).sort((x, y) => (x.fin < y.fin ? -1 : x.fin > y.fin ? 1 : 0));
    const connectes = abonnes.filter(enLigne).sort((x, y) => new Date(y.vu_le) - new Date(x.vu_le));
    const ligne = a => {
      const s = statut(a), p = periodeCourante(a), n = joursRestants(a);
      return `<tr data-uid="${esc(a.user_id)}">
          <td><b>${esc(a.prenom)} ${esc(a.nom)}</b>${estVipAbonne(a) ? ` <span class="ea-vip-marque">VIP</span>` : accesOffert(a) ? ` <span class="ea-vip-marque" title="Copie du mois et ouvrages, sauf ceux réservés au VIP">Accès offert</span>` : ""}${enLigne(a) ? ` <span class="ad-point" title="En ligne">En ligne</span>` : ""}<small><a href="https://wa.me/${numeroWa(a.telephone)}" target="_blank" rel="noopener">${esc(a.telephone)}</a></small></td>
          <td>${p ? `du ${dateFr(p.debut)}<br>au ${dateFr(p.fin)}` : ""}${a.fin && p && a.fin !== p.fin ? `<small>prolongé jusqu'au ${dateFr(a.fin)}</small>` : ""}</td>
          <td><b>${pluriel(n, "jour")}</b>${a.suspendu_depuis ? "<small>en réserve</small>" : ""}</td>
          <td><span class="ad-badge ad-${s.cle}">${esc(s.texte)}</span></td>
          <td>${a.vu_le ? ilYa(a.vu_le) : a.derniere_connexion ? ilYa(a.derniere_connexion) : "jamais"}</td>
          <td class="ad-td-actions">${estVipAbonne(a) ? `<button class="btn btn-ghost btn-sm" type="button" data-action="retirer-vip">Retirer le VIP</button>`
            : `<button class="btn btn-gold btn-sm" type="button" data-action="passer-vip">Ajouter à l'espace VIP</button>`}${boutonOffert(a)}
            ${a.suspendu_depuis
            ? `<button class="btn btn-navy btn-sm" type="button" data-action="reactiver">Réactiver</button>`
            : `<button class="btn btn-ghost btn-sm" type="button" data-action="suspendre">Suspendre</button>`}
            <button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="supprimer">Supprimer</button></td>
        </tr>`;
    };
    return `<div class="ad-direct-tete">
        <p class="ad-direct-etat" id="adDirect" aria-live="polite"></p>
        <button class="btn btn-ghost btn-sm" type="button" data-action="actualiser">Actualiser</button>
      </div>
      ${retourDirect ? `<div class="ad-direct-retour">${retourDirect}</div>` : ""}
      <section class="ad-bloc">
        <h3>En ligne maintenant <span class="n">${connectes.length}</span></h3>
        ${connectes.length ? `<ul class="ad-enligne">${connectes.map(a => `<li><span class="ad-point" aria-hidden="true"></span><b>${esc(a.prenom)} ${esc(a.nom)}</b><small>${ilYa(a.vu_le)}${a.suspendu_depuis ? " · suspendu" : a.actif ? "" : estAssocie(a) ? " · associé" : " · sans abonnement en cours"}</small></li>`).join("")}</ul>`
          : `<p class="ea-vide">Aucun abonné sur l'espace en ce moment.</p>`}
      </section>
      ${blocAssocies()}
      <section class="ad-bloc">
        <h3>Abonnements en cours <span class="n">${enCoursListe.length}</span></h3>
        ${enCoursListe.length ? `<div class="ad-tableau" role="region" aria-label="Abonnements en cours" tabindex="0"><table>
          <thead><tr><th>Abonné</th><th>Période en cours</th><th>Reste</th><th>État</th><th>Dernier passage</th><th><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>${enCoursListe.map(ligne).join("")}</tbody></table></div>
          <p class="ad-note">Suspendre : l'accès est coupé tout de suite, les jours restants sont gardés et repartent à la réactivation. Supprimer : la période en cours disparaît de l'historique et des totaux (activation par erreur, paiement remboursé). Pour arrêter un abonnement en gardant le paiement, utilisez « Couper l'accès » dans l'onglet Abonnés.</p>`
          : `<p class="ea-vide">Aucun abonnement en cours. Activez un compte depuis l'onglet Abonnés après réception du paiement.</p>`}
      </section>`;
  }
  // Ligne d'état du suivi en direct, mise à jour sans redessiner la page
  function majIndicateur() {
    const el = $("#adDirect");
    if (!el) return;
    el.innerHTML = `<span class="ad-pastille${enDirect ? " ad-pastille-ok" : ""}" aria-hidden="true"></span>${enDirect ? "En direct : la liste se met à jour dès qu'un abonnement change." : "Actualisation automatique toutes les 30 secondes."}${derniereMaj ? ` Mise à jour à ${heure(derniereMaj)}.` : ""}${majEnAttente ? ` <button class="btn btn-gold btn-sm" type="button" data-action="actualiser">Nouveautés : afficher</button>` : ""}`;
  }

  // Essai gratuit de l'espace abonnés : l'administrateur y met fin, ou le propose de nouveau, d'un bouton
  function blocEssai() {
    if (!essai) return "";
    const n = Number(essai.en_cours) || 0;
    return `<section class="ad-bloc ad-essai">
        <h3>Essai gratuit <span class="ad-badge ${essai.actif ? "ad-actif" : "ad-attente"}">${essai.actif ? "Proposé aux nouveaux inscrits" : "Arrêté"}</span></h3>
        <div class="ad-stats"><div><b>${Number(essai.ouverts) || 0}</b><span>Essais ouverts</span></div><div><b>${n}</b><span>En cours</span></div><div><b>${Number(essai.devenus_abonnes) || 0}</b><span>Devenus abonnés payants</span></div></div>
        <div class="ad-outils-ligne">
          <button class="btn ${essai.actif ? "btn-ghost ad-danger" : "btn-navy"} btn-sm" type="button" data-action="essai-basculer">${essai.actif ? "Mettre fin à l'essai gratuit" : "Proposer de nouveau l'essai gratuit"}</button>
          ${n ? `<button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="essai-terminer">Arrêter ${n > 1 ? `les ${n} essais en cours` : "l'essai en cours"}</button>` : ""}
        </div>
        <p class="ad-note">${essai.actif
          ? `Tout nouvel inscrit peut ouvrir une fois ${essai.jours > 1 ? `${essai.jours} jours` : "24 heures"} d'abonnement sans payer : ni espace VIP, ni corrigés des concours blancs, ni téléchargement. Y mettre fin retire aussi l'annonce de l'essai du site, en dix minutes au plus. Les essais déjà ouverts vont à leur terme, sauf si vous les arrêtez.`
          : "L'essai gratuit n'est plus proposé et son annonce est retirée du site. Les comptes qui l'ont déjà utilisé ne pourront pas le rouvrir."}
          Les essais apparaissent dans la liste ci-dessous comme un abonnement de 0 FCFA, moyen « Essai gratuit ».</p>
      </section>`;
  }
  function panneauAbonnes() {
    const liste = listeFiltree();
    return `${blocEssai()}<div class="ad-outils-ligne">
        <button class="btn btn-ghost btn-sm" type="button" data-action="copier-numeros">Copier les numéros (${liste.length})</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="exporter" data-quoi="abonnes">Exporter les abonnés (Excel)</button>
        ${filtre === "anciens" && liste.length ? `<button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="supprimer-anciens">Supprimer ces ${liste.length} comptes</button>` : ""}
      </div>
      <div class="ad-outils">
        <label class="search"><span class="sr-only">Rechercher un abonné</span>${icone("i-search")}<input type="search" id="adRecherche" placeholder="Nom, numéro, e-mail ou compte du filigrane" value="${esc(recherche)}" autocomplete="off"></label>
        <div class="chips" role="group" aria-label="Filtrer les abonnés">${FILTRES.map(([v, l, f]) => `<button class="chip" type="button" data-filtre="${v}" aria-pressed="${filtre === v}">${l}<span class="n">${abonnes.filter(f).length}</span></button>`).join("")}</div>
      </div>
      <div class="ad-liste">${liste.length ? liste.map(ligneAbonne).join("") : `<p class="ea-vide">Aucun compte ${abonnes.length ? "ne correspond." : "pour le moment. Les comptes créés sur l'espace abonnés apparaîtront ici."}</p>`}</div>`;
  }
  function listeFiltree() {
    const q = recherche.toLowerCase().replace(/\s+/g, "");
    const test = (FILTRES.find(f => f[0] === filtre) || FILTRES[0])[2];
    // « compte 1A2B3C4D », lu sur un filigrane, retrouve le compte ; une ancienne identité aussi
    const ref = q.replace(/^compte/, ""), identites = a => [a, ...(anciens.get(a.user_id) || [])].map(x => `${x.prenom || ""}${x.nom || ""}${x.telephone || ""}`).join(" ");
    return abonnes.filter(test).filter(a => !q || `${identites(a)}${a.email}`.toLowerCase().replace(/\s+/g, "").includes(q) || (ref.length >= 4 && a.user_id.startsWith(ref)));
  }
  function ligneAbonne(a) {
    const s = statut(a);
    const retour = retours[a.user_id] || "";
    return `<article class="ad-ligne" data-uid="${esc(a.user_id)}">
        <div class="ad-ident">
          <div class="ad-nom"><b>${esc(a.prenom)} ${esc(a.nom)}</b>${estVipAbonne(a) ? `<span class="ea-vip-marque">VIP</span>` : ""}<span class="ad-badge ad-${s.cle}">${esc(s.texte)}</span>${demandeDe(a.user_id) ? `<span class="ad-badge ad-demande">Demande d'activation</span>` : ""}${a.appareils >= SEUIL_PARTAGE ? `<span class="ad-badge ad-partage" title="Chaque nouvel appareil déconnecte le précédent. Un nombre élevé peut signaler un compte partagé.">${a.appareils} appareils en 7 jours</span>` : ""}</div>
          <small><a href="https://wa.me/${numeroWa(a.telephone)}" target="_blank" rel="noopener">${esc(a.telephone)}</a> · ${esc(a.email)}${a.concours ? " · " + esc(nomConcours(a.concours)) : ""} · inscrit le ${dateFr(a.inscrit_le)} · compte ${referenceCompte(a.user_id)}${Number(a.nb_paiements) ? ` · ${a.nb_paiements} paiement${a.nb_paiements > 1 ? "s" : ""}, ${fcfa(a.total_paye)}` : ""} · ${enLigne(a) ? "<b class=\"ad-vert\">en ligne</b>" : `dernier passage : ${ilYa(a.vu_le || a.derniere_connexion)}`}${lecturesRecentes(l => l.user_id === a.user_id) ? ` · ${pluriel(lecturesRecentes(l => l.user_id === a.user_id), "ouverture")} en 30 jours` : ""}</small>
          ${anciens.has(a.user_id) ? `<p class="ad-demande-ligne">Ancienne identité, ${anciens.get(a.user_id).slice(0, 3).map(x => `${esc(x.prenom || "")} ${esc(x.nom || "")} ${esc(x.telephone || "")}, changée le ${dateFr(String(x.modifie_le).slice(0, 10))}`).join(" ; ")}</p>` : ""}
          ${notes.get(a.user_id) ? `<p class="ad-note-privee"><b>Note</b> ${esc(notes.get(a.user_id))}</p>` : ""}
          ${demandeDe(a.user_id) ? `<p class="ad-demande-ligne">Demande du ${dateFr(demandeDe(a.user_id).cree_le)}, ${detailDemande(demandeDe(a.user_id))}</p>` : ""}
        </div>
        <div class="ad-actions">
          ${a.suspendu_depuis
            ? `<button class="btn btn-navy btn-sm" type="button" data-action="reactiver">Réactiver</button>`
            : `<button class="btn btn-navy btn-sm" type="button" data-action="activer">${demandeDe(a.user_id) ? "Vérifier la demande" : a.actif ? "Prolonger" : "Activer"}</button>`}
          ${estVipAbonne(a) ? `<button class="btn btn-ghost btn-sm" type="button" data-action="retirer-vip">Retirer le VIP</button>`
            : `<button class="btn btn-gold btn-sm" type="button" data-action="passer-vip" title="${aPeriodeOuverte(a) ? "Ses périodes en cours et à venir deviennent VIP" : "Ouvre l'activation avec la case VIP cochée"}">Ajouter à l'espace VIP</button>`}
          ${boutonOffert(a)}
          ${boutonAssocie(a)}
          ${demandeDe(a.user_id) ? `<button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="refuser-demande">Refuser la demande</button>` : ""}
          ${a.actif && !a.suspendu_depuis ? `<button class="btn btn-ghost btn-sm" type="button" data-action="suspendre">Suspendre</button><button class="btn btn-ghost btn-sm" type="button" data-action="couper">Couper l'accès</button>` : ""}
          ${enCours(a) ? `<button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="supprimer">Supprimer l'abonnement</button>` : ""}
          <a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), messageRelance(a))}" target="_blank" rel="noopener">${icone("i-wa")}${["attente", "bientot", "expire", "suspendu"].includes(s.cle) ? "Relancer" : "Écrire"}</a>
          <button class="btn btn-ghost btn-sm" type="button" data-action="mdp">Mot de passe</button>
          ${Number(a.nb_paiements) ? `<button class="btn btn-ghost btn-sm" type="button" data-action="historique">Historique</button>` : ""}
          <button class="btn btn-ghost btn-sm" type="button" data-action="note">Note</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="deconnecter" title="Ferme sa session sur tous ses appareils">Déconnecter</button>
          ${!Number(a.nb_paiements) && !a.fin ? `<button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="supprimer-compte">Supprimer le compte</button>` : ""}
        </div>
        <div class="ad-zone"${retour ? "" : " hidden"}>${retour}</div>
      </article>`;
  }
  // Dernier jour couvert par une période VIP du compte (null s'il n'en a jamais eu)
  const finVip = uid => paiements.filter(x => x.user_id === uid && x.vip).reduce((m, x) => (!m || x.fin > m ? x.fin : m), null);
  function formulaireActivation(a) {
    const debut = a.actif ? lendemain(a.fin) : auj();
    // Une période VIP s'enchaîne après la dernière période VIP seulement (règle de admin_activer_periode)
    const fv = finVip(a.user_id), vipEnCours = !!fv && fv >= auj(), debutVip = vipEnCours ? lendemain(fv) : auj();
    const d = demandeDe(a.user_id), vip = !!d && !!d.vip;
    const formule = d && NOM_FORMULE[d.formule] ? d.formule : "m1";
    return `<form class="form ad-form" data-form="activer" data-debut="${debut}" data-suite="${a.actif ? 1 : 0}" data-debut-vip="${debutVip}" data-suite-vip="${vipEnCours ? 1 : 0}" novalidate>
        ${d ? `<p class="ad-alerte-douce full">Demande de ${esc(a.prenom)} du ${dateFr(d.cree_le)}, ${detailDemande(d)}. Vérifiez dans votre application ${esc(d.moyen)} que ce paiement a bien été reçu, au bon montant, avant de valider.</p>` : ""}
        <p class="ad-note full">${a.actif ? `La prolongation commence le ${dateFr(debut)}, à la suite de l'abonnement en cours.` : "L'abonnement commence aujourd'hui. Pour les formules en jours ou en semaines, le jour de l'activation est offert."} Les ouvrages complets et les vidéos réservées ne s'ouvrent qu'avec une période VIP. Une période VIP commence ${vipEnCours ? `le ${dateFr(debutVip)}, à la suite du VIP en cours` : "aujourd'hui, même si un abonnement normal est en cours"}.</p>
        <label class="ea-accord full"><input type="checkbox" name="vip"${vip ? " checked" : ""}><span><b>Abonnement VIP</b> (ouvrages complets et vidéos réservées, triple du tarif)</span></label>
        <div class="field"><label>Durée</label><select name="duree">${DUREES.map(([v, l]) => `<option value="${v}"${v === formule ? " selected" : ""}>${l}${PRIX[v] ? ` · ${fcfa(+PRIX[v])}, VIP ${fcfa(+prixFormule(v, true) || 0)}` : ""}</option>`).join("")}</select></div>
        <div class="field" data-jusqua hidden><label>Jusqu'au (inclus)</label><input type="date" name="jusqua" min="${debut}"></div>
        <div class="field" data-nbmois hidden><label>Nombre de mois (1 à 24)</label><input type="number" name="nbmois" min="1" max="24" step="1" inputmode="numeric"><small class="ad-note">Sans tarif fixe pour 4, 5 ou 7 à 11 mois, et au-delà de 12 mois. Indiquez le montant réellement reçu.</small></div>
        <div class="field"><label>Montant reçu (FCFA)</label><input type="number" name="montant" min="0" step="50" inputmode="numeric" value="${d && d.montant != null ? d.montant : prixFormule(formule, vip) || ""}"></div>
        <div class="field"><label>Moyen de paiement</label><select name="moyen">${MOYENS.map(m => `<option${d && d.moyen === m ? " selected" : ""}>${m}</option>`).join("")}</select></div>
        <div class="field full"><label>Référence du paiement ou note (contrôlée contre les doublons)</label><input name="note" maxlength="300" value="${d ? esc(d.reference) : ""}"></div>
        <p class="ea-msg full" role="alert"></p>
        <button class="btn btn-gold" type="submit">Valider ${a.actif ? "la prolongation" : "l'activation"}</button>
      </form>`;
  }
  function historique(uid) {
    const p = paiements.filter(x => x.user_id === uid);
    return `<ul class="ad-histo">${p.map(x => `<li>${x.vip ? `<span class="ea-vip-marque">VIP</span> ` : ""}<b>${x.montant != null ? fcfa(x.montant) : "Sans montant"}</b> · du ${dateFr(x.debut)} au ${dateFr(x.fin)}${x.moyen ? " · " + esc(x.moyen) : ""}<small>Enregistré le ${dateFr(x.cree_le)}${x.note ? " · " + esc(x.note) : ""}</small>
        <button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="supprimer-periode" data-pid="${x.id}">Supprimer cette période</button></li>`).join("")}</ul>`;
  }

  function panneauContenus() {
    const coches = CONC.map(c => `<label><input type="checkbox" name="concours" value="${c.id}"> ${esc(c.court)}</label>`).join("");
    const nbTele = contenus.filter(telechargeable).length, nbFiches = contenus.filter(c => telechargeable(c) && estFiche(c)).length;
    return `${nbTele ? `<div class="ad-telecharger">
        <button class="btn btn-navy btn-sm" type="button" data-action="tout-telecharger">Télécharger tous les contenus (.zip)</button>
        ${nbFiches ? `<button class="btn btn-ghost btn-sm" type="button" data-action="fiches-telecharger">Télécharger les ${nbFiches} fiches de révision (.zip)</button>` : ""}
        <small>${nbTele} contenus, fichiers d'origine sans filigrane (fiches et QCM en texte au format Word). Réservé à l'administrateur.</small>
      </div>` : ""}
      <details class="ad-ajout"${contenus.length ? "" : " open"}>
        <summary>Ajouter un contenu exclusif</summary>
        <form class="form ad-form" id="adNouveau" novalidate>
          <div class="field full"><label for="nTitre">Titre</label><input id="nTitre" name="titre" maxlength="160" required></div>
          <div class="field"><label for="nType">Type</label><select id="nType" name="type"><option value="video">Vidéo (MP4)</option><option value="pdf">Document PDF</option><option value="texte">Fiche (texte)</option><option value="lien">Lien (classe en direct, groupe…)</option></select></div>
          <div class="field"><label for="nMatiere">Matière</label><input id="nMatiere" name="matiere" list="adMatieres" maxlength="80"><datalist id="adMatieres">${MATIERES.map(m => `<option value="${esc(m)}">`).join("")}</datalist></div>
          <div class="field full" data-pour="video pdf"><label for="nFichier">Fichier</label><input id="nFichier" type="file" name="fichier" accept="video/mp4,video/webm,application/pdf"><small class="ad-note">50 Mo au plus. Vidéos au format MP4 : pour une vidéo plus lourde, demandez-nous de la compresser.</small></div>
          <div class="field full" data-pour="texte" hidden><label for="nTexte">Texte de la fiche</label><textarea id="nTexte" name="texte" rows="10" maxlength="60000"></textarea><small class="ad-note">Une ligne vide entre deux paragraphes. « ## » en début de ligne pour un intertitre, **mots** pour du gras.</small></div>
          <div class="field full" data-pour="lien" hidden><label for="nLien">Adresse du lien</label><input id="nLien" name="lien" type="url" placeholder="https://"></div>
          <label class="ea-accord full" data-pour="pdf" hidden><input type="checkbox" name="vip"><span><b>Réservé à l'espace VIP</b> (seuls les abonnés VIP ouvrent ce document)</span></label>
          <label class="ea-accord full"><input type="checkbox" name="avant_premiere"><span><b>Avant-première VIP</b> (les abonnés VIP le voient dès la mise en ligne, les autres abonnés sept jours plus tard)</span></label>
          <div class="field full"><label for="nDesc">Présentation (facultatif)</label><textarea id="nDesc" name="description" maxlength="600"></textarea></div>
          <fieldset class="full ad-concours"><legend>Concours concernés</legend>${coches}</fieldset>
          <label class="ea-accord full"><input type="checkbox" name="publie" checked><span>Publier (sinon, le contenu reste en brouillon, invisible des abonnés)</span></label>
          <div class="field"><label for="nPubLe">Mettre en ligne le (facultatif)</label><input id="nPubLe" type="datetime-local" name="publie_le"><small class="ad-note">Vide : tout de suite. Sinon, le contenu apparaît seul à cette date et à cette heure.</small></div>
          <p class="ea-msg full" role="alert"></p>
          <button class="btn btn-gold" type="submit">Ajouter le contenu</button>
        </form>
      </details>
      <div id="adZoneC" class="ad-zone-c">${zoneContenus()}</div>
      ${blocCalendrier()}
      ${blocAgent()}
      ${blocAnnonces()}`;
  }
  // Calendrier des concours (page publique calendrier-des-concours/) : une ligne par étape, toujours avec sa source
  function blocCalendrier() {
    const conc = [...CONC.map(x => [x.id, x.court]), ["autre", "Autre concours"]];
    return `<section class="ad-bloc" id="adCalendrier">
        <h3>Calendrier des concours <span class="n">${calendrier.length}</span></h3>
        <p class="ad-note">Affiché sur <a href="../../calendrier-des-concours/" target="_blank" rel="noopener">coursesesame.com/calendrier-des-concours</a>. N'ajoutez une date qu'avec sa source officielle (communiqué de l'INFJ, de l'ENA, du ministère de la Fonction publique) : elle est affichée sous la date. Une étape disparaît seule 60 jours après sa fin.</p>
        <details class="ad-nouveau"><summary>Ajouter une date</summary>
        <form class="form ad-form" data-form="calendrier" novalidate>
          <div class="field"><label>Concours</label><select name="concours">${conc.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join("")}</select></div>
          <div class="field"><label>Intitulé</label><input name="intitule" maxlength="120" placeholder="Concours direct, cycle supérieur, session 2027" required></div>
          <div class="field"><label>Étape</label><input name="etape" maxlength="80" list="adEtapes" placeholder="Inscriptions en ligne" required><datalist id="adEtapes">${["Inscriptions en ligne", "Visite médicale", "Dépôt des dossiers", "Épreuves écrites", "Résultats d'admissibilité", "Épreuves orales", "Résultats définitifs"].map(e => `<option value="${e}">`).join("")}</datalist></div>
          <div class="field"><label>Du (ou le)</label><input name="debut" type="date" required></div>
          <div class="field"><label>Au (facultatif)</label><input name="fin" type="date"></div>
          <div class="field"><label>Source</label><input name="source_nom" maxlength="120" placeholder="Communiqué de l'INFJ du 12 février 2027" required></div>
          <div class="field full"><label>Lien de la source (facultatif)</label><input name="source_url" type="url" placeholder="https://"></div>
          <p class="ea-msg full" role="alert"></p>
          <button class="btn btn-gold" type="submit">Ajouter la date</button>
        </form></details>
        ${calendrier.length ? `<div class="ad-tableau" role="region" aria-label="Calendrier des concours" tabindex="0"><table>
          <thead><tr><th>Date</th><th>Concours et étape</th><th>Source</th><th></th></tr></thead>
          <tbody>${calendrier.map(c => `<tr><td>${dateFr(c.debut)}${c.fin && c.fin !== c.debut ? `<small>au ${dateFr(c.fin)}</small>` : ""}</td><td><b>${esc(nomConcours(c.concours) || "Autre concours")}</b>, ${esc(c.intitule)}<small>${esc(c.etape)}</small></td><td>${c.source_url ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">${esc(c.source_nom)}</a>` : esc(c.source_nom)}</td><td><button class="btn btn-ghost btn-sm" type="button" data-action="calendrier-supprimer" data-calid="${c.id}">Supprimer</button></td></tr>`).join("")}</tbody></table></div>`
          : `<p class="ea-vide">Aucune date pour le moment : la page publique invite les visiteurs à être prévenus sur WhatsApp.</p>`}
      </section>`;
  }
  function ligneContenu(c) {
    const retour = retours["c" + c.id] || "";
    return `<article class="ad-ligne" data-cid="${c.id}">
        <div class="ad-ident">
          <div class="ad-nom"><b>${esc(c.titre)}</b>${c.vip ? `<span class="ea-vip-marque">VIP</span>` : ""}${c.avant_premiere && Date.now() - new Date(c.publie_le) < 7 * 864e5 ? `<span class="ad-badge ad-avenir">Avant-première VIP jusqu'au ${dateHeure(new Date(new Date(c.publie_le).getTime() + 7 * 864e5).toISOString())}</span>` : ""}${programme(c) ? `<span class="ad-badge ad-avenir">Programmé le ${dateHeure(c.publie_le)}</span>` : `<span class="ad-badge ${c.publie ? "ad-actif" : "ad-attente"}">${c.publie ? "Publié" : "Brouillon"}</span>`}</div>
          <small>${TYPES[c.type].nom}${c.matiere ? " · " + esc(c.matiere) : ""}${(c.concours || []).length ? " · " + c.concours.map(nomConcours).join(", ") : ""} · ${dateFr(c.publie_le)} · ${pluriel(lecturesRecentes(l => l.contenu_id === c.id), "ouverture")} en 30 jours</small>
        </div>
        <div class="ad-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-caction="voir">Aperçu</button>
          ${telechargeable(c) ? `<button class="btn btn-ghost btn-sm" type="button" data-caction="telecharger" title="Fichier d'origine, sans filigrane">Télécharger</button>` : ""}
          ${c.type === "pdf" && c.fichier ? `<button class="btn btn-ghost btn-sm" type="button" data-caction="pages" title="Extraire certaines pages, sans filigrane">Pages…</button>` : ""}
          <button class="btn btn-ghost btn-sm" type="button" data-caction="lecteurs">Lecteurs</button>
          <button class="btn ${c.publie ? "btn-ghost" : "btn-navy"} btn-sm" type="button" data-caction="publier">${c.publie ? "Retirer" : "Publier"}</button>
          <button class="btn btn-ghost btn-sm" type="button" data-caction="modifier">Modifier</button>
          <button class="btn btn-ghost btn-sm ad-danger" type="button" data-caction="supprimer">Supprimer</button>
        </div>
        <div class="ad-zone"${retour ? "" : " hidden"}>${retour}</div>
      </article>`;
  }
  function formulaireModification(c) {
    const coches = CONC.map(x => `<label><input type="checkbox" name="concours" value="${x.id}"${(c.concours || []).includes(x.id) ? " checked" : ""}> ${esc(x.court)}</label>`).join("");
    return `<form class="form ad-form" data-form="modifier" novalidate>
        <div class="field full"><label>Titre</label><input name="titre" maxlength="160" value="${esc(c.titre)}" required></div>
        <div class="field full"><label>Matière</label><input name="matiere" list="adMatieres" maxlength="80" value="${esc(c.matiere || "")}"></div>
        ${c.type === "texte" ? `<div class="field full"><label>Texte de la fiche</label><textarea name="texte" rows="10" maxlength="60000">${esc(c.texte)}</textarea></div>` : ""}
        ${c.type === "lien" ? `<div class="field full"><label>Adresse du lien</label><input name="lien" type="url" value="${esc(c.lien)}"></div>` : ""}
        <div class="field full"><label>Présentation</label><textarea name="description" maxlength="600">${esc(c.description || "")}</textarea></div>
        <div class="field"><label>Mis en ligne le</label><input type="datetime-local" name="publie_le" value="${versLocal(c.publie_le)}"><small class="ad-note">Une date future programme la mise en ligne.</small></div>
        <fieldset class="full ad-concours"><legend>Concours concernés</legend>${coches}</fieldset>
        ${c.type === "pdf" ? `<label class="ea-accord full"><input type="checkbox" name="vip"${c.vip ? " checked" : ""}><span><b>Réservé à l'espace VIP</b></span></label>` : ""}
        <label class="ea-accord full"><input type="checkbox" name="avant_premiere"${c.avant_premiere ? " checked" : ""}><span><b>Avant-première VIP</b> (les autres abonnés le voient sept jours après la mise en ligne)</span></label>
        <p class="ea-msg full" role="alert"></p>
        <button class="btn btn-gold" type="submit">Enregistrer</button>
      </form>`;
  }

  function panneauPaiements() {
    const total = paiements.reduce((s, p) => s + (p.montant || 0), 0);
    const doubles = refsEnDouble();
    const nbDoubles = [...doubles.values()].filter(n => n > 1).length;
    return `<div class="ad-stats ad-stats-2"><div><b>${fcfa(encaisseCeMois())}</b><span>Ce mois-ci</span></div><div><b>${fcfa(total)}</b><span>Depuis l'ouverture</span></div></div>
      ${nbDoubles ? `<p class="ad-alerte"><b>${pluriel(nbDoubles, "référence")} de paiement ${nbDoubles > 1 ? "servent" : "sert"} plusieurs fois.</b> Vérifiez les lignes marquées « En double » : une référence Mobile Money ne correspond qu'à un paiement.</p>` : ""}
      <div class="ad-outils-ligne"><button class="btn btn-ghost btn-sm" type="button" data-action="exporter" data-quoi="paiements">Exporter les paiements (Excel)</button></div>
      ${paiements.length ? `<div class="ad-tableau" role="region" aria-label="Paiements" tabindex="0"><table>
        <thead><tr><th>Enregistré le</th><th>Abonné</th><th>Période</th><th>Montant</th><th>Moyen</th><th>Note</th></tr></thead>
        <tbody>${paiements.map(p => `<tr><td>${dateFr(p.cree_le)}</td><td>${esc(p.prenom)} ${esc(p.nom)}</td><td>du ${dateFr(p.debut)} au ${dateFr(p.fin)}</td><td>${p.montant != null ? fcfa(p.montant) : ""}</td><td>${esc(p.moyen || "")}</td><td>${esc(p.note || "")}${(doubles.get(normRef(p.note)) || 0) > 1 ? ` <span class="ad-badge ad-partage">En double</span>` : ""}</td></tr>`).join("")}</tbody>
      </table></div>` : `<p class="ea-vide">Aucun paiement enregistré pour le moment.</p>`}`;
  }

  /* ---------- Outils : petites aides ---------- */
  const dateHeure = t => new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const versLocal = t => { if (!t) return ""; const x = new Date(t); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
  const programme = c => c.publie && new Date(c.publie_le) > new Date();
  const il30j = Date.now() - 30 * 864e5;
  const lecturesRecentes = test => lectures.filter(l => new Date(l.ouvert_le) >= il30j && test(l)).length;
  const nomAbonne = uid => { const a = abonnes.find(x => x.user_id === uid); return a ? `${a.prenom} ${a.nom}` : "Compte supprimé"; };
  // Références de paiement : comparées sans espaces, tirets ni casse ; trop courtes (moins de 5 signes), ignorées
  const normRef = t => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const paiementsMemeReference = t => { const k = normRef(t); return k.length >= 5 ? paiements.filter(p => normRef(p.note) === k) : []; };
  const refsEnDouble = () => { const m = new Map(); paiements.forEach(p => { const k = normRef(p.note); if (k.length >= 5) m.set(k, (m.get(k) || 0) + 1); }); return m; };

  /* ---------- Exports Excel (CSV, séparateur point-virgule, accents conservés) ---------- */
  const csv = (entetes, lignes) => "﻿" + [entetes, ...lignes].map(l => l.map(x => {
    const t = x == null ? "" : String(x);
    return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }).join(";")).join("\r\n");
  function exporter(quoi) {
    let nom, entetes, lignes;
    if (quoi === "abonnes") {
      nom = "Abonnés"; entetes = ["Prénom", "Nom", "Téléphone", "E-mail", "Concours", "Inscrit le", "État", "Accès jusqu'au", "Paiements", "Total payé (F CFA)", "Note privée"];
      lignes = abonnes.map(a => [a.prenom, a.nom, a.telephone, a.email, a.concours ? nomConcours(a.concours) : "", dateFr(a.inscrit_le), statut(a).texte, a.fin ? dateFr(a.fin) : "", a.nb_paiements, a.total_paye, notes.get(a.user_id) || ""]);
    } else if (quoi === "paiements") {
      nom = "Paiements"; entetes = ["Enregistré le", "Prénom", "Nom", "Début", "Fin", "Montant (F CFA)", "Moyen", "Référence ou note"];
      lignes = paiements.map(p => [dateFr(p.cree_le), p.prenom, p.nom, dateFr(p.debut), dateFr(p.fin), p.montant, p.moyen || "", p.note || ""]);
    } else {
      nom = "Commandes"; entetes = ["Date", "Client", "Téléphone", "Ville", "Ouvrages", "Montant (F CFA)", "Moyen", "État", "Note"];
      lignes = commandes.map(k => [dateFr(k.cree_le), k.client, k.telephone || "", k.ville || "", (k.lignes || []).map(l => `${l.qte} x ${l.ouvrage}`).join(" | "), k.montant, k.moyen || "", libelleStatut(k.statut), k.note || ""]);
    }
    enregistrer(new Blob([csv(entetes, lignes)], { type: "text/csv;charset=utf-8" }), `${nom} ${auj()}.csv`);
  }
  // Numéros au format international, un par ligne, pour une liste de diffusion WhatsApp
  async function copierNumeros() {
    const liste = listeFiltree();
    const texte = [...new Set(liste.map(a => "+" + numeroWa(a.telephone)))].join("\n");
    try { await navigator.clipboard.writeText(texte); toast(`${pluriel(liste.length, "numéro")} copiés. Collez-les dans une liste de diffusion WhatsApp.`); }
    catch (e) { prompt("Copiez les numéros :", texte.replace(/\n/g, " ")); }
  }
  async function supprimerAnciens(bouton) {
    const liste = listeFiltree().filter(jamaisActive);
    if (!liste.length || !confirm(`Supprimer définitivement ${pluriel(liste.length, "compte")} jamais activés depuis plus de 30 jours ?\n\nAucun n'a eu d'abonnement. Cette action ne peut pas être annulée.`)) return;
    bouton.disabled = true;
    let ok = 0;
    for (const a of liste) { const { error } = await client.rpc("admin_supprimer_compte", { p_user: a.user_id }); if (!error) ok++; }
    recharger(`${pluriel(ok, "compte")} supprimés.`);
  }

  /* ---------- Notes privées ---------- */
  const formulaireNote = a => `<form class="form ad-form" data-form="note" novalidate>
      <div class="field full"><label>Note privée sur ${esc(a.prenom)} ${esc(a.nom)} (jamais visible par l'abonné)</label><textarea name="note" maxlength="1000" rows="3">${esc(notes.get(a.user_id) || "")}</textarea></div>
      <p class="ea-msg full" role="alert"></p>
      <button class="btn btn-gold" type="submit">Enregistrer</button>
    </form>`;

  /* ---------- Relances ---------- */
  // « Fait » est mémorisé sur cet appareil (pratique, sans enjeu) : la ligne passe en fin de liste pendant 3 jours
  const CLE_RELANCES = "ad-relances";
  const lireRelances = () => { try { return JSON.parse(localStorage.getItem(CLE_RELANCES) || "{}"); } catch (e) { return {}; } };
  const marquerRelance = uid => { const m = lireRelances(); m[uid] = auj(); try { localStorage.setItem(CLE_RELANCES, JSON.stringify(m)); } catch (e) { /* stockage indisponible */ } };
  const relanceRecente = (uid, m) => !!m[uid] && joursJusqua(m[uid]) >= -3;
  const groupesRelance = () => [
    ["Fin dans les 7 jours", abonnes.filter(a => statut(a).cle === "bientot")],
    [`Abonnés payants sans passage depuis ${JOURS_INACTIF} jours ou plus`, abonnes.filter(a => statut(a).cle === "actif" && inactif(a))],
    ["Terminés depuis moins de 30 jours", abonnes.filter(a => statut(a).cle === "expire" && joursJusqua(a.fin) >= -30)],
    ["Inscrits sans abonnement", abonnes.filter(a => statut(a).cle === "attente" && !jamaisActive(a))]
  ];
  const nbRelances = () => { const m = lireRelances(); return groupesRelance().reduce((n, g) => n + g[1].filter(a => !relanceRecente(a.user_id, m)).length, 0); };
  function panneauRelances() {
    const m = lireRelances();
    return `<p class="ad-note">Chaque bouton ouvre WhatsApp avec le message prêt. La ligne est marquée relancée et passe en fin de liste pendant 3 jours (mémorisé sur cet appareil).</p>` +
      groupesRelance().map(([titre, liste]) => {
        const tri = [...liste].sort((x, y) => relanceRecente(x.user_id, m) - relanceRecente(y.user_id, m));
        return `<section class="ad-bloc"><h3>${titre} <span class="n">${liste.length}</span></h3>${tri.length ? `<ul class="ad-relances">${tri.map(a => {
          const fait = relanceRecente(a.user_id, m);
          return `<li data-uid="${esc(a.user_id)}"${fait ? ` class="ad-relance-faite"` : ""}>
            <span><b>${esc(a.prenom)} ${esc(a.nom)}</b><small>${esc(a.telephone)} · ${esc(statut(a).texte)}${fait ? ` · relancé le ${dateFr(m[a.user_id])}` : ""}</small></span>
            <span class="ad-relance-actions"><a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), messageRelance(a))}" target="_blank" rel="noopener" data-relance="${esc(a.user_id)}">${icone("i-wa")}Relancer</a>
            ${fait ? "" : `<button class="btn btn-ghost btn-sm" type="button" data-action="relance-faite">Déjà fait</button>`}</span></li>`;
        }).join("")}</ul>` : `<p class="ea-vide">Personne à relancer.</p>`}</section>`;
      }).join("");
  }

  /* ---------- Commandes d'ouvrages papier ---------- */
  const STATUTS_CMD = [["nouvelle", "Nouvelle"], ["payee", "Payée"], ["expediee", "Expédiée"], ["livree", "Livrée"], ["annulee", "Annulée"]];
  const libelleStatut = s => (STATUTS_CMD.find(x => x[0] === s) || ["", s])[1];
  const commandesATraiter = () => commandes.filter(k => k.statut === "nouvelle" || k.statut === "payee").length;
  const catalogue = () => (typeof OUVRAGES !== "undefined" ? OUVRAGES : []).map(o => ({ titre: o.titre, prix: Number(String(o.prix || "").replace(/\D/g, "")) || 0 }));
  const ligneCmdHTML = () => `<div class="ad-cmd-ligne"><select name="ouvrage" aria-label="Ouvrage"><option value="">Choisir un ouvrage…</option>${catalogue().map(o => `<option value="${esc(o.titre)}" data-prix="${o.prix}">${esc(o.titre)} · ${fcfa(o.prix)}</option>`).join("")}</select><input name="qte" type="number" min="1" max="99" value="1" inputmode="numeric" aria-label="Quantité"></div>`;
  // Remise du site : 10 % dès 3 ouvrages commandés
  function totalCommande(f) {
    const lignes = $$(".ad-cmd-ligne", f).map(l => {
      const s = $("select", l), o = s.selectedOptions[0];
      return s.value ? { ouvrage: s.value, prix: Number(o.dataset.prix) || 0, qte: Math.max(1, Math.round(Number($("input", l).value) || 1)) } : null;
    }).filter(Boolean);
    const nb = lignes.reduce((n, l) => n + l.qte, 0), brut = lignes.reduce((t, l) => t + l.prix * l.qte, 0);
    const remise = nb >= 3 ? Math.round(brut * 0.1) : 0;
    return { lignes, nb, brut, remise, total: brut - remise };
  }
  function majTotalCommande(f) {
    const t = totalCommande(f);
    $("#adCmdTotal").textContent = t.lignes.length ? `${pluriel(t.nb, "ouvrage")} · ${fcfa(t.brut)}${t.remise ? ` · remise de 10 % : ${fcfa(t.remise)}` : ""} · total ${fcfa(t.total)}` : "";
    if (!f.elements.montant.dataset.manuel) f.elements.montant.value = t.lignes.length ? t.total : "";
  }
  function messageCommande(k) {
    const liste = (k.lignes || []).map(l => `• ${l.qte} x ${l.ouvrage}`).join("\n");
    const debut = `Bonjour ${k.client},\n\n`;
    if (k.statut === "payee") return `${debut}Nous avons bien reçu votre paiement de ${fcfa(k.montant)} pour :\n${liste}\n\nVotre commande est en préparation. Merci !`;
    if (k.statut === "expediee") return `${debut}Votre commande a été expédiée :\n${liste}\n\nBonne préparation !`;
    if (k.statut === "livree") return `${debut}Votre commande vous a été remise. Merci de votre confiance et bonne préparation !`;
    return `${debut}Nous avons bien noté votre commande :\n${liste}\n\nMontant : ${fcfa(k.montant)}. Vous pouvez régler par Orange Money, MTN MoMo, Wave ou Moov Money, puis nous envoyer la référence du paiement.`;
  }
  function panneauCommandes() {
    const valides = commandes.filter(k => k.statut !== "annulee");
    const encaisse = valides.filter(k => k.statut !== "nouvelle" && k.cree_le.slice(0, 7) === moisCourant).reduce((t, k) => t + k.montant, 0);
    return `<div class="ad-stats ad-stats-3"><div><b>${commandesATraiter()}</b><span>À traiter (nouvelles ou payées)</span></div><div><b>${fcfa(encaisse)}</b><span>Encaissé ce mois-ci</span></div><div><b>${valides.length}</b><span>Commandes enregistrées</span></div></div>
      <div class="ad-outils-ligne"><button class="btn btn-ghost btn-sm" type="button" data-action="exporter" data-quoi="commandes">Exporter les commandes (Excel)</button></div>
      <details class="ad-ajout"${commandes.length ? "" : " open"}>
        <summary>Enregistrer une commande</summary>
        <form class="form ad-form" id="adCommande" novalidate>
          <div class="field"><label for="kClient">Client</label><input id="kClient" name="client" maxlength="120" required></div>
          <div class="field"><label for="kTel">Téléphone</label><input id="kTel" name="telephone" type="tel" maxlength="30" inputmode="tel"></div>
          <div class="field"><label for="kVille">Ville</label><input id="kVille" name="ville" maxlength="80" placeholder="Abidjan"></div>
          <div class="field full"><label>Ouvrages</label><div class="ad-cmd-lignes" id="adCmdLignes">${ligneCmdHTML()}</div>
            <button class="btn btn-ghost btn-sm" type="button" data-action="cmd-ligne">Ajouter un autre ouvrage</button></div>
          <p class="ad-note full" id="adCmdTotal" aria-live="polite"></p>
          <div class="field"><label for="kMontant">Montant (F CFA)</label><input id="kMontant" name="montant" type="number" min="0" step="50" inputmode="numeric"></div>
          <div class="field"><label for="kMoyen">Moyen de paiement</label><select id="kMoyen" name="moyen"><option value="">Pas encore payé</option>${MOYENS.map(m => `<option>${m}</option>`).join("")}</select></div>
          <div class="field"><label for="kStatut">État</label><select id="kStatut" name="statut">${STATUTS_CMD.slice(0, 4).map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></div>
          <div class="field full"><label for="kNote">Note (adresse de livraison, référence du paiement…)</label><input id="kNote" name="note" maxlength="500"></div>
          <p class="ea-msg full" role="alert"></p>
          <button class="btn btn-gold" type="submit">Enregistrer la commande</button>
        </form>
      </details>
      <div class="ad-liste">${commandes.length ? commandes.map(ligneCommande).join("") : `<p class="ea-vide">Aucune commande enregistrée pour le moment.</p>`}</div>`;
  }
  const CLASSE_STATUT = { nouvelle: "ad-attente", payee: "ad-bientot", expediee: "ad-avenir", livree: "ad-actif", annulee: "ad-expire" };
  const ligneCommande = k => `<article class="ad-ligne" data-kid="${k.id}">
      <div class="ad-ident">
        <div class="ad-nom"><b>${esc(k.client)}</b><span class="ad-badge ${CLASSE_STATUT[k.statut] || ""}">${libelleStatut(k.statut)}</span><b>${fcfa(k.montant)}</b></div>
        <small>${dateHeure(k.cree_le)}${k.ville ? " · " + esc(k.ville) : ""}${k.telephone ? ` · <a href="https://wa.me/${numeroWa(k.telephone)}" target="_blank" rel="noopener">${esc(k.telephone)}</a>` : ""}${k.moyen ? " · " + esc(k.moyen) : ""}</small>
        <ul class="ad-cmd-detail">${(k.lignes || []).map(l => `<li>${l.qte} x ${esc(l.ouvrage)} <small>${fcfa(l.prix)}</small></li>`).join("")}</ul>
        ${k.note ? `<p class="ad-note-privee">${esc(k.note)}</p>` : ""}
      </div>
      <div class="ad-actions">
        <label class="ad-statut-cmd"><span class="sr-only">État de la commande</span><select data-kstatut="${k.id}">${STATUTS_CMD.map(([v, l]) => `<option value="${v}"${v === k.statut ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        ${k.telephone ? `<a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(k.telephone), messageCommande(k))}" target="_blank" rel="noopener">${icone("i-wa")}Écrire</a>` : ""}
        <button class="btn btn-ghost btn-sm ad-danger" type="button" data-kaction="supprimer">Supprimer</button>
      </div>
    </article>`;

  /* ---------- Lectures ---------- */
  function lecteursHTML(c) {
    const parCompte = new Map();
    lectures.filter(l => l.contenu_id === c.id).forEach(l => {
      const x = parCompte.get(l.user_id) || { n: 0, der: l.ouvert_le };
      x.n++; if (l.ouvert_le > x.der) x.der = l.ouvert_le;
      parCompte.set(l.user_id, x);
    });
    const liste = [...parCompte].sort((a, b) => b[1].der.localeCompare(a[1].der));
    return liste.length ? `<ul class="ad-histo">${liste.map(([uid, x]) => `<li><b>${esc(nomAbonne(uid))}</b> · ${pluriel(x.n, "ouverture")}<small>dernière le ${dateHeure(x.der)}</small></li>`).join("")}</ul><p class="ad-note">Ouvertures des 90 derniers jours (une au plus toutes les 10 minutes par abonné).</p>`
      : `<p class="ea-vide">Aucune ouverture ces 90 derniers jours.</p>`;
  }

  /* ---------- Annonces ---------- */
  const annonceVisible = an => an.active && an.debut <= auj() && (!an.fin || auj() <= an.fin);
  function blocAnnonces() {
    const visibles = annonces.filter(annonceVisible).length;
    return `<details class="ad-ajout ad-annonces">
        <summary>Annonces aux abonnés${visibles ? ` (${visibles} en ligne)` : ""}</summary>
        <div class="ad-annonces-corps">
          ${annonces.length ? `<ul class="ad-facteurs">${annonces.map(an => `<li><span><b>${esc(an.texte)}</b><small>${annonceVisible(an) ? "En ligne" : an.active ? "Programmée ou terminée" : "Masquée"} · du ${dateFr(an.debut)}${an.fin ? ` au ${dateFr(an.fin)}` : ", sans fin"}${an.lien ? " · avec un lien" : ""}</small></span>
            <span><button class="btn btn-ghost btn-sm" type="button" data-action="annonce-basculer" data-aid="${an.id}">${an.active ? "Masquer" : "Afficher"}</button>
            <button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="annonce-supprimer" data-aid="${an.id}">Supprimer</button></span></li>`).join("")}</ul>` : ""}
          <form class="form ad-form" id="adAnnonce" novalidate>
            <div class="field full"><label for="anTexte">Nouvelle annonce (affichée en haut de l'espace abonnés)</label><textarea id="anTexte" name="texte" maxlength="400" rows="2" placeholder="Exemple : nouveaux corrigés INFJ en ligne cette semaine."></textarea></div>
            <div class="field full"><label for="anLien">Lien (facultatif)</label><input id="anLien" name="lien" type="url" placeholder="https://"></div>
            <div class="field"><label for="anDebut">Du</label><input id="anDebut" name="debut" type="date" value="${auj()}"></div>
            <div class="field"><label for="anFin">Au (facultatif)</label><input id="anFin" name="fin" type="date"></div>
            <p class="ea-msg full" role="alert"></p>
            <button class="btn btn-gold" type="submit">Publier l'annonce</button>
          </form>
        </div>
      </details>`;
  }

  /* ---------- Statistiques ---------- */
  const FORMULES = [[2, "1 jour"], [8, "1 semaine"], [15, "2 semaines"], [32, "1 mois"], [62, "2 mois"], [93, "3 mois"], [186, "6 mois"], [Infinity, "12 mois"]];
  const formuleDe = p => { const n = Math.round((new Date(p.fin) - new Date(p.debut)) / 864e5) + 1; return (p.vip ? "VIP, " : "") + (n <= 32 ? FORMULES.find(f => n <= f[0])[1] : `${Math.max(1, Math.round(n / 30.44))} mois`); };
  function barres(titre, lignes, format = fcfa) {
    const max = Math.max(1, ...lignes.map(l => l[1]));
    return `<section class="ad-bloc"><h3>${titre}</h3>${lignes.length ? `<ul class="ad-barres">${lignes.map(([nom, val, plus]) => `<li><span class="ad-barre-nom">${esc(nom)}</span><span class="ad-barre"><i style="width:${Math.max(val ? 2 : 0, Math.round(val / max * 100))}%"></i></span><span class="ad-barre-val">${format(val)}${plus ? ` <small>${plus}</small>` : ""}</span></li>`).join("")}</ul>` : `<p class="ea-vide">Pas encore de données.</p>`}</section>`;
  }
  const regrouper = (liste, cle, valeur) => { const m = new Map(); liste.forEach(x => { const k = cle(x); const v = m.get(k) || [0, 0]; v[0] += valeur(x); v[1]++; m.set(k, v); }); return [...m].sort((a, b) => b[1][0] - a[1][0]); };
  /* ---------- Concours blancs ---------- */
  // Épreuves à date et heure fixes : le sujet n'est visible des abonnés qu'à l'heure du début. Une épreuve publiée et
  // commencée ne se modifie plus (les copies portent sur ce sujet).
  function panneauBlancs() {
    const maintenant = Date.now();
    const etatB = b => { const d = new Date(b.debut), f = d.getTime() + b.duree_minutes * 60000; return !b.publie ? "Brouillon" : maintenant < d ? "Publiée, à venir" : maintenant <= f ? "En cours" : "Terminée"; };
    const liste = blancs.length ? `<ul class="ad-facteurs">${blancs.map(b => `<li><span><b>${esc(b.titre)}</b><small>${etatB(b)} · ${EXERCICES_AGENT[b.exercice] || b.exercice}${b.matiere ? ", " + esc(b.matiere) : ""} · ${dateHeure(b.debut)}, ${b.duree_minutes} min · ${pluriel(b.copies, "copie")}, ${b.rendues} rendue${b.rendues > 1 ? "s" : ""}, ${b.notes} notée${b.notes > 1 ? "s" : ""}${b.moyenne != null ? `, moyenne ${String(b.moyenne).replace(".", ",")}/20` : ""}</small></span>
        <span><button class="btn btn-ghost btn-sm" type="button" data-action="blanc-doc" data-format="word" data-bid="${b.id}" title="Sujet et corrigé en un fichier Word">Word</button><button class="btn btn-ghost btn-sm" type="button" data-action="blanc-doc" data-format="pdf" data-bid="${b.id}" title="Sujet et corrigé en un fichier PDF">PDF</button>${!b.publie || new Date(b.debut) > maintenant ? `<button class="btn btn-ghost btn-sm" type="button" data-action="blanc-basculer" data-bid="${b.id}">${b.publie ? "Retirer" : "Publier"}</button>` : ""}</span></li>`).join("")}</ul>` : `<p class="ea-vide">Aucun concours blanc pour le moment.</p>`;
    return `${blocEpreuvesBlanches()}<section class="ad-bloc"><h3>Concours blancs à date fixe <span class="n">${blancs.length}</span></h3>
        <p class="ad-note">Les abonnés en cours voient l'épreuve publiée dès sa publication, mais le sujet n'apparaît qu'à l'heure du début. La copie s'enregistre seule et part à la fin (5 minutes de tolérance). Ensuite, chacun la fait corriger et noter par l'agent de révision (abonnement VIP) ; le classement est anonyme. Prévenez les abonnés par une annonce.</p>
        ${liste}
        <details class="ad-ajout"><summary>Nouveau concours blanc</summary>
          <form class="form ad-form" id="adBlanc" novalidate>
            <div class="field full"><label for="cbTitre">Titre</label><input id="cbTitre" name="titre" maxlength="120" placeholder="Exemple : Concours blanc INFJ n° 1, cas pratique de droit pénal"></div>
            <div class="field"><label for="cbExercice">Épreuve</label><select id="cbExercice" name="exercice">${Object.entries(EXERCICES_AGENT).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
            <div class="field"><label for="cbMatiere">Matière</label><input id="cbMatiere" name="matiere" maxlength="80" placeholder="Droit pénal"></div>
            <div class="field"><label for="cbDebut">Début (date et heure d'Abidjan)</label><input id="cbDebut" name="debut" type="datetime-local"></div>
            <div class="field"><label for="cbDuree">Durée (minutes)</label><input id="cbDuree" name="duree" type="number" min="30" max="600" value="180"></div>
            <div class="field full"><label for="cbSujet">Sujet (énoncé complet, tel qu'il sera donné)</label><textarea id="cbSujet" name="sujet" rows="8" maxlength="12000"></textarea></div>
            <label class="ea-accord full"><input type="checkbox" name="publie"><span>Publier tout de suite (sinon, brouillon)</span></label>
            <p class="ea-msg" role="alert"></p>
            <button class="btn btn-gold" type="submit">Enregistrer</button>
          </form>
        </details>
      </section>`;
  }

  // Concours blancs en accès libre (page concours-blancs/) : sujets lisibles de tous une fois publiés, corrigés
  // réservés aux abonnés des formules d'une semaine et plus. L'administrateur lit les deux, publiés ou non.
  const NOMS_EPREUVES = { preselection: "Présélection", sog: "Sujet d'ordre général", droit_civil: "Droit civil", droit_commercial: "Droit commercial et OHADA", droit_penal: "Droit pénal et procédure pénale", droit_administratif: "Droit administratif", organisation_judiciaire: "Organisation judiciaire", opaj: "OPAJ", opea: "Organisation politique, économique et administrative", systeme_penitentiaire: "Droit pénitentiaire", administration_penitentiaire: "Administration pénitentiaire", etude_texte: "Étude de texte", droits_enfant: "Droits de l'enfant", fonction_publique: "Statut et déontologie de la fonction publique", pecos: "Problèmes économiques et sociaux", note_synthese: "Note de synthèse", informatique: "Informatique et bureautique", droit_constitutionnel: "Droit constitutionnel", resume_texte: "Résumé de texte", cmc: "Connaissance du monde contemporain" };
  const NOMS_BLANCS = { magistrature: "Magistrature", greffe_cs: "Greffe, cycle supérieur", greffe_cms: "Greffe, cycle moyen supérieur", greffe_cm: "Greffe, cycle moyen", penitentiaire_cs: "Pénitentiaire, cycle supérieur", penitentiaire_cms: "Pénitentiaire, cycle moyen supérieur", penitentiaire_cm: "Pénitentiaire, cycle moyen", eppjej_cs: "EPPJEJ, cycle supérieur", eppjej_cms: "EPPJEJ, cycle moyen supérieur", eppjej_cm: "EPPJEJ, cycle moyen", ena_cs: "ENA, cycle supérieur", ena_cms: "ENA, cycle moyen supérieur", ena_cm: "ENA, cycle moyen" };
  function blocEpreuvesBlanches() {
    const rang = c => { const i = Object.keys(NOMS_BLANCS).indexOf(c); return i < 0 ? 99 : i; };
    const series = [...new Set(epreuvesB.map(e => `${e.concours}|${e.serie}`))]
      .sort((x, y) => { const [cx, nx] = x.split("|"), [cy, ny] = y.split("|"); return rang(cx) - rang(cy) || nx - ny; });
    const publiees = epreuvesB.filter(e => e.publie).length;
    return `<section class="ad-bloc"><h3>Concours blancs en accès libre <span class="n">${epreuvesB.length}</span></h3>
        <p class="ad-note">Magistrature : la présélection (2 heures) et les cinq épreuves écrites (4 heures chacune). Greffe et pénitentiaire : les épreuves d'admissibilité de chaque cycle. Tout visiteur compose sur la page <a href="${ROOT}concours-blancs/" target="_blank" rel="noopener">Concours blancs</a> ; le corrigé est réservé aux abonnés des formules d'une semaine et plus. ${publiees} épreuve${publiees > 1 ? "s" : ""} publiée${publiees > 1 ? "s" : ""} sur ${epreuvesB.length}.</p>
        ${epreuvesB.length ? `${choixEpreuveHTML()}
        <p class="ad-note">Vous pouvez aussi ouvrir une série ci-dessous (ligne « + ») : chaque épreuve y a ses boutons Word et PDF.</p>
        <div class="ad-telecharger">
          <button class="btn btn-navy btn-sm" type="button" data-action="eb-tout" data-format="word">Tous les concours blancs et corrigés en Word (.zip)</button>
          <button class="btn btn-navy btn-sm" type="button" data-action="eb-tout" data-format="pdf">Tous les concours blancs et corrigés en PDF (.zip)</button>
          <small>Un fichier par épreuve, le sujet puis le corrigé, rangé par concours et par série. Brouillons compris. Réservé à l'administrateur.</small>
        </div>` : ""}
        ${series.length ? series.map(k => {
          const [conc, n] = k.split("|"), liste = epreuvesB.filter(e => e.concours === conc && String(e.serie) === n);
          const toutes = liste.every(e => e.publie);
          return `<details class="ad-ajout"><summary>${esc(NOMS_BLANCS[conc] || nomConcours(conc))}, série ${n} · ${liste.filter(e => e.publie).length}/${liste.length} publiées</summary>
            <ul class="ad-facteurs">${liste.map(e => `<li><span><b>${esc(e.titre || NOMS_EPREUVES[e.epreuve])}</b><small>${esc(e.nature)} · ${e.duree_minutes} min · ${e.publie ? "publiée" : "brouillon"}</small></span>
              <span><button class="btn btn-ghost btn-sm" type="button" data-action="eb-voir" data-quoi="sujet" data-ebid="${e.id}">Sujet</button><button class="btn btn-ghost btn-sm" type="button" data-action="eb-voir" data-quoi="corrige" data-ebid="${e.id}">Corrigé</button><button class="btn btn-ghost btn-sm" type="button" data-action="eb-doc" data-format="word" data-ebid="${e.id}" title="Sujet et corrigé en un fichier Word">Word</button><button class="btn btn-ghost btn-sm" type="button" data-action="eb-doc" data-format="pdf" data-ebid="${e.id}" title="Sujet et corrigé en un fichier PDF">PDF</button></span></li>`).join("")}</ul>
            <p><button class="btn btn-navy btn-sm" type="button" data-action="eb-serie" data-conc="${esc(conc)}" data-serie="${n}" data-publie="${toutes ? "0" : "1"}">${toutes ? "Retirer la série" : "Publier la série"}</button>
              <button class="btn btn-ghost btn-sm" type="button" data-action="eb-serie-doc" data-format="word" data-conc="${esc(conc)}" data-serie="${n}">Série en Word (.zip)</button>
              <button class="btn btn-ghost btn-sm" type="button" data-action="eb-serie-doc" data-format="pdf" data-conc="${esc(conc)}" data-serie="${n}">Série en PDF (.zip)</button></p></details>`;
        }).join("") : `<p class="ea-vide">Aucune épreuve pour le moment.</p>`}
      </section>`;
  }
  // Téléchargement d'une seule épreuve : concours, série, épreuve et format choisis dans des listes. Le choix est
  // gardé dans choixEb pour survivre à l'actualisation automatique de la page.
  const choixEb = { conc: "", serie: "", id: "", format: "pdf" };
  function choixEpreuveHTML() {
    const rang = c => { const i = Object.keys(NOMS_BLANCS).indexOf(c); return i < 0 ? 99 : i; };
    const concours = [...new Set(epreuvesB.map(e => e.concours))].sort((a, b) => rang(a) - rang(b));
    if (!concours.includes(choixEb.conc)) choixEb.conc = concours[0];
    const series = [...new Set(epreuvesB.filter(e => e.concours === choixEb.conc).map(e => e.serie))].sort((a, b) => a - b);
    if (!series.includes(Number(choixEb.serie))) choixEb.serie = series[0];
    const eps = epreuvesB.filter(e => e.concours === choixEb.conc && e.serie === Number(choixEb.serie)).sort((a, b) => a.ordre - b.ordre);
    if (!eps.some(e => e.id === Number(choixEb.id))) choixEb.id = eps.length ? eps[0].id : "";
    const opt = (v, l, sel) => `<option value="${esc(String(v))}"${sel ? " selected" : ""}>${esc(l)}</option>`;
    return `<form class="form ad-form" data-form="eb-choix" novalidate>
        <h4 class="full">Télécharger une seule épreuve, avec son corrigé</h4>
        <div class="field"><label for="ebConc">Concours</label><select id="ebConc" data-ebchoix="conc">${concours.map(c => opt(c, nomBlanc(c), c === choixEb.conc)).join("")}</select></div>
        <div class="field"><label for="ebSerie">Série</label><select id="ebSerie" data-ebchoix="serie">${series.map(n => opt(n, `Série ${n}`, n === Number(choixEb.serie))).join("")}</select></div>
        <div class="field"><label for="ebEpreuve">Épreuve</label><select id="ebEpreuve" data-ebchoix="id">${eps.map(e => opt(e.id, `${nomEpreuveB(e)}${e.publie ? "" : " (brouillon)"}`, e.id === Number(choixEb.id))).join("")}</select></div>
        <div class="field"><label for="ebFormat">Format</label><select id="ebFormat" data-ebchoix="format">${opt("pdf", "PDF", choixEb.format === "pdf")}${opt("word", "Word", choixEb.format === "word")}</select></div>
        <p class="ea-msg full" role="alert"></p>
        <p class="full"><button class="btn btn-ghost" type="button" data-action="eb-choix-voir" data-quoi="sujet">Voir le sujet</button> <button class="btn btn-ghost" type="button" data-action="eb-choix-voir" data-quoi="corrige">Voir le corrigé</button> <button class="btn btn-gold" type="submit">Télécharger cette épreuve</button></p>
      </form>`;
  }

  // Présélection, informatique et QCM : le sujet et le corrigé sont des objets JSON ; on les présente en texte lisible
  function texteEpreuve(e, quoi, t) {
    if (!["preselection", "informatique", "cmc"].includes(e.epreuve)) return t;
    try {
      const o = JSON.parse(t);
      if (quoi === "sujet") return `${o.consigne || ""}\n\n${(o.items || []).map(i => `**${i.n}.** ${i.matiere ? `(${i.matiere}) ` : ""}${i.texte}${Array.isArray(i.choix) ? `\n${i.choix.map((c, k) => `${"ABCD"[k]}. ${c}`).join("\n")}` : ""}`).join("\n\n")}`;
      return (o.reponses || []).map(r => `**${r.n}. ${r.r === "V" ? "Vrai" : r.r === "F" ? "Faux" : `Réponse ${r.r}`}.** ${r.j || ""}`).join("\n\n");
    } catch (err) { return t; }
  }
  async function voirEpreuveBlanche(id, quoi) {
    const e = epreuvesB.find(x => x.id === id);
    if (!e) return;
    const { data, error } = await client.from("epreuves_blanches").select(quoi).eq("id", id).maybeSingle();
    if (error || !data) { toast(error ? messageErreur(error) : "Épreuve introuvable."); return; }
    ouvrirContenu({ type: "texte", titre: `${NOMS_BLANCS[e.concours] || e.concours}, série ${e.serie}, ${e.titre || NOMS_EPREUVES[e.epreuve]}, ${quoi === "sujet" ? "sujet" : "corrigé"}`, texte: texteEpreuve(e, quoi, data[quoi]) }, "Administration");
  }

  /* ---------- Téléchargement des concours blancs en Word ou en PDF (administrateur) ---------- */
  // Un fichier par épreuve : le sujet, puis le corrigé sur une nouvelle page. Les sujets et corrigés sont lus dans
  // la base au moment du clic (la liste chargée avec la page ne les contient pas).
  const nomEpreuveB = e => e.titre || NOMS_EPREUVES[e.epreuve] || e.epreuve;
  const nomBlanc = c => NOMS_BLANCS[c] || nomConcours(c) || c;
  const dureeB = m => m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m / 60} heure${m > 60 ? "s" : ""}`;
  const SANS_CORRIGE = "Le corrigé de cette épreuve n'est pas encore enregistré.";
  function docEpreuve(e, d, format) {
    return fichierDoc({
      titre: `Concours blanc n° ${e.serie}, ${nomEpreuveB(e)}`,
      sousTitre: [nomBlanc(e.concours), e.nature, dureeB(e.duree_minutes)].filter(Boolean).join(" · "),
      entete: nomEpreuveB(e),
      paysage: enPaysage(e.nature),
      sections: [{ titre: "Sujet", texte: texteEpreuve(e, "sujet", d.sujet || "") },
        { titre: "Corrigé", texte: d.corrige ? texteEpreuve(e, "corrige", d.corrige) : SANS_CORRIGE, nouvellePage: true }]
    }, format);
  }
  const fichierEpreuveB = (e, format) => `${String(e.ordre || 0).padStart(2, "0")} ${nettoyerNom(nomEpreuveB(e))}.${FORMATS[format].ext}`;
  async function textesEpreuves(filtre) {
    const { data, error } = await filtre(client.from("epreuves_blanches").select("id, sujet, corrige"));
    if (error) throw error;
    return new Map((data || []).map(d => [d.id, d]));
  }
  async function telechargerEpreuveB(id, bouton, format) {
    const e = epreuvesB.find(x => x.id === id);
    if (!e) return;
    bouton.disabled = true;
    try {
      const d = (await textesEpreuves(q => q.eq("id", id))).get(id);
      if (!d) throw new Error("Épreuve introuvable.");
      enregistrer(new Blob([await docEpreuve(e, d, format)], { type: typeDe(format) }), `${nettoyerNom(`${nomBlanc(e.concours)}, série ${e.serie}, ${nomEpreuveB(e)}`)}.${FORMATS[format].ext}`);
    } catch (err) { toast(err && err.message ? err.message : messageErreur(err)); }
    bouton.disabled = false;
  }
  // Une série, ou tout : archive .zip, un dossier par concours et par série quand il y en a plusieurs
  async function telechargerEpreuvesB(bouton, format, conc, serie) {
    const liste = epreuvesB.filter(e => !conc || (e.concours === conc && e.serie === serie));
    if (!liste.length) { toast("Aucune épreuve à télécharger."); return; }
    if (!conc && !confirm(`Télécharger les ${liste.length} épreuves des concours blancs, avec leurs corrigés, en ${FORMATS[format].nom}, dans un seul fichier .zip ?

Comptez une à trois minutes et gardez la page ouverte. L'archive contient tous vos corrigés : gardez-la pour vous.`)) return;
    const libelle = bouton.textContent;
    bouton.disabled = true;
    telechargement = true;
    const fichiers = [], echecs = [];
    try {
      const concours = [...new Set(liste.map(e => e.concours))];
      let fait = 0;
      for (const c of concours) {
        const textes = await textesEpreuves(q => conc ? q.eq("concours", c).eq("serie", serie) : q.eq("concours", c));
        for (const e of liste.filter(x => x.concours === c)) {
          bouton.textContent = `Préparation… ${++fait} / ${liste.length}`;
          try {
            const d = textes.get(e.id);
            if (!d) throw new Error("introuvable");
            const dossier = conc ? "" : `${nettoyerNom(nomBlanc(c))}/Série ${e.serie}/`;
            fichiers.push({ nom: dossier + fichierEpreuveB(e, format), octets: await docEpreuve(e, d, format) });
          } catch (err) { echecs.push(`${nomBlanc(c)}, série ${e.serie}, ${nomEpreuveB(e)}`); }
        }
      }
      if (fichiers.length) enregistrer(archiveZip(fichiers), conc ? `${nettoyerNom(`Concours blanc ${nomBlanc(conc)} serie ${serie} ${FORMATS[format].nom}`)}.zip` : `Concours blancs et corriges ${FORMATS[format].nom} Cours Sesame ${auj()}.zip`);
      toast(echecs.length ? `${fichiers.length} épreuves téléchargées. Échec pour ${echecs.length} : ${echecs.slice(0, 3).join(", ")}${echecs.length > 3 ? "…" : ""}` : `${fichiers.length} épreuve${fichiers.length > 1 ? "s" : ""} téléchargée${fichiers.length > 1 ? "s" : ""}.`);
    } catch (err) { toast(err && err.message ? err.message : messageErreur(err)); }
    telechargement = false;
    bouton.textContent = libelle;
    bouton.disabled = false;
  }
  // Concours blanc à date fixe : le sujet, puis le corrigé-type rattaché (contenu en texte), s'il y en a un
  async function telechargerBlancFixe(id, bouton, format) {
    const b = blancs.find(x => x.id === id);
    if (!b) return;
    bouton.disabled = true;
    try {
      const r = await client.from("concours_blancs").select("corrige_id").eq("id", id).maybeSingle();
      if (r.error) throw r.error;
      const c = r.data && r.data.corrige_id ? contenus.find(x => x.id === r.data.corrige_id) : null;
      const corrige = !c ? SANS_CORRIGE : c.fichier ? `Le corrigé de cette épreuve est un fichier PDF, « ${c.titre} » : téléchargez-le depuis l'onglet Contenus.` : c.texte || SANS_CORRIGE;
      const exercice = EXERCICES_AGENT[b.exercice] || b.exercice;
      const o = await fichierDoc({
        titre: b.titre, sousTitre: [exercice, b.matiere, dureeB(b.duree_minutes)].filter(Boolean).join(" · "),
        entete: [b.matiere, exercice].filter(Boolean).join(" · "), paysage: enPaysage(b.exercice),
        sections: [{ titre: "Sujet", texte: b.sujet || "" }, { titre: "Corrigé", texte: corrige, nouvellePage: true }]
      }, format);
      enregistrer(new Blob([o], { type: typeDe(format) }), `${nettoyerNom(b.titre)}.${FORMATS[format].ext}`);
    } catch (err) { toast(err && err.message ? err.message : messageErreur(err)); }
    bouton.disabled = false;
  }

  function panneauStats() {
    const d = new Date(auj() + "T00:00:00Z"), mois = [];
    for (let i = 11; i >= 0; i--) mois.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
    const vendues = commandes.filter(k => ["payee", "expediee", "livree"].includes(k.statut));
    const parMois = mois.map(m => {
      const a = paiements.filter(p => p.cree_le.slice(0, 7) === m).reduce((t, p) => t + (p.montant || 0), 0);
      const c = vendues.filter(k => k.cree_le.slice(0, 7) === m).reduce((t, k) => t + k.montant, 0);
      return [new Date(m + "-01T00:00:00Z").toLocaleDateString("fr-FR", { month: "short", year: "numeric", timeZone: "UTC" }), a + c, c ? `dont ouvrages ${fcfa(c)}` : ""];
    });
    // Renouvellement : parmi les comptes dont la première période est terminée, part de ceux qui ont repris
    const parCompte = new Map();
    paiements.forEach(p => { const l = parCompte.get(p.user_id) || []; l.push(p); parCompte.set(p.user_id, l); });
    const eligibles = [...parCompte.values()].filter(l => l.map(p => p.fin).sort()[0] < auj());
    const renouveles = eligibles.filter(l => l.length > 1).length;
    const taux = eligibles.length ? Math.round(renouveles / eligibles.length * 100) : null;
    const nb = x => String(x);
    const lus = regrouper(lectures.filter(l => new Date(l.ouvert_le) >= il30j), l => l.contenu_id, () => 1).slice(0, 10)
      .map(([cid, v]) => [(contenus.find(c => c.id === cid) || {}).titre || "Contenu supprimé", v[0]]);
    const ventes = new Map();
    commandes.filter(k => k.statut !== "annulee").forEach(k => (k.lignes || []).forEach(l => ventes.set(l.ouvrage, (ventes.get(l.ouvrage) || 0) + l.qte)));
    // Usage : abonnés en cours (hors suspension) qui ont ouvert au moins un contenu ces 7 derniers jours
    const il7j = Date.now() - 7 * 864e5;
    const enCoursU = abonnes.filter(a => a.actif && !a.suspendu_depuis);
    const lecteurs7 = new Set(lectures.filter(l => new Date(l.ouvert_le) >= il7j).map(l => l.user_id));
    const usage = { total: enCoursU.length, lecteurs: enCoursU.filter(a => lecteurs7.has(a.user_id)).length };
    const payants = abonnes.filter(a => Number(a.nb_paiements) > 0).length;
    const ouverts90 = new Set(lectures.map(l => l.contenu_id));
    const jamaisOuverts = contenus.filter(c => c.publie && c.publie_le && Date.now() - new Date(c.publie_le) > 30 * 864e5 && !ouverts90.has(c.id));
    const enCoursParConcours = regrouper(abonnes.filter(a => a.actif), a => a.concours ? nomConcours(a.concours) : "Non précisé", () => 1).map(([k, v]) => [k, v[0]]);
    return `<div class="ad-stats ad-stats-3">
        <div><b>${fcfa(paiements.reduce((t, p) => t + (p.montant || 0), 0) + vendues.reduce((t, k) => t + k.montant, 0))}</b><span>Recettes depuis l'ouverture (abonnements et ouvrages)</span></div>
        <div><b>${taux == null ? "pas encore" : taux + " %"}</b><span>Renouvellement${eligibles.length ? ` (${renouveles} sur ${eligibles.length} comptes arrivés au terme d'une période)` : " : pas encore de période terminée"}</span></div>
        <div><b>${abonnes.filter(a => a.actif).length}</b><span>Abonnements en cours</span></div>
      </div>
      <div class="ad-stats ad-stats-3">
        <div><b>${usage.total ? Math.round(usage.lecteurs * 100 / usage.total) + " %" : "aucun abonné"}</b><span>Abonnés en cours qui ont ouvert un contenu ces 7 derniers jours (${usage.lecteurs} sur ${usage.total})</span></div>
        <div><b>${abonnes.length ? Math.round(payants * 100 / abonnes.length) + " %" : "aucun compte"}</b><span>Comptes devenus payants (${payants} sur ${abonnes.length})</span></div>
        <div><b>${jamaisOuverts.length}</b><span>Contenus publiés depuis plus de 30 jours, jamais ouverts en 90 jours</span></div>
      </div>
      ${jamaisOuverts.length ? `<details class="ad-bloc ad-jamais"><summary>Voir les contenus jamais ouverts</summary><ul>${jamaisOuverts.slice(0, 60).map(c => `<li>${esc(c.titre)}<small>${esc(c.matiere || "")}</small></li>`).join("")}</ul></details>` : ""}
      ${barres("Recettes des 12 derniers mois", parMois)}
      ${barres("Abonnements par formule", regrouper(paiements, formuleDe, p => p.montant || 0).map(([k, v]) => [k, v[0], pluriel(v[1], "paiement")]))}
      ${barres("Par moyen de paiement", regrouper([...paiements, ...vendues], x => x.moyen || "Non précisé", x => x.montant || 0).map(([k, v]) => [k, v[0], pluriel(v[1], "paiement")]))}
      ${barres("Abonnés en cours par concours", enCoursParConcours, nb)}
      ${barres("Contenus les plus ouverts (30 jours)", lus, nb)}
      ${barres("Ouvrages papier vendus", [...ventes].sort((a, b) => b[1] - a[1]).slice(0, 15), x => pluriel(x, "exemplaire"))}`;
  }

  /* ---------- Ventes : du visiteur au client (admin_entonnoir) ---------- */
  async function chargerVentes() {
    if (chargementVentes) return;
    chargementVentes = true;
    const { data, error } = await client.rpc("admin_entonnoir", { p_jours: periodeVentes });
    chargementVentes = false;
    entonnoir = error ? { erreur: messageErreur(error) } : data;
    const z = $("#adPanneau");
    if (z && onglet === "ventes") z.innerHTML = panneauVentes();
  }
  const PERIODES_VENTES = [[7, "7 jours"], [30, "30 jours"], [90, "90 jours"]];
  function panneauVentes() {
    const choix = `<div class="chips ad-periodes" role="group" aria-label="Période">${PERIODES_VENTES.map(([j, l]) => `<button class="chip" type="button" data-periodev="${j}" aria-pressed="${periodeVentes === j}">${l}</button>`).join("")}</div>`;
    if (!entonnoir) { chargerVentes(); return `${choix}<p class="ea-vide">Calcul des chiffres de la période…</p>`; }
    if (entonnoir.erreur) return `${choix}<p class="ea-vide">Chiffres indisponibles : ${esc(entonnoir.erreur)}</p>`;
    const c = entonnoir.courante, a = entonnoir.precedente, j = entonnoir.jours;
    const taux = (x, y) => (y ? Math.round(x * 1000 / y) / 10 : null);
    const pctTxt = t => (t == null ? "non disponible" : `${String(t).replace(".", ",")} %`);
    // Écart avec la période précédente ; sans visites mesurées avant, la comparaison n'a pas de sens pour les visiteurs
    const ecart = (k, monnaie) => {
      const d = Number(c[k]) - Number(a[k]);
      if (!d) return "comme la période précédente";
      return `${d > 0 ? "+" : "−"}${monnaie ? fcfa(Math.abs(d)) : Math.abs(d)} par rapport aux ${j} jours précédents`;
    };
    const etapes = [
      ["Visiteurs du site", c.visiteurs, "visiteurs"],
      ["Ont ouvert l'espace abonnés (tarifs, inscription)", c.offre, "offre"],
      ["Ont créé un compte", c.comptes, "comptes"],
      ["Sont devenus clients (premier paiement)", c.clients, "clients"]
    ];
    const max = Math.max(1, ...etapes.map(e => Number(e[1])));
    // Passage d'une étape à la suivante ; le plus faible désigne l'endroit où l'on perd le plus de monde
    const passages = etapes.slice(1).map((e, i) => [etapes[i][0], e[0], taux(Number(e[1]), Number(etapes[i][1]))]).filter(x => x[2] != null);
    const faible = passages.length ? passages.reduce((m, x) => (x[2] < m[2] ? x : m)) : null;
    const conseils = {
      "Visiteurs du site": "Le site attire, mais peu de visiteurs vont voir l'offre : mettez en avant le bouton « S'abonner » et les tarifs dans les publications et sur les pages les plus vues.",
      "Ont ouvert l'espace abonnés (tarifs, inscription)": "Les visiteurs voient l'offre sans créer de compte : rappelez ce que contient l'abonnement et proposez la formule d'un jour ou d'une semaine pour essayer.",
      "Ont créé un compte": "Des comptes sont créés sans paiement : les relances automatiques (2 et 10 jours après l'inscription) partent par e-mail ; un message WhatsApp personnel aux comptes récents reste le plus efficace."
    };
    const recettes = Number(c.recettes_nouveaux) + Number(c.recettes_renouvellements);
    const recettesAvant = Number(a.recettes_nouveaux) + Number(a.recettes_renouvellements);
    const delai = c.delai_jours == null ? "non disponible" : Number(c.delai_jours) < 1 ? "le jour même" : pluriel(Math.round(Number(c.delai_jours)), "jour");
    return `${choix}
      <div class="ad-stats ad-stats-3">
        <div><b>${fcfa(recettes)}</b><span>Recettes des abonnements sur ${j} jours · ${recettes === recettesAvant ? "comme la période précédente" : `${recettes > recettesAvant ? "+" : "−"}${fcfa(Math.abs(recettes - recettesAvant))} par rapport aux ${j} jours précédents`}</span></div>
        <div><b>${pctTxt(taux(Number(c.clients), Number(c.visiteurs)))}</b><span>Des visiteurs deviennent clients (${c.clients} sur ${c.visiteurs})</span></div>
        <div><b>${delai}</b><span>Délai médian entre la création du compte et le premier paiement</span></div>
      </div>
      <section class="ad-bloc">
        <h3>Du visiteur au client (${j} jours)</h3>
        <ul class="ad-barres ad-entonnoir">${etapes.map(([nom, val, k], i) => `<li><span class="ad-barre-nom">${esc(nom)}</span><span class="ad-barre"><i style="width:${Math.max(Number(val) ? 2 : 0, Math.round(Number(val) / max * 100))}%"></i></span><span class="ad-barre-val">${Number(val)}${i ? ` <small>${pctTxt(taux(Number(val), Number(etapes[i - 1][1])))} de l'étape précédente</small>` : ""}<small class="ad-ecart">${["visiteurs", "offre"].includes(k) && !Number(a.visiteurs) ? "pas de visites mesurées sur la période précédente" : ecart(k)}</small></span></li>`).join("")}</ul>
        ${faible && Number(c.visiteurs) ? `<p class="ad-note"><b>Là où l'on perd le plus de monde :</b> entre « ${esc(faible[0].toLowerCase())} » et « ${esc(faible[1].toLowerCase())} » (${pctTxt(faible[2])} passent à l'étape suivante). ${esc(conseils[faible[0]] || "")}</p>` : ""}
        <p class="ad-note">Un visiteur est un navigateur : la même personne sur son téléphone et sur un ordinateur compte deux fois. Ne sont pas comptés les administrateurs ni les abonnés et inscrits plus anciens qui reviennent sur le site. Les clients activés directement sur WhatsApp, sans passer par le site, figurent dans « clients » sans forcément figurer dans les étapes précédentes.</p>
      </section>
      <div class="ad-stats">
        <div><b>${Number(c.contacts)}</b><span>Contacts recueillis (fiche offerte, test de niveau), dont ${Number(c.contacts_accord)} d'accord pour recevoir nos offres · ${ecart("contacts")}</span></div>
        <div><b>${Number(c.demandes)}</b><span>Demandes d'activation envoyées depuis l'espace · ${ecart("demandes")}</span></div>
        <div><b>${Number(c.renouvellements)}</b><span>Renouvellements payés · ${fcfa(Number(c.recettes_renouvellements))}</span></div>
        <div><b>${fcfa(Number(c.recettes_nouveaux))}</b><span>Recettes des nouveaux clients · ${ecart("recettes_nouveaux", true)}</span></div>
      </div>
      <section class="ad-bloc">
        <h3>D'où viennent les nouveaux comptes et les nouveaux clients (${j} jours)</h3>
        ${entonnoir.provenances.length ? `<div class="ad-tableau" role="region" aria-label="Provenance des comptes et des clients" tabindex="0"><table>
          <thead><tr><th>Provenance</th><th>Comptes créés</th><th>Nouveaux clients</th></tr></thead>
          <tbody>${entonnoir.provenances.map(x => `<tr><td>${esc(x.provenance === "Inconnue" ? "Inconnue (compte antérieur au suivi des visites, ou créé par l'administration)" : x.provenance)}</td><td>${Number(x.comptes)}</td><td><b>${Number(x.clients)}</b></td></tr>`).join("")}</tbody></table></div>`
          : `<p class="ea-vide">Aucun compte ni client sur la période.</p>`}
        <p class="ad-note">La provenance d'un compte est celle de la toute première visite connue de son navigateur (Facebook, Google, WhatsApp, accès direct…). Le suivi des visites a commencé le 22 octobre 2026.</p>
      </section>`;
  }

  /* ---------- Journal ---------- */
  const LIBELLES_JOURNAL = {
    essai_ouvert: "Essai gratuit proposé", essai_ferme: "Essai gratuit arrêté",
    abonnement_active: "Abonnement activé", abonnement_supprime: "Abonnement supprimé", acces_coupe: "Accès coupé", abonnement_modifie: "Abonnement modifié",
    abonnement_suspendu: "Abonnement suspendu", abonnement_reactive: "Abonnement réactivé", contenu_ajoute: "Contenu ajouté", contenu_supprime: "Contenu supprimé",
    contenu_publie: "Contenu publié", contenu_retire: "Contenu retiré", contenu_modifie: "Contenu modifié", commande_ajoutee: "Commande enregistrée",
    commande_supprimee: "Commande supprimée", commande_payee: "Commande payée", commande_expediee: "Commande expédiée", commande_livree: "Commande livrée",
    commande_annulee: "Commande annulée", commande_nouvelle: "Commande remise en « nouvelle »", commande_modifiee: "Commande modifiée",
    compte_deconnecte: "Abonné déconnecté de ses appareils", compte_supprime: "Compte supprimé", vip_ajoute: "Passage en VIP", vip_retire: "VIP retiré",
    associe_ouvert: "Accès associé donné", associe_retire: "Accès associé retiré",
    facebook_modifiee: "Publication Facebook modifiée", facebook_annulee: "Publication Facebook annulée"
  };
  function detailJournal(j) {
    const x = j.details || {};
    if (j.action.startsWith("abonnement") || j.action === "acces_coupe" || j.action.startsWith("vip_")) return `${esc(nomAbonne(j.cible))}${x.debut ? ` · du ${dateFr(x.debut)} au ${dateFr(x.fin)}` : ""}${x.montant != null && j.action === "abonnement_active" ? ` · ${fcfa(x.montant)}` : ""}${x.moyen && j.action === "abonnement_active" ? ` · ${esc(x.moyen)}` : ""}`;
    if (j.action.startsWith("contenu")) return esc(x.titre || "");
    if (j.action.startsWith("commande")) return `${esc(x.client || "")}${x.montant != null ? ` · ${fcfa(x.montant)}` : ""}`;
    if (j.action === "compte_deconnecte" || j.action.startsWith("associe_")) return esc(nomAbonne(j.cible));
    if (j.action === "compte_supprime") return esc(x.email || "");
    if (j.action.startsWith("facebook_")) return `${esc(x.titre || "")}${x.avant ? ` · prévue le ${dateHeure(x.avant)}` : ""}${x.apres ? `, déplacée au ${dateHeure(x.apres)}` : ""}`;
    return "";
  }
  function panneauJournal() {
    return journal.length ? `<div class="ad-tableau" role="region" aria-label="Journal des actions" tabindex="0"><table>
        <thead><tr><th>Quand</th><th>Action</th><th>Détail</th></tr></thead>
        <tbody>${journal.map(j => `<tr><td>${dateHeure(j.quand)}</td><td>${esc(LIBELLES_JOURNAL[j.action] || j.action)}</td><td>${detailJournal(j)}</td></tr>`).join("")}</tbody>
      </table></div><p class="ad-note">Les 300 dernières actions sur les abonnements, les contenus, les commandes et les comptes, enregistrées par la base.</p>`
      : `<p class="ea-vide">Aucune action enregistrée pour le moment. Le journal démarre avec cette version de l'administration.</p>`;
  }

  /* ---------- TikTok : compte connecté, publication d'une vidéo, plan de publication ---------- */
  // Fonction « tiktok » (Login Kit et Content Posting API de TikTok for Developers). Le formulaire reprend ce que TikTok
  // exige avant toute publication : pseudonyme du compte, confidentialité choisie sans valeur par défaut, interactions
  // décochées par défaut, déclaration du contenu commercial et accord avec la confirmation d'utilisation de la musique.
  // Une ligne du plan (« À valider ») n'est envoyée qu'après validation dans ce formulaire.
  const CONFIDENTIALITES = { PUBLIC_TO_EVERYONE: "Tout le monde", MUTUAL_FOLLOW_FRIENDS: "Amis (abonnements réciproques)", FOLLOWER_OF_CREATOR: "Mes abonnés", SELF_ONLY: "Moi seulement (privé)" };
  const STATUTS_TT = { a_valider: ["À valider", "attente"], programmee: ["Programmée", "avenir"], envoi: ["Envoi en cours", "avenir"], traitement: ["En traitement chez TikTok", "avenir"], publiee: ["Publiée", "actif"], brouillon_envoye: ["Brouillon reçu dans TikTok", "actif"], erreur: ["Erreur", "expire"], manquee: ["Manquée", "expire"], annulee: ["Annulée", "suspendu"] };
  const LIEN_MUSIQUE = "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
  const LIEN_MARQUE = "https://www.tiktok.com/legal/page/global/bc-policy/en";
  let tiktok = null, tiktokPubs = [], chargementTiktok = false, tiktokPrepare = null;
  const videosTT = () => (typeof VIDEOS_TIKTOK !== "undefined" ? VIDEOS_TIKTOK : []);
  const videoTT = source => videosTT().find(v => v.source === source);
  async function chargerTiktok() {
    if (chargementTiktok) return;
    chargementTiktok = true;
    const [etat, pubs] = await Promise.all([client.functions.invoke("tiktok", { body: { action: "etat" } }),
      client.from("tiktok_publications").select("*").order("prevue_le", { ascending: true })]);
    chargementTiktok = false;
    tiktok = etat.error ? { erreur: await erreurFonction(etat.error) } : etat.data;
    tiktokPubs = pubs.error ? [] : pubs.data;
    if (onglet === "tiktok" && !occupe()) { const z = $("#adPanneau"); if (z) z.innerHTML = panneauTiktok(); }
  }
  const heureLocale = t => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  function compteTiktokHTML() {
    if (!tiktok) return `<p class="ea-vide">Lecture du compte TikTok…</p>`;
    if (tiktok.erreur) return `<p class="ea-vide">${esc(tiktok.erreur)}</p><button class="btn btn-ghost btn-sm" type="button" data-action="tiktok-actualiser">Réessayer</button>`;
    if (!tiktok.connecte) return `<p>Aucun compte TikTok n'est connecté. La connexion ouvre la page d'autorisation de TikTok, puis revient sur coursesesame.com.</p>
      <button class="btn btn-gold" type="button" data-action="tiktok-connecter">Connecter le compte TikTok</button>`;
    const c = tiktok.compte || {}, cr = tiktok.createur || {};
    return `<div class="ad-tt-compte">${cr.creator_avatar_url || c.avatar ? `<img src="${esc(cr.creator_avatar_url || c.avatar)}" alt="" width="48" height="48" loading="lazy">` : ""}
        <div><b>${esc(cr.creator_nickname || c.nom || "Compte TikTok")}</b> <span class="ad-badge ad-actif">Connecté</span>
        <small>Depuis le ${dateHeure(c.connecte_le)}, autorisation à renouveler avant le ${dateFr(String(c.refresh_expire_le).slice(0, 10))}. Autorisations : ${esc(c.scope || "")}.</small></div></div>
      ${tiktok.alerte ? `<p class="ad-note"><b>TikTok :</b> ${esc(tiktok.alerte)}</p>` : ""}
      <div class="ad-actions"><button class="btn btn-ghost btn-sm" type="button" data-action="tiktok-actualiser">Actualiser</button><button class="btn btn-ghost btn-sm" type="button" data-action="tiktok-deconnecter">Déconnecter</button></div>`;
  }
  // Formulaire de publication (nouvelle vidéo ou ligne du plan à valider)
  function formTiktok() {
    const cr = (tiktok && tiktok.createur) || {}, p = tiktokPrepare || {};
    const options = cr.privacy_level_options || [];
    const v = videoTT(p.source);
    const libre = videosTT().filter(x => !x.abonnes), reservees = videosTT().filter(x => x.abonnes);
    const opt = x => `<option value="${esc(x.source)}"${x.source === p.source ? " selected" : ""}>${esc(x.titre)} (${esc(x.duree || "")})</option>`;
    return `<details class="ad-ajout" id="adTtForm"${tiktokPrepare ? " open" : ""}>
        <summary>${p.id ? `Valider la publication « ${esc(p.titre)} »` : "Publier une vidéo sur TikTok"}</summary>
        <form class="form ad-form" data-form="tiktok" novalidate>
          <input type="hidden" name="id" value="${p.id || ""}">
          <div class="field full"><p>Publié sur le compte TikTok <b>${esc(cr.creator_nickname || "(non connecté)")}</b></p></div>
          <div class="field full"><label for="ttVideo">Vidéo</label><select id="ttVideo" name="source" required><option value="">Choisir une vidéo</option>
            <optgroup label="Vidéos libres du site">${libre.map(opt).join("")}</optgroup>
            <optgroup label="Vidéos réservées aux abonnés">${reservees.map(opt).join("")}</optgroup></select>
            <small class="ad-note" id="ttVideoNote">${v ? esc(v.desc || "") : ""}${cr.max_video_post_duration_sec ? ` Durée maximale permise par TikTok pour ce compte : ${Number(cr.max_video_post_duration_sec)} secondes.` : ""}</small></div>
          <div class="field full ad-tt-apercu" id="ttApercu">${v && !v.abonnes ? `<video src="${esc(ROOT + v.source)}" controls preload="metadata" playsinline width="180"></video>` : ""}</div>
          <div class="field full"><label for="ttLegende">Légende</label><textarea id="ttLegende" name="legende" rows="5" maxlength="2200">${esc(p.legende || "")}</textarea><small class="ad-note"><span id="ttCompte">${(p.legende || "").length}</span>/2200 caractères, mots-clés (#) compris.</small></div>
          <div class="field"><label for="ttConf">Qui peut voir cette vidéo</label><select id="ttConf" name="confidentialite" required><option value="">Choisir</option>${options.map(o => `<option value="${esc(o)}"${o === p.confidentialite ? " selected" : ""}>${esc(CONFIDENTIALITES[o] || o)}</option>`).join("")}</select>
            <small class="ad-note">Tant que TikTok n'a pas validé l'application, seule l'option « Moi seulement » est acceptée.</small></div>
          <fieldset class="field full"><legend>Autoriser les utilisateurs à</legend>
            <label><input type="checkbox" name="commentaires"${cr.comment_disabled ? " disabled" : p.commentaires ? " checked" : ""}> Commenter</label>
            <label><input type="checkbox" name="duo"${cr.duet_disabled ? " disabled" : p.duo ? " checked" : ""}> Faire un duo</label>
            <label><input type="checkbox" name="collage"${cr.stitch_disabled ? " disabled" : p.collage ? " checked" : ""}> Faire un collage (stitch)</label>
            ${cr.comment_disabled || cr.duet_disabled || cr.stitch_disabled ? `<small class="ad-note">Les cases grisées sont désactivées dans les réglages de votre compte TikTok.</small>` : ""}</fieldset>
          <fieldset class="field full"><legend>Contenu commercial</legend>
            <label><input type="checkbox" name="commercial" id="ttCommercial"${p.marque_propre || p.contenu_sponsorise ? " checked" : ""}> Cette vidéo fait la promotion d'une marque, d'un produit ou d'un service</label>
            <div id="ttCommercialOptions"${p.marque_propre || p.contenu_sponsorise ? "" : " hidden"}>
              <label><input type="checkbox" name="marque_propre"${p.marque_propre ? " checked" : ""}> Votre marque : vous faites la promotion de votre propre activité (étiquette « Contenu promotionnel »)</label>
              <label><input type="checkbox" name="contenu_sponsorise"${p.contenu_sponsorise ? " checked" : ""}> Contenu de marque : vous êtes rémunéré par un tiers (étiquette « Partenariat rémunéré » ; jamais en « Moi seulement »)</label>
            </div></fieldset>
          <fieldset class="field full"><legend>Envoi</legend>
            <label><input type="radio" name="mode" value="direct"${p.mode !== "brouillon" ? " checked" : ""}> Publier directement sur le compte</label>
            <label><input type="radio" name="mode" value="brouillon"${p.mode === "brouillon" ? " checked" : ""}> Envoyer en brouillon dans l'application TikTok (vous la publiez ensuite vous-même)</label></fieldset>
          <div class="field"><label for="ttQuand">Date et heure</label><input id="ttQuand" name="quand" type="datetime-local" value="${p.prevue_le ? heureLocale(p.prevue_le) : ""}"><small class="ad-note">Laissez vide pour publier tout de suite.</small></div>
          <div class="field full"><p class="ad-note" id="ttDeclaration">En publiant, vous acceptez la <a href="${LIEN_MUSIQUE}" target="_blank" rel="noopener">confirmation d'utilisation de la musique</a> de TikTok<span id="ttDeclMarque"${p.contenu_sponsorise ? "" : " hidden"}> et sa <a href="${LIEN_MARQUE}" target="_blank" rel="noopener">politique relative au contenu de marque</a></span>. Après l'envoi, TikTok peut mettre quelques minutes à traiter la vidéo avant qu'elle n'apparaisse sur le profil.</p></div>
          <p class="ea-msg" role="alert"></p>
          <div class="ad-actions"><button class="btn btn-gold" type="submit"${tiktok && tiktok.connecte ? "" : " disabled"}>${p.id ? "Valider" : "Publier ou programmer"}</button>${tiktokPrepare ? `<button class="btn btn-ghost" type="button" data-action="tiktok-fermer">Fermer</button>` : ""}</div>
        </form>
      </details>`;
  }
  function panneauTiktok() {
    if (!tiktok) setTimeout(chargerTiktok, 0);
    const avenir = tiktokPubs.filter(p => ["a_valider", "programmee", "envoi", "traitement"].includes(p.statut));
    const passees = tiktokPubs.filter(p => !avenir.includes(p)).reverse();
    const ligne = p => {
      const [lib, cl] = STATUTS_TT[p.statut] || [p.statut, "attente"];
      const actions = [
        p.statut === "a_valider" || p.statut === "programmee" || p.statut === "erreur" || p.statut === "manquee" ? `<button class="btn btn-gold btn-sm" type="button" data-action="tiktok-preparer" data-ttid="${p.id}">${p.statut === "a_valider" ? "Valider" : "Modifier"}</button>` : "",
        p.statut === "traitement" ? `<button class="btn btn-ghost btn-sm" type="button" data-action="tiktok-statut" data-ttid="${p.id}">Actualiser</button>` : "",
        ["a_valider", "programmee"].includes(p.statut) ? `<button class="btn btn-ghost btn-sm" type="button" data-action="tiktok-annuler" data-ttid="${p.id}">Annuler</button>` : ""].join("");
      return `<tr><td>${dateHeure(p.prevue_le)}</td><td><b>${esc(p.titre)}</b><small>${esc((p.legende || "").slice(0, 90))}${(p.legende || "").length > 90 ? "…" : ""}</small></td>
        <td>${p.mode === "brouillon" ? "Brouillon" : esc(CONFIDENTIALITES[p.confidentialite] || "à choisir")}</td>
        <td><span class="ad-badge ad-${cl}">${lib}</span>${p.erreur ? `<small>${esc(p.erreur)}</small>` : ""}${p.post_id ? `<small><a href="https://m.tiktok.com/v/${esc(p.post_id)}.html" target="_blank" rel="noopener">Voir sur TikTok</a></small>` : ""}<div class="ad-actions">${actions}</div></td></tr>`;
    };
    const tableau = (l, titre) => `<div class="ad-tableau" role="region" aria-label="${titre}" tabindex="0"><table>
        <thead><tr><th>Date</th><th>Vidéo</th><th>Visibilité</th><th>État</th></tr></thead><tbody>${l.map(ligne).join("")}</tbody></table></div>`;
    return `<section class="ad-bloc"><h3>Compte TikTok</h3>${compteTiktokHTML()}</section>
      <section class="ad-bloc">${formTiktok()}</section>
      <section class="ad-bloc"><h3>À venir <span class="n">${avenir.length}</span></h3>${avenir.length ? tableau(avenir, "Publications TikTok à venir") : `<p class="ea-vide">Aucune publication TikTok à venir.</p>`}
        <p class="ad-note">Les publications validées partent à leur heure, vérifiées toutes les cinq minutes. Une ligne « À valider » ne part jamais seule : ouvrez-la, choisissez qui peut la voir, puis validez.</p></section>
      <section class="ad-bloc"><h3>Historique <span class="n">${passees.length}</span></h3>${passees.length ? tableau(passees, "Publications TikTok passées") : `<p class="ea-vide">Aucune publication TikTok pour le moment.</p>`}</section>`;
  }
  const redessinerTiktok = () => { const z = $("#adPanneau"); if (z && onglet === "tiktok") z.innerHTML = panneauTiktok(); };

  /* ---------- Capacité de l'offre gratuite et sauvegardes hors de Supabase ---------- */
  // Seuils d'alerte : 80 % de la place permise ; sauvegarde de plus de 9 jours (la tâche planifiée est hebdomadaire)
  const SEUIL_CAPACITE = 80, JOURS_SAUVEGARDE = 9;
  // Unités de 1 024, comme le tableau de bord de Supabase (1 Go = 1 024 Mo)
  const octets = n => { n = Number(n) || 0; const k = 1024; return n >= k ** 3 ? `${(n / k ** 3).toFixed(2).replace(".", ",").replace(/,00$/, "")} Go` : n >= k * k ? `${Math.round(n / k / k)} Mo` : `${Math.max(1, Math.round(n / k))} Ko`; };
  const partDe = (n, max) => (max ? Math.round(Number(n) * 100 / Number(max)) : 0);
  const joursDepuis = t => Math.floor((Date.now() - new Date(t)) / 864e5);
  function alertesPilotage() {
    const l = [];
    if (capacite) {
      const ps = partDe(capacite.stockage, capacite.stockage_limite), pb = partDe(capacite.base, capacite.base_limite);
      if (ps >= SEUIL_CAPACITE) l.push(`Stockage occupé à ${ps} % (${octets(capacite.stockage)} sur ${octets(capacite.stockage_limite)})`);
      if (pb >= SEUIL_CAPACITE) l.push(`Base de données occupée à ${pb} % (${octets(capacite.base)} sur ${octets(capacite.base_limite)})`);
    }
    const s = sauvegardes[0];
    if (!s) l.push("Aucune sauvegarde hors de Supabase n'est enregistrée");
    else if (joursDepuis(s.faite_le) > JOURS_SAUVEGARDE) l.push(`Dernière sauvegarde hors de Supabase il y a ${joursDepuis(s.faite_le)} jours (le ${dateFr(String(s.faite_le).slice(0, 10))})`);
    return l;
  }
  function jauge(titre, n, max) {
    const p = partDe(n, max), cl = p >= 90 ? "rouge" : p >= SEUIL_CAPACITE ? "orange" : "vert";
    return `<div class="ad-jauge ad-jauge-${cl}"><div class="ad-jauge-tete"><b>${titre}</b><span>${octets(n)} sur ${octets(max)} · <b>${p} %</b></span></div>
        <div class="ad-jauge-barre" role="progressbar" aria-label="${titre}" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.min(100, p)}%"></span></div></div>`;
  }
  function panneauCapacite() {
    const c = capacite, s = sauvegardes[0];
    const retard = !s || joursDepuis(s.faite_le) > JOURS_SAUVEGARDE;
    const blocSauvegardes = `<section class="ad-bloc"><h3>Sauvegardes hors de Supabase</h3>
        ${s ? `<p class="${retard ? "ad-alerte" : "ad-note"}"><b>Dernière sauvegarde : le ${dateFr(String(s.faite_le).slice(0, 10))}</b>, il y a ${pluriel(joursDepuis(s.faite_le), "jour")}${s.drive ? ", déposée sur Google Drive" : ", non déposée sur Google Drive"}.${retard ? ` Au-delà de ${JOURS_SAUVEGARDE} jours, la sauvegarde hebdomadaire n'a sans doute pas tourné.` : ""}</p>`
          : `<p class="ad-alerte"><b>Aucune sauvegarde enregistrée.</b></p>`}
        ${sauvegardes.length ? `<div class="ad-tableau" role="region" aria-label="Sauvegardes" tabindex="0"><table><thead><tr><th>Date</th><th>Comptes</th><th>Contenus</th><th>Drive</th><th>Note</th></tr></thead>
          <tbody>${sauvegardes.map(x => `<tr><td>${dateHeure(x.faite_le)}</td><td>${x.comptes ?? ""}</td><td>${x.contenus ?? ""}</td><td>${x.drive ? "Oui" : "Non"}</td><td>${esc(x.note || "")}</td></tr>`).join("")}</tbody></table></div>` : ""}
        <p class="ad-note">Supabase garde ses propres sauvegardes dans le même projet : si le projet était perdu, elles le seraient aussi. La tâche planifiée « Sauvegarde hebdomadaire coursesesame » (claude.ai/code, le dimanche matin) dépose une copie dans le dossier Google Drive « Sauvegardes coursesesame (privé) » et s'inscrit ici. Elle a besoin des connecteurs Supabase et Google Drive, à ajouter dans les réglages de la tâche.</p></section>`;
    if (!c) return `<div class="ad-direct-tete"><p class="ad-direct-etat">Capacité de l'offre gratuite de Supabase.</p><button class="btn btn-ghost btn-sm" type="button" data-action="capacite-actualiser">Actualiser</button></div>
      <p class="ea-vide">Lecture de la place occupée impossible pour le moment.</p>${blocSauvegardes}`;
    const liste = (l, f) => l.length ? `<div class="ad-tableau" role="region" tabindex="0"><table><tbody>${l.map(f).join("")}</tbody></table></div>` : `<p class="ea-vide">Aucun.</p>`;
    const totalSans = (c.sans_contenu || []).reduce((t, x) => t + Number(x.octets), 0);
    return `<div class="ad-direct-tete"><p class="ad-direct-etat">Capacité de l'offre gratuite de Supabase (${pluriel(c.fichiers, "fichier")}).</p><button class="btn btn-ghost btn-sm" type="button" data-action="capacite-actualiser">Actualiser</button></div>
      <section class="ad-bloc">
        ${jauge("Stockage des fichiers", c.stockage, c.stockage_limite)}
        ${jauge("Base de données", c.base, c.base_limite)}
        <p class="ad-note">Une alerte apparaît dans « À faire aujourd'hui » à ${SEUIL_CAPACITE} %. À 100 %, Supabase bloque les nouveaux dépôts de fichiers ou les écritures. Solutions : faire le ménage des fichiers inutiles, ou passer à l'offre Pro de Supabase (25 dollars par mois), qui offre bien plus de place.</p>
      </section>
      <section class="ad-bloc"><h3>Place par dossier</h3>
        ${liste(c.dossiers || [], x => `<tr><td>${esc(x.dossier)}</td><td>${pluriel(x.n, "fichier")}</td><td><b>${octets(x.octets)}</b></td></tr>`)}</section>
      <section class="ad-bloc"><h3>Les 10 fichiers les plus lourds</h3>
        ${liste(c.gros || [], x => `<tr><td>${esc(x.nom)}</td><td><b>${octets(x.octets)}</b></td></tr>`)}</section>
      <section class="ad-bloc"><h3>Documents sans contenu associé <span class="n">${(c.sans_contenu || []).length}</span></h3>
        <p class="ad-note">Fichiers du dossier textes/ qu'aucun contenu de l'espace abonnés n'utilise : le plus souvent d'anciennes versions d'ouvrages remplacées depuis (${octets(totalSans)} en tout). Ils ne sont pas supprimés automatiquement : certains peuvent servir de pièces de travail. Demandez-nous le ménage si vous voulez libérer cette place. Les ${pluriel(c.sources ? c.sources.n : 0, "archive")} de sources des fiches (${octets(c.sources ? c.sources.octets : 0)}) sont gardées volontairement.</p>
        <details><summary>Voir la liste</summary>${liste(c.sans_contenu || [], x => `<tr><td>${esc(x.nom)}</td><td>${dateFr(String(x.cree_le).slice(0, 10))}</td><td><b>${octets(x.octets)}</b></td></tr>`)}</details></section>
      ${blocSauvegardes}`;
  }

  /* ---------- Facebook : plan de publication de la page (table facebook_publications) ---------- */
  // Les publications partent seules à leur heure (tâche planifiée toutes les cinq minutes). Ici, l'administrateur
  // les relit, corrige le texte, change la date ou annule ; une publication en échec ou manquée se reprogramme.
  // Chargées à l'ouverture de l'onglet seulement.
  const STATUTS_FB = { programmee: ["Programmée", "avenir"], en_cours: ["Envoi en cours", "avenir"], publiee: ["Publiée", "actif"], erreur: ["Erreur", "partage"], manquee: ["Manquée", "partage"], annulee: ["Annulée", "attente"] };
  let fbPubs = null, chargementFb = false, fbOuvert = null, fbHisto = 20;
  async function chargerFacebook() {
    if (chargementFb) return;
    chargementFb = true;
    const r = await client.from("facebook_publications").select("id, prevue_le, rubrique, concours, titre, message, lien, images, video, statut, fb_id, erreur, publiee_le").order("prevue_le", { ascending: true });
    chargementFb = false;
    fbPubs = r.error ? { erreur: messageErreur(r.error) } : r.data;
    redessinerFacebook();
  }
  const redessinerFacebook = () => { const z = $("#adPanneau"); if (z && onglet === "facebook" && !occupe()) { const y = scrollY; z.innerHTML = panneauFacebook(); scrollTo(0, y); } };
  const modifiableFb = p => ["programmee", "erreur", "manquee"].includes(p.statut);
  function formFacebook(p) {
    return `<form class="form ad-form" data-form="facebook" data-fbid="${p.id}" novalidate>
        <div class="field full"><label for="fbMsg${p.id}">Texte de la publication</label><textarea id="fbMsg${p.id}" name="message" rows="9" maxlength="5000" required>${esc(p.message || "")}</textarea></div>
        <div class="field"><label for="fbQuand${p.id}">Date et heure</label><input id="fbQuand${p.id}" name="quand" type="datetime-local" required value="${p.statut === "programmee" ? heureLocale(p.prevue_le) : ""}"><small class="ad-note">Heure de Côte d'Ivoire. Deux publications ne peuvent pas partir à la même minute.</small></div>
        <p class="ea-msg full" role="alert"></p>
        <div class="ad-actions full"><button class="btn btn-gold btn-sm" type="submit">${p.statut === "programmee" ? "Enregistrer" : "Reprogrammer"}</button><button class="btn btn-ghost btn-sm" type="button" data-action="fb-fermer">Fermer</button></div>
      </form>`;
  }
  function ligneFacebook(p) {
    const [lib, cl] = STATUTS_FB[p.statut] || [p.statut, "attente"];
    const media = p.video ? "vidéo" : (p.images || []).length ? pluriel(p.images.length, "image") : p.lien ? "lien" : "texte seul";
    const extrait = (p.message || "").replace(/\s+/g, " ").trim();
    const ouvert = fbOuvert === p.id;
    return `<article class="ad-ligne" data-fbid="${p.id}">
        <div class="ad-ident">
          <div class="ad-nom"><b>${esc(p.titre || "Sans titre")}</b><span class="ad-badge ad-${cl}">${lib}</span></div>
          <small>${dateHeure(p.publiee_le || p.prevue_le)}${p.rubrique ? ` · ${esc(p.rubrique)}` : ""} · ${media}${p.fb_id ? ` · <a href="https://www.facebook.com/${esc(p.fb_id)}" target="_blank" rel="noopener">Voir sur Facebook</a>` : ""}</small>
          <small class="ad-fb-extrait">${esc(extrait.slice(0, 160))}${extrait.length > 160 ? "…" : ""}</small>
          ${p.erreur ? `<small class="ad-fb-erreur">${esc(String(p.erreur).slice(0, 300))}</small>` : ""}
        </div>
        ${modifiableFb(p) ? `<div class="ad-actions">
          <button class="btn ${p.statut === "programmee" ? "btn-ghost" : "btn-gold"} btn-sm" type="button" data-action="fb-ouvrir">${p.statut === "programmee" ? "Modifier" : "Reprogrammer"}</button>
          <button class="btn btn-ghost btn-sm ad-danger" type="button" data-action="fb-annuler">Annuler</button></div>` : ""}
        <div class="ad-zone"${ouvert ? "" : " hidden"}>${ouvert ? formFacebook(p) : ""}</div>
      </article>`;
  }
  function panneauFacebook() {
    if (!fbPubs) { setTimeout(chargerFacebook, 0); return `<p class="ea-attente">Lecture du plan Facebook…</p>`; }
    if (fbPubs.erreur) return `<p class="ea-vide">${esc(fbPubs.erreur)}</p><button class="btn btn-ghost btn-sm" type="button" data-action="fb-actualiser">Réessayer</button>`;
    const avenir = fbPubs.filter(p => ["programmee", "en_cours"].includes(p.statut));
    const reprendre = fbPubs.filter(p => ["erreur", "manquee"].includes(p.statut)).reverse();
    const passees = fbPubs.filter(p => ["publiee", "annulee"].includes(p.statut)).sort((x, y) => new Date(y.publiee_le || y.prevue_le) - new Date(x.publiee_le || x.prevue_le));
    const il30 = Date.now() - 30 * 864e5, publiees30 = passees.filter(p => p.statut === "publiee" && new Date(p.publiee_le || p.prevue_le) >= il30).length;
    const dernier = avenir.length ? avenir[avenir.length - 1].prevue_le : null;
    return `<div class="ad-direct-tete"><p class="ad-direct-etat">Les publications partent seules à leur heure, vérifiées toutes les cinq minutes.</p>
        <button class="btn btn-ghost btn-sm" type="button" data-action="fb-actualiser">Actualiser</button></div>
      <div class="ad-stats ad-stats-3">
        <div><b>${avenir.length}</b><span>À venir${dernier ? `, jusqu'au ${dateFr(String(dernier).slice(0, 10))}` : ""}</span></div>
        <div><b>${publiees30}</b><span>Publiées ces 30 derniers jours</span></div>
        <div><b>${reprendre.length}</b><span>En échec ou manquées</span></div>
      </div>
      ${reprendre.length ? `<section class="ad-bloc"><h3>À reprendre <span class="n">${reprendre.length}</span></h3>
        <p class="ad-note">Ces publications ne sont pas parties. Reprogrammez-les à une nouvelle date, ou annulez-les.</p>
        <div class="ad-liste">${reprendre.map(ligneFacebook).join("")}</div></section>` : ""}
      <section class="ad-bloc"><h3>À venir <span class="n">${avenir.length}</span></h3>
        ${avenir.length ? `<div class="ad-liste">${avenir.map(ligneFacebook).join("")}</div>` : `<p class="ea-vide">Aucune publication Facebook programmée. Le plan est à prolonger.</p>`}
        <p class="ad-note">Les nouvelles publications sont préparées avec nous, puis ajoutées au plan après votre accord. Une modification ou une annulation est inscrite au journal.</p></section>
      <section class="ad-bloc"><h3>Historique <span class="n">${passees.length}</span></h3>
        ${passees.length ? `<div class="ad-liste">${passees.slice(0, fbHisto).map(ligneFacebook).join("")}</div>
          ${passees.length > fbHisto ? `<div class="ad-plus"><button class="btn btn-ghost btn-sm" type="button" data-action="fb-histo">Afficher 20 de plus</button></div>` : ""}` : `<p class="ea-vide">Aucune publication passée.</p>`}</section>`;
  }
  async function actionFacebook(act, b) {
    if (act === "fb-actualiser") { fbPubs = null; fbOuvert = null; const z = $("#adPanneau"); if (z) z.innerHTML = panneauFacebook(); return; }
    if (act === "fb-histo") { fbHisto += 20; redessinerFacebook(); return; }
    if (act === "fb-fermer") { fbOuvert = null; const z = b.closest(".ad-zone"); if (z) { z.hidden = true; z.innerHTML = ""; } return; }
    const id = Number(b.closest("[data-fbid]").dataset.fbid), p = (fbPubs || []).find(x => x.id === id);
    if (!p) return;
    if (act === "fb-ouvrir") {
      fbOuvert = id;
      $$(".ad-zone", $("#adPanneau")).forEach(z => { if (z.closest("[data-fbid]")) { z.hidden = true; z.innerHTML = ""; } });
      const z = $(".ad-zone", b.closest(".ad-ligne")); z.innerHTML = formFacebook(p); z.hidden = false;
      const t = $("textarea", z); if (t) t.focus();
      return;
    }
    if (act === "fb-annuler") {
      if (!confirm(`Annuler la publication « ${p.titre || "sans titre"} » prévue le ${dateHeure(p.prevue_le)} ? Elle ne partira pas.`)) return;
      b.disabled = true;
      const { error } = await client.rpc("admin_facebook_annuler", { p_id: id });
      if (error) { b.disabled = false; toast(messageErreur(error)); return; }
      fbOuvert = null; fbPubs = null; await chargerFacebook(); toast("Publication annulée."); chargerAbonnes().then(() => { const m = $(".ad-afaire"); if (m) m.outerHTML = aFaireHTML(); }).catch(() => {});
    }
  }
  async function soumettreFacebook(f, msg, bouton) {
    const id = Number(f.dataset.fbid), message = f.elements.message.value.trim(), quand = f.elements.quand.value;
    if (!message) { msg.textContent = "Le texte est vide."; return; }
    if (!quand) { msg.textContent = "Choisissez la date et l'heure."; return; }
    const date = new Date(quand);
    if (isNaN(date) || date.getTime() < Date.now() + 5 * 60 * 1000) { msg.textContent = "Choisissez une date et une heure à venir (au moins cinq minutes)."; return; }
    bouton.disabled = true;
    const { error } = await client.rpc("admin_facebook_modifier", { p_id: id, p_message: message, p_prevue_le: date.toISOString() });
    bouton.disabled = false;
    if (error) { msg.textContent = messageErreur(error); return; }
    fbOuvert = null; fbPubs = null; await chargerFacebook(); toast("Publication enregistrée.");
    chargerAbonnes().then(() => { const m = $(".ad-afaire"); if (m) m.outerHTML = aFaireHTML(); }).catch(() => {});
  }
  async function actionTiktok(act, b) {
    const id = Number(b.dataset.ttid), p = tiktokPubs.find(x => x.id === id);
    if (act === "tiktok-actualiser") { tiktok = null; await chargerTiktok(); redessinerTiktok(); return; }
    if (act === "tiktok-connecter") {
      b.disabled = true;
      const { data, error } = await client.functions.invoke("tiktok", { body: { action: "autoriser" } });
      b.disabled = false;
      if (error) return toast(await erreurFonction(error));
      location.href = data.url;
      return;
    }
    if (act === "tiktok-deconnecter") {
      if (!confirm("Déconnecter le compte TikTok ? Les publications programmées ne partiront plus jusqu'à la prochaine connexion.")) return;
      const { error } = await client.functions.invoke("tiktok", { body: { action: "deconnecter" } });
      if (error) return toast(await erreurFonction(error));
      tiktok = null; await chargerTiktok(); redessinerTiktok(); toast("Compte TikTok déconnecté.");
      return;
    }
    if (act === "tiktok-fermer") { tiktokPrepare = null; redessinerTiktok(); return; }
    if (act === "tiktok-preparer" && p) {
      tiktokPrepare = { ...p, confidentialite: p.statut === "a_valider" ? null : p.confidentialite };
      redessinerTiktok();
      const f = $("#adTtForm"); if (f) f.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (act === "tiktok-annuler" && p) {
      if (!confirm(`Annuler la publication « ${p.titre} » ?`)) return;
      const { error } = await client.from("tiktok_publications").update({ statut: "annulee" }).eq("id", id).in("statut", ["a_valider", "programmee"]);
      if (error) return toast(messageErreur(error));
      await chargerTiktok(); redessinerTiktok(); toast("Publication annulée.");
      return;
    }
    if (act === "tiktok-statut" && p) {
      b.disabled = true;
      const { error } = await client.functions.invoke("tiktok", { body: { action: "statut", id } });
      b.disabled = false;
      if (error) toast(await erreurFonction(error));
      await chargerTiktok(); redessinerTiktok();
    }
  }
  async function soumettreTiktok(f, msg, bouton) {
    const el = f.elements, source = el.source.value, v = videoTT(source);
    const mode = (f.querySelector("input[name=mode]:checked") || {}).value || "direct";
    const conf = el.confidentialite.value, sponsor = el.commercial.checked && el.contenu_sponsorise.checked;
    const marque = el.commercial.checked && el.marque_propre.checked;
    if (!v) { msg.textContent = "Choisissez une vidéo."; return; }
    if (mode === "direct" && !conf) { msg.textContent = "Choisissez qui peut voir la vidéo."; return; }
    if (el.commercial.checked && !sponsor && !marque) { msg.textContent = "Précisez s'il s'agit de votre marque ou d'un contenu de marque, ou décochez « Contenu commercial »."; return; }
    if (sponsor && conf === "SELF_ONLY") { msg.textContent = "Un contenu de marque ne peut pas être publié en « Moi seulement »."; return; }
    const quand = el.quand.value ? new Date(el.quand.value) : new Date();
    if (el.quand.value && quand.getTime() < Date.now() - 60000) { msg.textContent = "La date choisie est passée."; return; }
    const ligne = {
      titre: v.titre, source, legende: el.legende.value.trim(), mode, confidentialite: mode === "direct" ? conf : null,
      commentaires: !!el.commentaires.checked, duo: !!el.duo.checked, collage: !!el.collage.checked,
      marque_propre: marque, contenu_sponsorise: sponsor, prevue_le: quand.toISOString(),
      statut: "programmee", valide_le: new Date().toISOString(), valide_par: moi.id, erreur: null
    };
    bouton.disabled = true;
    const id = Number(el.id.value);
    const r = id ? await client.from("tiktok_publications").update(ligne).eq("id", id).select("id").single()
      : await client.from("tiktok_publications").insert(ligne).select("id").single();
    if (r.error) { bouton.disabled = false; msg.textContent = messageErreur(r.error); return; }
    let message = `Publication programmée le ${dateHeure(ligne.prevue_le)}.`;
    if (!el.quand.value) {
      msg.textContent = "Envoi de la vidéo à TikTok…";
      const { data, error } = await client.functions.invoke("tiktok", { body: { action: "publier", id: r.data.id } });
      const pub = data && data.publication;
      message = error ? await erreurFonction(error) : pub && pub.statut === "erreur" ? `TikTok a refusé l'envoi : ${pub.erreur}` : "Vidéo envoyée : TikTok la traite, l'état se met à jour dans quelques minutes.";
    }
    bouton.disabled = false;
    tiktokPrepare = null;
    await chargerTiktok(); redessinerTiktok(); toast(message);
  }
  // Formulaire TikTok : aperçu de la vidéo choisie, options du contenu commercial, déclaration à jour
  function majFormTiktok(f, cible) {
    const el = f.elements;
    if (cible.name === "source") {
      const v = videoTT(cible.value), cr = (tiktok && tiktok.createur) || {};
      $("#ttVideoNote").textContent = (v ? v.desc || "" : "") + (cr.max_video_post_duration_sec ? ` Durée maximale permise par TikTok pour ce compte : ${Number(cr.max_video_post_duration_sec)} secondes.` : "");
      $("#ttApercu").innerHTML = v && !v.abonnes ? `<video src="${esc(ROOT + v.source)}" controls preload="metadata" playsinline width="180"></video>` : v ? `<p class="ad-note">Vidéo réservée aux abonnés : elle deviendra visible sur TikTok selon la confidentialité choisie.</p>` : "";
    }
    if (cible.name === "commercial") {
      $("#ttCommercialOptions").hidden = !cible.checked;
      if (!cible.checked) { el.marque_propre.checked = false; el.contenu_sponsorise.checked = false; }
    }
    const sponsor = el.commercial.checked && el.contenu_sponsorise.checked;
    $("#ttDeclMarque").hidden = !sponsor;
    const prive = [...el.confidentialite.options].find(o => o.value === "SELF_ONLY");
    if (prive) { prive.disabled = sponsor; if (sponsor && el.confidentialite.value === "SELF_ONLY") el.confidentialite.value = ""; }
  }

  /* ---------- Agent de révision : réglages, méthode, coûts ---------- */
  // La méthode (consignes) est rangée dans la base, réservée à l'administrateur, et jamais dans le dépôt public.
  // La clé de l'API Anthropic est un secret de la fonction Supabase « agent-revision » (ANTHROPIC_API_KEY).
  const CONSIGNES = [["commun", "Consignes communes (sources, références vérifiées, style, correction)"], ["cas_pratique", "Cas pratique"], ["dissertation", "Dissertation juridique"], ["commentaire", "Commentaire d'article"]];
  const MODELES = [["claude-sonnet-5-5", "Sonnet 5.5 (recommandé)"], ["claude-opus-5-5", "Opus 5.5 (plus fin, plus cher)"], ["claude-haiku-5-5", "Haiku 5.5 (économique)"]];
  const EXERCICES_AGENT = { cas_pratique: "Cas pratique", dissertation: "Dissertation", commentaire: "Commentaire d'article" };
  const auteurDemande = uid => uid === (moi && moi.id) ? "Vous" : nomAbonne(uid);
  /* ---------- Téléchargements et lectures des abonnés ---------- */
  // Pages réservées au téléchargement (60 derniers jours) et pages lues à l'écran (30 derniers jours), par abonné
  const plages = l => { const r = []; for (const n of [...l].sort((a, b) => a - b)) { const d = r[r.length - 1]; if (d && n === d[1] + 1) d[1] = n; else r.push([n, n]); } return r.map(([a, b]) => a === b ? a : `${a}-${b}`).join(", "); };
  const nomDe = uid => { const a = abonnes.find(x => x.user_id === uid); return a ? `${a.prenom} ${a.nom}` : "Compte supprimé"; };
  function tablesTelechargements() {
    const q = sansAccents(rechercheT).trim();
    const depuis30j = Date.now() - 30 * 864e5, jour = auj();
    const parAbonne = new Map();
    const ligne = uid => { if (!parAbonne.has(uid)) parAbonne.set(uid, { uid, tele30: 0, tele60: 0, dernier: null, luesJour: 0, lues30: 0 }); return parAbonne.get(uid); };
    telechargements.forEach(t => { const x = ligne(t.user_id); x.tele60 += t.nb; if (new Date(t.cree_le) >= depuis30j) x.tele30 += t.nb; if (!x.dernier || t.cree_le > x.dernier) x.dernier = t.cree_le; });
    pagesLues.forEach(l => { const x = ligne(l.user_id); x.lues30 += Number(l.pages); if (l.jour === jour) x.luesJour += Number(l.pages); });
    const garde = uid => !q || sansAccents(`${nomDe(uid)} ${(abonnes.find(x => x.user_id === uid) || {}).telephone || ""}`).includes(q);
    const resume = [...parAbonne.values()].filter(x => garde(x.uid)).sort((a, b) => b.tele30 - a.tele30 || b.luesJour - a.luesJour || b.lues30 - a.lues30);
    const liste = telechargements.filter(t => garde(t.user_id) || sansAccents(t.titre).includes(q));
    const quota = limitesTele ? limitesTele.quota : 0;
    return `<section class="ad-bloc"><h3>Par abonné <span class="n">${resume.length}</span></h3>
        ${resume.length ? `<div class="ad-tableau" role="region" aria-label="Téléchargements et lectures par abonné" tabindex="0"><table>
          <thead><tr><th>Abonné</th><th>Téléchargées, 30 jours</th><th>Lues aujourd'hui</th><th>Lues, 30 jours</th><th>Dernier téléchargement</th></tr></thead>
          <tbody>${resume.map(x => `<tr><td>${esc(nomDe(x.uid))}</td><td>${x.tele30}${quota ? ` / ${quota}` : ""}${quota && x.tele30 >= quota * 0.8 ? ` <span class="ad-badge ad-partage">Limite proche</span>` : ""}</td><td>${x.luesJour} / 300${x.luesJour >= 240 ? ` <span class="ad-badge ad-partage">Limite proche</span>` : ""}</td><td>${x.lues30}</td><td>${x.dernier ? dateHeure(x.dernier) : ""}</td></tr>`).join("")}</tbody>
        </table></div>` : `<p class="ea-vide">${q ? "Aucun abonné ne correspond." : "Aucune page lue ni téléchargée pour le moment."}</p>`}
      </section>
      <section class="ad-bloc"><h3>Téléchargements des 60 derniers jours <span class="n">${liste.length}</span></h3>
        ${liste.length ? `<div class="ad-tableau" role="region" aria-label="Téléchargements" tabindex="0"><table>
          <thead><tr><th>Date</th><th>Abonné</th><th>Document</th><th>Pages</th><th>Nombre</th><th>Réf.</th></tr></thead>
          <tbody>${liste.map(t => `<tr><td>${dateHeure(t.cree_le)}</td><td>${esc(`${t.prenom || ""} ${t.nom || ""}`.trim() || nomDe(t.user_id))}${t.telephone ? `<small> · ${esc(t.telephone)}</small>` : ""}</td><td>${esc(t.titre)}</td><td>${esc(plages(t.pages))}</td><td>${t.nb}</td><td>${t.id}</td></tr>`).join("")}</tbody>
        </table></div>` : `<p class="ea-vide">${q ? "Aucun téléchargement ne correspond." : "Aucun téléchargement pour le moment."}</p>`}
      </section>`;
  }
  function panneauTelechargements() {
    const depuis30j = Date.now() - 30 * 864e5, jour = auj();
    const tele30 = telechargements.filter(t => new Date(t.cree_le) >= depuis30j);
    return `<div class="ad-stats"><div><b>${tele30.reduce((s, t) => s + t.nb, 0)}</b><span>Pages téléchargées en 30 jours</span></div>
        <div><b>${new Set(tele30.map(t => t.user_id)).size}</b><span>Abonnés ayant téléchargé en 30 jours</span></div>
        <div><b>${pagesLues.filter(l => l.jour === jour).reduce((s, l) => s + Number(l.pages), 0)}</b><span>Pages lues aujourd'hui</span></div>
        <div><b>${limitesTele ? limitesTele.quota : "?"}</b><span>Limite par abonné sur 30 jours (5 par ouvrage)</span></div></div>
      <p class="ad-note">Chaque page lue ou téléchargée porte, fondus dans l'image, le nom, le téléphone et l'e-mail de l'abonné ; les pages téléchargées portent aussi la référence ci-dessous. Une page trouvée en dehors de l'espace permet ainsi de retrouver le compte et le téléchargement d'origine.</p>
      <div class="ad-outils ad-outils-c"><label class="search"><span class="sr-only">Rechercher</span>${icone("i-search")}<input type="search" id="adRechercheT" placeholder="Rechercher un abonné, un numéro ou un document" value="${esc(rechercheT)}" autocomplete="off"></label></div>
      <div id="adTablesT">${tablesTelechargements()}</div>`;
  }

  /* ---------- E-mails aux abonnés (Brevo) ---------- */
  // Trois e-mails automatiques, préparés par la base et envoyés par la fonction « emails » toutes les 15 minutes
  const TYPES_EMAIL = { bienvenue: "Bienvenue", rappel_fin: "Rappel de fin", inactif: "Relance d'inactivité", campagne: "Annonce (campagne)", nouveautes: "Nouveautés", essai: "Essai" };
  async function verifierBrevo() {
    const { data, error } = await client.functions.invoke("emails", { body: { action: "etat" } });
    etatBrevo = error ? { erreur: await erreurFonction(error) } : data;
    const el = $("#adEtatBrevo");
    if (el) el.innerHTML = etatBrevoHTML();
  }
  const etatBrevoHTML = () => !etatBrevo ? "Vérification de la clé Brevo…"
    : etatBrevo.erreur ? esc(etatBrevo.erreur)
    : etatBrevo.cle ? `<span class="ad-badge ad-actif">Clé Brevo enregistrée</span>` : `<span class="ad-badge ad-attente">Clé Brevo absente</span> À enregistrer dans Supabase, Edge Functions, Secrets, sous le nom BREVO_API_KEY.`;
  function panneauEmails() {
    if (!emailsReglages) return `<p class="ea-vide">Les e-mails ne sont pas encore installés dans la base.</p>`;
    if (!etatBrevo) setTimeout(verifierBrevo, 0);
    const il30j = Date.now() - 30 * 864e5;
    const recents = emailsEnvoyes.filter(e => new Date(e.cree_le) >= il30j);
    const compte = t => recents.filter(e => e.type === t && e.statut === "envoye").length;
    const erreurs = recents.filter(e => e.statut === "erreur").length;
    return `<section class="ad-bloc">
        <h3>Envoi des e-mails <span class="ad-badge ${emailsReglages.actif ? "ad-actif" : "ad-attente"}">${emailsReglages.actif ? "Ouvert" : "Fermé"}</span></h3>
        <p id="adEtatBrevo">${etatBrevoHTML()}</p>
        <div class="ad-outils-ligne">
          <button class="btn ${emailsReglages.actif ? "btn-ghost" : "btn-navy"} btn-sm" type="button" data-action="emails-basculer">${emailsReglages.actif ? "Fermer l'envoi" : "Ouvrir l'envoi"}</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="emails-essai">M'envoyer un e-mail d'essai</button>
        </div>
        <p class="ad-note">Expéditeur infos@coursesesame.com, par Brevo. Quatre e-mails partent seuls, au plus tard 15 minutes après l'événement. La bienvenue, au premier abonnement d'un compte. Le rappel, 7 jours puis 3 jours avant la fin d'un abonnement qui n'a pas été prolongé. La relance d'inactivité, entre 9 h et 20 h, à l'abonné en cours qui n'est pas passé dans l'espace depuis 5 jours (une fois par semaine au plus, jamais un jour d'annonce des nouveautés, ni dans les 3 derniers jours). L'annonce des nouveautés, le jeudi à partir de 9 h, qui regroupe les mises en ligne de la semaine, aux abonnés en cours qui ne l'ont pas refusée. Chaque annonce contient un lien de désinscription ; l'abonné peut aussi changer son choix dans « Mon compte ».</p>
      </section>
      <div class="ad-stats"><div><b>${compte("bienvenue")}</b><span>Bienvenues, 30 jours</span></div><div><b>${compte("rappel_fin")}</b><span>Rappels, 30 jours</span></div><div><b>${compte("inactif")}</b><span>Relances, 30 jours</span></div>
        <div><b>${compte("nouveautes")}</b><span>Annonces, 30 jours</span></div><div><b>${erreurs}</b><span>Erreurs, 30 jours</span></div></div>
      <section class="ad-bloc"><h3>Derniers envois <span class="n">${emailsEnvoyes.length}</span></h3>
        ${emailsEnvoyes.length ? `<div class="ad-tableau" role="region" aria-label="Derniers e-mails" tabindex="0"><table>
          <thead><tr><th>Date</th><th>Abonné</th><th>E-mail</th><th>État</th></tr></thead>
          <tbody>${emailsEnvoyes.map(e => `<tr><td>${dateHeure(e.cree_le)}</td><td>${esc(e.user_id ? nomDe(e.user_id) : "")}</td><td>${esc(TYPES_EMAIL[e.type] || e.type)}</td><td>${e.statut === "envoye" ? "Envoyé" : e.statut === "erreur" ? `<span class="ad-badge ad-partage">Erreur</span> <small>${esc(e.erreur || "")}</small>` : "En cours"}</td></tr>`).join("")}</tbody>
        </table></div>` : `<p class="ea-vide">Aucun e-mail envoyé pour le moment.</p>`}
      </section>`;
  }

  function panneauAgent() {
    if (!agentReglages) return `<p class="ea-vide">L'agent de révision n'est pas encore installé dans la base.</p>`;
    const r = agentReglages, debutMois = auj().slice(0, 8) + "01";
    const mois = agentEchanges.filter(e => e.cree_le.slice(0, 10) >= debutMois);
    const faits = mois.filter(e => e.statut === "termine");
    const cout = mois.reduce((t, e) => t + Number(e.cout_fcfa || 0), 0);
    const usagers = new Set(faits.map(e => e.user_id)).size;
    const notes = faits.filter(e => e.note != null);
    const consignesPretes = CONSIGNES.every(([k]) => agentConsignes.has(k));
    return `${r.actif ? "" : `<div class="ad-alerte"><b>L'agent est fermé aux abonnés.</b> Vous pouvez le tester depuis l'espace abonnés. Ouvrez-le ci-dessous quand vous êtes satisfait.</div>`}
      ${consignesPretes ? "" : `<div class="ad-alerte"><b>Méthode incomplète.</b> Les quatre consignes doivent être enregistrées pour que l'agent réponde.</div>`}
      <div class="ad-stats ad-stats-5">
        <div><b>${faits.length}</b><span>Demandes ce mois-ci</span></div>
        <div><b>${usagers}</b><span>Abonnés utilisateurs</span></div>
        <div><b>${fcfa(cout)}</b><span>Coût estimé ce mois-ci (plafond ${fcfa(r.plafond_mois_fcfa)})</span></div>
        <div><b>${faits.length ? fcfa(cout / faits.length) : "pas encore"}</b><span>Coût moyen d'une demande</span></div>
        <div><b>${notes.length ? (notes.reduce((t, e) => t + Number(e.note), 0) / notes.length).toFixed(1).replace(".", ",") + "/20" : "pas encore"}</b><span>Note moyenne des copies corrigées</span></div>
      </div>
      <details class="ad-ajout">
        <summary>Réglages de l'agent</summary>
        <form class="form ad-form" id="adAgentReglages" novalidate>
          <label class="ea-accord full"><input type="checkbox" name="actif"${r.actif ? " checked" : ""}><span>Ouvrir l'agent aux abonnés VIP</span></label>
          <div class="field"><label for="agModele">Modèle</label><select id="agModele" name="modele">${MODELES.map(([v, l]) => `<option value="${v}"${r.modele === v ? " selected" : ""}>${l}</option>`).join("")}${MODELES.some(([v]) => v === r.modele) ? "" : `<option value="${esc(r.modele)}" selected>${esc(r.modele)}</option>`}</select></div>
          <div class="field"><label for="agJour">Demandes par jour et par abonné</label><input id="agJour" name="quota_jour" type="number" min="0" max="100" value="${r.quota_jour}"></div>
          <div class="field"><label for="agMois">Demandes par mois et par abonné</label><input id="agMois" name="quota_mois" type="number" min="0" max="1000" value="${r.quota_mois}"></div>
          <div class="field"><label for="agPlafond">Plafond de dépense du mois (FCFA)</label><input id="agPlafond" name="plafond_mois_fcfa" type="number" min="0" step="1000" value="${r.plafond_mois_fcfa}"><small class="ad-note">Au-delà, l'agent s'arrête pour les abonnés jusqu'au mois suivant. Fixez aussi une limite dans la console Anthropic.</small></div>
          <div class="field"><label for="agEntree">Prix des jetons lus ($ par million)</label><input id="agEntree" name="prix_entree_usd" type="number" min="0" step="0.01" value="${r.prix_entree_usd}"></div>
          <div class="field"><label for="agSortie">Prix des jetons écrits ($ par million)</label><input id="agSortie" name="prix_sortie_usd" type="number" min="0" step="0.01" value="${r.prix_sortie_usd}"></div>
          <div class="field"><label for="agCache">Prix des jetons en cache ($ par million)</label><input id="agCache" name="prix_cache_usd" type="number" min="0" step="0.01" value="${r.prix_cache_usd}"></div>
          <div class="field"><label for="agTaux">Cours du dollar (FCFA)</label><input id="agTaux" name="taux_fcfa" type="number" min="1" step="1" value="${r.taux_fcfa}"></div>
          <p class="ea-msg full" role="alert"></p>
          <button class="btn btn-gold" type="submit">Enregistrer les réglages</button>
        </form>
      </details>
      ${CONSIGNES.map(([k, l]) => { const c = agentConsignes.get(k); return `<details class="ad-ajout">
        <summary>Méthode, ${l}${c ? ` <small>(${pluriel(c.texte.split(/\s+/).length, "mot")}, modifiée le ${dateFr(c.maj_le)})</small>` : " <small>(à enregistrer)</small>"}</summary>
        <form class="form ad-form" data-form="consigne" data-cle="${k}" novalidate>
          <div class="field full"><label for="agC-${k}">Texte lu par l'agent avant chaque réponse</label><textarea id="agC-${k}" name="texte" rows="18" maxlength="200000">${esc(c ? c.texte : "")}</textarea></div>
          <p class="ea-msg full" role="alert"></p>
          <button class="btn btn-gold" type="submit">Enregistrer</button>
        </form>
      </details>`; }).join("")}
      <div class="ad-bloc"><h3>Dernières demandes</h3>
      ${agentEchanges.length ? `<div class="ad-tableau" role="region" aria-label="Demandes à l'agent" tabindex="0"><table>
        <thead><tr><th>Quand</th><th>Abonné</th><th>Exercice</th><th>Note</th><th>Coût</th><th></th></tr></thead>
        <tbody>${agentEchanges.slice(0, 100).map(e => `<tr><td>${dateHeure(e.cree_le)}</td><td>${esc(auteurDemande(e.user_id))}</td><td>${EXERCICES_AGENT[e.exercice] || e.exercice}, ${e.mode === "correction" ? "correction" : "rédaction"}${e.statut === "erreur" ? " · échec" : e.statut === "en_cours" ? " · en cours" : ""}</td><td>${e.note != null ? String(e.note).replace(".", ",") + "/20" : ""}</td><td>${e.cout_fcfa != null ? fcfa(e.cout_fcfa) : ""}</td><td>${e.statut === "termine" ? `<button class="btn btn-ghost btn-sm" type="button" data-action="agent-voir" data-eid="${e.id}">Voir</button>` : ""}</td></tr>`).join("")}</tbody>
      </table></div>` : `<p class="ea-vide">Aucune demande pour le moment.</p>`}
      <p class="ad-note">Coûts estimés d'après les jetons comptés par Anthropic et les tarifs ci-dessus. La facture réelle est dans la console Anthropic.</p></div>`;
  }
  async function voirEchange(id) {
    const { data, error } = await client.from("agent_echanges").select("*").eq("id", id).maybeSingle();
    if (error || !data) { toast(messageErreur(error || new Error("Demande introuvable"))); return; }
    const texte = `**Demande de ${auteurDemande(data.user_id)}, ${dateHeure(data.cree_le)}**\n\n## Sujet\n\n${data.sujet}${data.copie ? `\n\n## Copie de l'abonné\n\n${data.copie}` : ""}\n\n## Réponse de l'agent${data.note != null ? ` (note indicative ${String(data.note).replace(".", ",")}/20)` : ""}\n\n${data.reponse || ""}`;
    ouvrirContenu({ type: "texte", titre: `${EXERCICES_AGENT[data.exercice] || "Exercice"}, ${data.mode === "correction" ? "correction" : "rédaction"}`, texte }, "Administration");
  }

  /* ---------- Suivi en direct ---------- */
  // Changements des abonnements, suspensions et comptes reçus en direct (Supabase Realtime, réservé à
  // l'administrateur par les règles d'accès) ; actualisation de secours toutes les 30 secondes, qui sert aussi
  // à la liste des abonnés en ligne.
  // Si un formulaire est ouvert ou un champ en cours de saisie, la page ne se redessine pas : un bouton
  // « Nouveautés : afficher » apparaît à la place.
  const occupe = () => telechargement || !!racine.querySelector(".ad-zone:not([hidden]) form, .ad-ajout[open], .ad-securite-ouverte") ||
    (document.activeElement && racine.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
  async function actualiserEnDirect() {
    if (!moi || document.hidden) return;
    if (occupe()) { majEnAttente = true; majIndicateur(); return; }
    try { await (Date.now() - derniereMajComplete > DELAI_COMPLET ? toutCharger() : chargerAbonnes()); } catch (e) { return; }
    const y = scrollY;
    afficher();
    scrollTo(0, y);
  }
  const signal = () => { clearTimeout(attenteSignal); attenteSignal = setTimeout(actualiserEnDirect, 800); };
  function brancherDirect() {
    if (!minuterieDirect) minuterieDirect = setInterval(actualiserEnDirect, 30000);
    if (!minuterieVisites) minuterieVisites = setInterval(rafraichirVisites, 15000);
    if (canal || typeof client.channel !== "function") return;
    canal = client.channel("admin-direct")
      .on("postgres_changes", { event: "*", schema: "public", table: "abonnements" }, signal)
      .on("postgres_changes", { event: "*", schema: "public", table: "suspensions" }, signal)
      .on("postgres_changes", { event: "*", schema: "public", table: "profils" }, signal)
      .on("postgres_changes", { event: "*", schema: "public", table: "demandes_activation" }, signal)
      .subscribe(etat => { enDirect = etat === "SUBSCRIBED"; majIndicateur(); });
  }
  function debrancherDirect() {
    clearInterval(minuterieDirect); minuterieDirect = null;
    clearInterval(minuterieVisites); minuterieVisites = null;
    if (canal) { client.removeChannel(canal); canal = null; }
    enDirect = false;
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && moi) actualiserEnDirect(); });

  /* ---------- Actions ---------- */
  async function recharger(messageOk) {
    try { await toutCharger(); } catch (e) { toast(messageErreur(e)); }
    const y = scrollY;
    afficher();
    scrollTo(0, y);
    if (messageOk) toast(messageOk);
  }
  const zoneDe = el => $(".ad-zone", el.closest(".ad-ligne"));
  function basculerZone(el, html) {
    const z = zoneDe(el);
    const ouvert = !z.hidden && z.dataset.contenu === html.slice(0, 40);
    z.innerHTML = ouvert ? "" : html;
    z.dataset.contenu = ouvert ? "" : html.slice(0, 40);
    z.hidden = ouvert;
    return z;
  }

  racine.addEventListener("click", async e => {
    const lienRelance = e.target.closest("a[data-relance]");
    if (lienRelance) { marquerRelance(lienRelance.dataset.relance); setTimeout(() => { if (onglet === "relances" && !occupe()) redessiner(); }, 600); return; }
    const fc = e.target.closest("[data-copie-fichier]");
    if (fc) {
      // Fenêtre ouverte tout de suite (sinon bloquée sur téléphone), adresse signée ensuite
      const w = window.open("", "_blank");
      const { data, error } = await client.storage.from("exclusif").createSignedUrl(fc.dataset.copieFichier, 600);
      if (error) { if (w) w.close(); toast(messageErreur(error)); return; }
      if (w) { w.opener = null; w.location = data.signedUrl; } else location.href = data.signedUrl;
      return;
    }
    const b = e.target.closest("button[data-action], button[data-caction], button[data-kaction], button[data-onglet], button[data-groupe], button[data-aller], button[data-filtre], button[data-filtrec], button[data-filtrev], button[data-periodev]");
    if (!b) return;
    if (b.dataset.onglet) { onglet = b.dataset.onglet; afficher(); return; }
    if (b.dataset.groupe) { onglet = GROUPES().find(g => g[0] === b.dataset.groupe)[2][0][0]; afficher(); return; }
    if (b.dataset.aller) {
      const [o, f] = b.dataset.aller.split(":");
      onglet = o; if (f) filtre = f;
      afficher();
      const p = $("#adPanneau"); if (p) p.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (b.dataset.filtre) { filtre = b.dataset.filtre; $("#adPanneau").innerHTML = panneauAbonnes(); return; }
    if (b.dataset.filtrec) { filtreC = b.dataset.filtrec; limiteC = PAS_C; $("#adZoneC").innerHTML = zoneContenus(); return; }
    if (b.dataset.filtrev) { filtreV = b.dataset.filtrev; $("#adPanneau").innerHTML = panneauVisites(); return; }
    if (b.dataset.periodev) { periodeVentes = Number(b.dataset.periodev); entonnoir = null; $("#adPanneau").innerHTML = panneauVentes(); return; }
    const act = b.dataset.action;
    if (act && act.startsWith("tiktok-")) { await actionTiktok(act, b); return; }
    if (act && act.startsWith("fb-")) { await actionFacebook(act, b); return; }
    if (act === "capacite-actualiser") {
      b.disabled = true;
      const [cap, sv] = await Promise.all([client.rpc("admin_capacite"), client.from("sauvegardes").select("*").order("faite_le", { ascending: false }).limit(12)]);
      if (cap.error) toast(messageErreur(cap.error)); else capacite = cap.data;
      if (!sv.error) sauvegardes = sv.data || [];
      redessiner(); return;
    }
    if (act === "contenus-plus" || act === "contenus-tout") { limiteC = act === "contenus-tout" ? Infinity : limiteC + PAS_C; $("#adListeC").innerHTML = listeContenus(); return; }
    if (act === "suppression-executer") {
      const uid = b.dataset.uid, a = abonnes.find(y => y.user_id === uid);
      if (!confirm(`Supprimer définitivement le compte${a ? ` de ${a.prenom} ${a.nom}` : ""}, à sa demande ?\n\nLe compte, le profil, les lectures, la progression et les copies du mois sont effacés. Les paiements sont gardés pour la comptabilité, sans nom. Cette action est irréversible.`)) return;
      b.disabled = true;
      // Fichiers des copies du mois (dossier copies/<abonné>/), effacés par l'interface de stockage avant le compte
      try {
        const { data: f } = await client.storage.from("exclusif").list(`copies/${uid}`, { limit: 1000 });
        if (f && f.length) await client.storage.from("exclusif").remove(f.map(x => `copies/${uid}/${x.name}`));
      } catch (e) { /* aucun fichier */ }
      const { error } = await client.rpc("admin_supprimer_compte_demande", { p_user: uid });
      b.disabled = false;
      if (error) return toast(messageErreur(error));
      recharger("Compte supprimé à la demande de l'abonné.");
      return;
    }
    if (act === "sortir") { debrancherDirect(); await client.auth.signOut(); connexion(); return; }
    if (act === "masquer-retour") { retourAFaire = ""; redessiner(); return; }
    if (act === "essai-basculer" || act === "essai-terminer") {
      const fermer = act === "essai-basculer" && essai.actif, terminer = act === "essai-terminer";
      const n = Number(essai.en_cours) || 0;
      const question = terminer ? `Arrêter ${n > 1 ? `les ${n} essais gratuits en cours` : "l'essai gratuit en cours"} ? L'accès de ${n > 1 ? "ces inscrits" : "cet inscrit"} se ferme tout de suite.`
        : fermer ? "Mettre fin à l'essai gratuit ? Les nouveaux inscrits ne pourront plus l'ouvrir et son annonce sera retirée du site. Les essais déjà ouverts iront à leur terme."
        : "Proposer de nouveau l'essai gratuit aux nouveaux inscrits ? Son annonce reviendra sur le site.";
      if (!confirm(question)) return;
      const { data, error } = await client.rpc("admin_regler_essai", { p_actif: terminer ? essai.actif : !essai.actif, p_terminer: terminer });
      if (error) return toast(messageErreur(error));
      // L'annonce du site suit le réglage : ce navigateur relit l'état tout de suite
      try { localStorage.removeItem("sesame-essai"); } catch (e) { /* stockage indisponible */ }
      await recharger(terminer ? `${Number(data) || 0} essai${Number(data) > 1 ? "s" : ""} arrêté${Number(data) > 1 ? "s" : ""}.` : fermer ? "L'essai gratuit est arrêté." : "L'essai gratuit est de nouveau proposé.");
      return;
    }
    if (act === "emails-basculer") {
      const actif = !emailsReglages.actif;
      if (actif && !confirm("Ouvrir l'envoi des e-mails ? Les bienvenues, rappels et annonces partiront automatiquement.")) return;
      const { error } = await client.from("emails_reglages").update({ actif, maj_le: new Date().toISOString() }).eq("id", true);
      if (error) return toast(messageErreur(error));
      emailsReglages.actif = actif;
      toast(actif ? "Envoi des e-mails ouvert." : "Envoi des e-mails fermé.");
      afficher();
      return;
    }
    if (act === "emails-essai") {
      b.disabled = true;
      const { data, error } = await client.functions.invoke("emails", { body: { action: "essai" } });
      b.disabled = false;
      toast(error ? await erreurFonction(error) : `E-mail d'essai envoyé à ${data.a}. Regardez aussi dans les courriers indésirables.`);
      return;
    }
    if (act === "calendrier-supprimer") {
      const c = calendrier.find(x => x.id === Number(b.dataset.calid));
      if (!c || !confirm(`Supprimer « ${c.etape} » (${c.intitule}) du calendrier ?`)) return;
      const { error } = await client.from("calendrier_concours").delete().eq("id", c.id);
      if (error) return toast(messageErreur(error));
      recharger("Date supprimée du calendrier.");
      return;
    }
    if (act === "temoignage-publier" || act === "temoignage-retirer" || act === "temoignage-supprimer") {
      const id = Number(b.dataset.tid), t = temoignages.find(x => x.id === id);
      if (!t) return;
      if (act === "temoignage-supprimer" && !confirm(`Supprimer définitivement le témoignage de ${t.prenom} ${t.nom} ?`)) return;
      if (act === "temoignage-publier" && !confirm(`Publier le témoignage de ${t.prenom} ${t.nom} sur l'accueil ?\n\nVérifiez d'abord sa réussite au concours avec lui ou elle.`)) return;
      b.disabled = true;
      const q = client.from("temoignages_admis");
      const { error } = act === "temoignage-supprimer" ? await q.delete().eq("id", id)
        : await q.update(act === "temoignage-publier" ? { publie: true, publie_le: new Date().toISOString(), retire_le: null } : { publie: false, retire_le: new Date().toISOString() }).eq("id", id);
      b.disabled = false;
      if (error) return toast(messageErreur(error));
      recharger(act === "temoignage-publier" ? "Témoignage publié sur l'accueil." : act === "temoignage-retirer" ? "Témoignage retiré du site." : "Témoignage supprimé.");
      return;
    }
    if (act === "recharger") { demarrer(); return; }
    if (act === "actualiser") { recharger(); return; }
    if (act === "actualiser-visites") { const o = onglet; onglet = "visites"; await rafraichirVisites(); onglet = o; toast("Visites actualisées"); return; }
    if (act === "mfa") { activerDeuxEtapes(b); return; }
    if (act === "tout-telecharger") { telechargerTout(b); return; }
    if (act === "fiches-telecharger") { telechargerTout(b, "fiches"); return; }
    if (act === "indexer") { indexerContenus(b); return; }
    if (act === "agent-voir") { voirEchange(Number(b.dataset.eid)); return; }
    if (act === "exporter") { exporter(b.dataset.quoi); return; }
    if (act === "copier-numeros") { copierNumeros(); return; }
    if (act === "supprimer-anciens") { supprimerAnciens(b); return; }
    if (act === "cmd-ligne") { $("#adCmdLignes").insertAdjacentHTML("beforeend", ligneCmdHTML()); return; }
    if (act === "eb-voir") { voirEpreuveBlanche(Number(b.dataset.ebid), b.dataset.quoi === "sujet" ? "sujet" : "corrige"); return; }
    const format = b.dataset.format === "pdf" ? "pdf" : "word";
    if (act === "eb-choix-voir") { voirEpreuveBlanche(Number(choixEb.id), b.dataset.quoi === "corrige" ? "corrige" : "sujet"); return; }
    if (act === "eb-doc") { telechargerEpreuveB(Number(b.dataset.ebid), b, format); return; }
    if (act === "eb-serie-doc") { telechargerEpreuvesB(b, format, b.dataset.conc, Number(b.dataset.serie)); return; }
    if (act === "eb-tout") { telechargerEpreuvesB(b, format); return; }
    if (act === "blanc-doc") { telechargerBlancFixe(Number(b.dataset.bid), b, format); return; }
    if (act === "eb-serie") {
      const publier = b.dataset.publie === "1";
      if (publier && !confirm(`Publier la série ${b.dataset.serie} ? Tous les visiteurs pourront composer ; les abonnés des formules d'une semaine et plus liront les corrigés.`)) return;
      const { error } = await client.from("epreuves_blanches").update({ publie: publier }).eq("concours", b.dataset.conc).eq("serie", Number(b.dataset.serie));
      if (error) { toast(messageErreur(error)); return; }
      recharger(publier ? "Série publiée." : "Série retirée.");
      return;
    }
    if (act === "blanc-basculer") {
      const cb = blancs.find(x => String(x.id) === b.dataset.bid);
      if (!cb) return;
      if (!cb.publie && !confirm(`Publier « ${cb.titre} » ? Les abonnés verront l'épreuve et sa date ; le sujet restera caché jusqu'au début.`)) return;
      const { error } = await client.from("concours_blancs").update({ publie: !cb.publie }).eq("id", cb.id);
      if (error) { toast(messageErreur(error)); return; }
      recharger(cb.publie ? "Concours blanc retiré." : "Concours blanc publié.");
      return;
    }
    if (act === "annonce-basculer" || act === "annonce-supprimer") {
      const an = annonces.find(x => String(x.id) === b.dataset.aid);
      if (!an) return;
      if (act === "annonce-supprimer" && !confirm("Supprimer cette annonce ?")) return;
      const { error } = act === "annonce-supprimer" ? await client.from("annonces").delete().eq("id", an.id)
        : await client.from("annonces").update({ active: !an.active }).eq("id", an.id);
      if (error) return toast(messageErreur(error));
      recharger(act === "annonce-supprimer" ? "Annonce supprimée." : an.active ? "Annonce masquée." : "Annonce affichée.");
      return;
    }
    const lk = b.closest("[data-kid]");
    if (lk && b.dataset.kaction) {
      const k = commandes.find(x => String(x.id) === lk.dataset.kid);
      if (!k) return;
      if (b.dataset.kaction === "supprimer") {
        if (!confirm(`Supprimer la commande de ${k.client} (${fcfa(k.montant)}) ?`)) return;
        const { error } = await client.from("commandes").delete().eq("id", k.id);
        if (error) return toast(messageErreur(error));
        recharger("Commande supprimée.");
      }
      return;
    }
    if (act === "secours") { await chargerFacteurs(); panneauSecours(); return; }
    if (act === "cle-secours") { activerDeuxEtapes(b, true); return; }
    if (act === "secours-fermer") {
      // Une clé commencée mais non vérifiée est retirée
      const { data: l } = await client.auth.mfa.listFactors();
      for (const f of ((l && l.all) || []).filter(x => x.status !== "verified")) await client.auth.mfa.unenroll({ factorId: f.id });
      const z = $("#adSecurite");
      z.outerHTML = blocSecours();
      return;
    }
    if (act === "retirer-facteur") {
      const f = facteurs.find(x => x.id === b.dataset.facteur);
      if (!f || facteurs.length < 2) return;
      if (!confirm(`Retirer « ${f.friendly_name || "cette application"} » ?\n\nIl ne permettra plus de se connecter à l'administration. À faire pour un téléphone perdu ou une clé de secours qui a pu être vue par quelqu'un d'autre.`)) return;
      b.disabled = true;
      const { error } = await client.auth.mfa.unenroll({ factorId: f.id });
      if (error) { b.disabled = false; toast(messageErreur(error)); return; }
      await chargerFacteurs();
      panneauSecours();
      toast("Retiré : il ne permet plus de se connecter.");
      return;
    }
    const ligne = b.closest("[data-uid], [data-cid]");
    if (!ligne) return;
    if (act) {
      const a = abonnes.find(x => x.user_id === ligne.dataset.uid);
      if (!a) return;
      delete retours[a.user_id];
      // Message de retour : sous la ligne (onglet Abonnés) et en tête du suivi en direct
      const retour = html => { retours[a.user_id] = html; retourDirect = html; };
      if (act === "relance-faite") { marquerRelance(a.user_id); redessiner(); return; }
      if (act === "refuser-demande") {
        const d = demandeDe(a.user_id);
        if (!d) return;
        const motif = prompt(`Refuser la demande de ${a.prenom} ${a.nom} (${nomFormule((d.vip ? "vip-" : "") + d.formule)}, ${d.moyen}, référence ${d.reference}) ?\n\nMotif, affiché à l'abonné dans son espace (facultatif)`, "Paiement introuvable");
        if (motif === null) return;
        b.disabled = true;
        const { error } = await client.rpc("admin_refuser_demande", { p_id: d.id, p_motif: motif });
        b.disabled = false;
        if (error) return toast(messageErreur(error));
        const texte = `Bonjour ${a.prenom},\n\nNous n'avons pas pu valider votre demande d'activation (${d.moyen}, référence ${d.reference})${motif.trim() ? ` : ${motif.trim()}` : ""}. Pouvez-vous vérifier la référence du paiement et nous la renvoyer ?\n\n${URL_ESPACE}`;
        const html = `<div class="ad-retour"><p>Demande de ${esc(a.prenom)} refusée.</p><a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), texte)}" target="_blank" rel="noopener">${icone("i-wa")}Prévenir ${esc(a.prenom)} sur WhatsApp</a></div>`;
        retour(html); retourAFaire = html;
        recharger("Demande refusée.");
        return;
      }
      if (act === "note") { basculerZone(b, formulaireNote(a)); return; }
      if (act === "deconnecter") {
        if (!confirm(`Déconnecter ${a.prenom} ${a.nom} de tous ses appareils ?\n\nSa session est fermée tout de suite. Son abonnement n'est pas touché : il pourra se reconnecter avec son mot de passe, sur un seul appareil.`)) return;
        b.disabled = true;
        const { error } = await client.rpc("admin_deconnecter", { p_user: a.user_id });
        b.disabled = false;
        if (error) return toast(messageErreur(error));
        recharger(`${a.prenom} ${a.nom} est déconnecté de tous ses appareils.`);
        return;
      }
      if (act === "supprimer-compte") {
        if (!confirm(`Supprimer définitivement le compte de ${a.prenom} ${a.nom} (${a.email}) ?\n\nÀ réserver aux faux comptes et aux inscriptions abandonnées : le compte n'a jamais eu d'abonnement.`)) return;
        b.disabled = true;
        const { error } = await client.rpc("admin_supprimer_compte", { p_user: a.user_id });
        b.disabled = false;
        if (error) return toast(messageErreur(error));
        recharger("Compte supprimé.");
        return;
      }
      if (act === "suspendre") {
        if (!confirm(`Suspendre l'abonnement de ${a.prenom} ${a.nom} ?\n\nL'accès est coupé tout de suite. Les ${pluriel(joursRestants(a), "jour")} restants sont gardés et repartiront le jour de la réactivation.`)) return;
        b.disabled = true;
        const texte = messageSuspension(a);
        const { error } = await client.rpc("admin_suspendre", { p_user: a.user_id });
        b.disabled = false;
        if (error) return toast(messageErreur(error));
        retour(`<div class="ad-retour"><p>Abonnement de ${esc(a.prenom)} ${esc(a.nom)} <b>suspendu</b>.</p><a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), texte)}" target="_blank" rel="noopener">${icone("i-wa")}Prévenir ${esc(a.prenom)} sur WhatsApp</a></div>`);
        recharger("Abonnement suspendu.");
        return;
      }
      if (act === "passer-vip" && !aPeriodeOuverte(a)) {
        const z = basculerZone(b, formulaireActivation(a));
        if (!z.hidden) {
          const c = $('input[name="vip"]', z);
          if (c && !c.checked) { c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); }
          $("select", z).focus();
        }
        return;
      }
      if (act === "passer-vip" || act === "retirer-vip") {
        const ajout = act === "passer-vip";
        if (!confirm(ajout
          ? `Passer ${a.prenom} ${a.nom} en VIP ?\n\nSes périodes en cours et à venir deviennent VIP, sans changer leurs dates : l'espace VIP (ouvrages complets, vidéos réservées, documents VIP, copie corrigée du mois) s'ouvre tout de suite. Pensez à encaisser la différence de tarif si besoin.`
          : `Retirer le VIP à ${a.prenom} ${a.nom} ?\n\nSes périodes en cours et à venir redeviennent normales, sans changer leurs dates : l'espace VIP se ferme tout de suite, le reste de l'abonnement continue.`)) return;
        // Passage en VIP : WhatsApp s'ouvre de lui-même, message prêt ; la fenêtre est ouverte dès le clic, avant
        // la réponse du serveur, sinon les téléphones la bloquent
        const fenWa = ajout ? window.open("", "_blank") : null;
        b.disabled = true;
        const { error } = await client.rpc(ajout ? "admin_passer_vip" : "admin_retirer_vip", { p_user: a.user_id });
        b.disabled = false;
        if (error) { if (fenWa) fenWa.close(); return toast(messageErreur(error)); }
        if (fenWa) fenWa.location.href = lienWa(numeroWa(a.telephone), messageVip(a));
        retour(`<div class="ad-retour"><p>${esc(a.prenom)} ${esc(a.nom)} ${ajout ? "<b>est passé en VIP</b>. L'e-mail « Votre espace VIP est ouvert » lui part automatiquement dans les 15 minutes ; WhatsApp s'est ouvert avec le message prêt, il ne reste qu'à l'envoyer" : "<b>n'est plus VIP</b>"}.</p><a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), ajout ? messageVip(a) : messageFinVip(a))}" target="_blank" rel="noopener">${icone("i-wa")}Prévenir ${esc(a.prenom)} sur WhatsApp</a></div>`);
        recharger(ajout ? "Abonné passé en VIP." : "VIP retiré.");
        return;
      }
      if (act === "acces-offert") {
        const x = accesOffert(a);
        const fin = a.fin;
        if (!confirm(x
          ? `Retirer l'accès offert à ${a.prenom} ${a.nom} ?\n\nLa copie du mois et les ouvrages se ferment tout de suite ; le reste de l'abonnement continue.`
          : `Offrir à ${a.prenom} ${a.nom}, sans le passer en VIP :\n- la copie corrigée et notée du mois ;\n- les ouvrages complets, sauf ceux réservés au VIP (Codes commentés, Annales, 1200 dissertations, 2000 articles commentés, Guide méthodologique magistrature).\n\nJusqu'à la fin de son abonnement en cours, le ${dateFr(fin)}.`)) return;
        b.disabled = true;
        const { error } = await client.rpc("admin_acces_particulier", { p_user: a.user_id, p_copies: !x, p_ouvrages: !x, p_jusqu_au: x ? null : fin, p_note: null });
        b.disabled = false;
        if (error) return toast(messageErreur(error));
        recharger(x ? "Accès offert retiré." : "Accès offert : copie du mois et ouvrages, sauf ceux réservés au VIP.");
        return;
      }
      if (act === "acces-associe") {
        const x = estAssocie(a);
        if (!confirm(x
          ? `Retirer l'accès associé à ${a.prenom} ${a.nom} ?\n\nTous les contenus se ferment tout de suite pour ce compte.`
          : `Donner l'accès associé à ${a.prenom} ${a.nom} ?\n\nCe compte ouvrira gratuitement et sans date de fin tous les ouvrages (y compris ceux réservés au VIP), les fiches, les QCM, les vidéos, les textes officiels, les plans détaillés, les méthodes et le recueil de corrigés de la magistrature. Il pourra télécharger 20 pages par jour et 100 pages par semaine au plus. Il n'aura pas accès à l'administration. Vous pourrez retirer cet accès à tout moment.`)) return;
        b.disabled = true;
        const { error } = await client.rpc("admin_acces_associe", { p_user: a.user_id, p_ouvert: !x });
        b.disabled = false;
        if (error) return toast(messageErreur(error));
        recharger(x ? "Accès associé retiré." : "Accès associé donné.");
        return;
      }
      if (act === "reactiver") {
        if (!confirm(`Réactiver l'abonnement de ${a.prenom} ${a.nom} ?\n\nLes ${pluriel(joursRestants(a), "jour")} gardés en réserve repartent aujourd'hui.`)) return;
        b.disabled = true;
        const { data: fin, error } = await client.rpc("admin_reactiver", { p_user: a.user_id });
        b.disabled = false;
        if (error) return toast(messageErreur(error));
        retour(`<div class="ad-retour"><p>Abonnement de ${esc(a.prenom)} ${esc(a.nom)} réactivé jusqu'au <b>${dateFr(fin)}</b>.</p><a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), messageReactivation(a, fin))}" target="_blank" rel="noopener">${icone("i-wa")}Prévenir ${esc(a.prenom)} sur WhatsApp</a></div>`);
        recharger("Abonnement réactivé.");
        return;
      }
      if (act === "supprimer" || act === "supprimer-periode") {
        const pid = act === "supprimer-periode" ? Number(b.dataset.pid) : null;
        const p = pid ? paiements.find(x => x.id === pid) : null;
        const quoi = p ? `la période du ${dateFr(p.debut)} au ${dateFr(p.fin)}${p.montant != null ? ` (${fcfa(p.montant).replace(/ /g, " ")})` : ""}` : "l'abonnement en cours (et ses prolongations à venir)";
        if (!confirm(`Supprimer ${quoi} de ${a.prenom} ${a.nom} ?\n\nL'accès correspondant est fermé tout de suite et le paiement disparaît de l'historique et des totaux. À utiliser pour une activation faite par erreur ou un paiement remboursé.\n\nPour arrêter un abonnement en gardant le paiement, choisissez plutôt « Couper l'accès ».`)) return;
        b.disabled = true;
        const { data: n, error } = await client.rpc("admin_supprimer_abonnement", { p_user: a.user_id, p_id: pid });
        b.disabled = false;
        if (error) return toast(messageErreur(error));
        retour(`<div class="ad-retour"><p>${n ? (n > 1 ? `${n} périodes supprimées` : "Période supprimée") : "Rien à supprimer"} pour ${esc(a.prenom)} ${esc(a.nom)}.</p></div>`);
        recharger(n ? "Abonnement supprimé." : "Aucune période à supprimer.");
        return;
      }
      if (act === "activer") { const z = basculerZone(b, formulaireActivation(a)); if (!z.hidden) $("select", z).focus(); }
      if (act === "historique") basculerZone(b, historique(a.user_id));
      if (act === "couper") {
        if (!confirm(`Couper l'accès de ${a.prenom} ${a.nom} dès aujourd'hui ? L'historique des paiements est conservé.`)) return;
        const { error } = await client.rpc("admin_couper", { p_user: a.user_id });
        if (error) return toast(messageErreur(error));
        recharger("Accès coupé.");
      }
      if (act === "mdp") {
        if (!confirm(`Donner un mot de passe provisoire à ${a.prenom} ${a.nom} ? Son mot de passe actuel ne fonctionnera plus.`)) return;
        b.disabled = true;
        const { data, error } = await client.functions.invoke("admin-mot-de-passe", { body: { user_id: a.user_id } });
        b.disabled = false;
        if (error) return toast(await erreurFonction(error));
        const msg = `Bonjour ${a.prenom},\n\nVoici votre mot de passe provisoire pour l'espace abonnés des Cours Sésame et SAJ : ${data.motDePasse}\n\nConnectez-vous ici : ${URL_ESPACE}\nPuis choisissez un nouveau mot de passe dans « Mon compte ».`;
        const z = zoneDe(b);
        z.hidden = false;
        z.innerHTML = `<div class="ad-retour"><p>Mot de passe provisoire de ${esc(a.prenom)} : <b class="ad-mdp">${esc(data.motDePasse)}</b></p><a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), msg)}" target="_blank" rel="noopener">${icone("i-wa")}L'envoyer sur WhatsApp</a></div>`;
      }
      return;
    }
    const c = contenus.find(x => String(x.id) === ligne.dataset.cid);
    if (!c) return;
    const ca = b.dataset.caction;
    if (ca === "voir") ouvrirContenu(c, "Aperçu administrateur");
    if (ca === "telecharger") { telechargerContenu(c, b); return; }
    if (ca === "pages") { basculerZone(b, formulairePages(c)); return; }
    if (ca === "lecteurs") { basculerZone(b, lecteursHTML(c)); return; }
    if (ca === "modifier") basculerZone(b, formulaireModification(c));
    if (ca === "publier") {
      const maj = c.publie ? { publie: false } : { publie: true, publie_le: new Date().toISOString() };
      const { error } = await client.from("contenus").update(maj).eq("id", c.id);
      if (error) return toast(messageErreur(error));
      recharger(c.publie ? "Contenu retiré : il est redevenu un brouillon." : "Contenu publié.");
    }
    if (ca === "supprimer") {
      if (!confirm(`Supprimer définitivement « ${c.titre} » ?`)) return;
      if (c.fichier) {
        const { error } = await client.storage.from("exclusif").remove([c.fichier]);
        if (error) return toast(messageErreur(error));
      }
      const { error } = await client.from("contenus").delete().eq("id", c.id);
      if (error) return toast(messageErreur(error));
      recharger("Contenu supprimé.");
    }
  });

  racine.addEventListener("input", e => {
    if (e.target.id === "ttLegende") { const n = $("#ttCompte"); if (n) n.textContent = e.target.value.length; return; }
    if (e.target.form && e.target.form.id === "adCommande" && e.target.name !== "montant") { majTotalCommande(e.target.form, e.target); return; }
    if (e.target.form && e.target.form.id === "adCommande" && e.target.name === "montant") { e.target.dataset.manuel = "1"; return; }
    if (e.target.id === "adRechercheT") { rechercheT = e.target.value; $("#adTablesT").innerHTML = tablesTelechargements(); return; }
    if (e.target.id === "adRechercheC") { rechercheC = e.target.value; limiteC = PAS_C; $("#adListeC").innerHTML = listeContenus(); return; }
    if (e.target.id === "adRecherche") {
      recherche = e.target.value;
      const pos = e.target.selectionStart;
      $("#adPanneau").innerHTML = panneauAbonnes();
      const champ = $("#adRecherche");
      champ.focus();
      champ.setSelectionRange(pos, pos);
    }
  });
  racine.addEventListener("change", async e => {
    if (e.target.id === "adMatiereC") { matiereC = e.target.value; limiteC = PAS_C; $("#adListeC").innerHTML = listeContenus(); return; }
    if (e.target.dataset.ebchoix) {
      choixEb[e.target.dataset.ebchoix] = e.target.value;
      const f = e.target.closest("form");
      if (f) f.outerHTML = choixEpreuveHTML();
      return;
    }
    if (e.target.dataset.kstatut) {
      const k = commandes.find(x => String(x.id) === e.target.dataset.kstatut);
      if (!k) return;
      const { error } = await client.from("commandes").update({ statut: e.target.value, maj_le: new Date().toISOString() }).eq("id", k.id);
      if (error) { toast(messageErreur(error)); e.target.value = k.statut; return; }
      recharger("Commande : " + (STATUTS_CMD.find(x => x[0] === e.target.value) || ["", e.target.value])[1].toLowerCase() + ".");
      return;
    }
    if (e.target.form && e.target.form.id === "adCommande") { majTotalCommande(e.target.form, e.target); return; }
    const f = e.target.form;
    if (!f) return;
    if (f.dataset.form === "tiktok") { majFormTiktok(f, e.target); return; }
    if (e.target.name === "duree" || (e.target.name === "vip" && f.dataset.form === "activer")) {
      const duree = f.elements.duree.value, cle = duree === "mx" ? "m" + Number(f.elements.nbmois.value) : duree;
      const prix = prixFormule(cle, f.elements.vip && f.elements.vip.checked);
      $("[data-jusqua]", f).hidden = duree !== "date";
      $("[data-nbmois]", f).hidden = duree !== "mx";
      if (prix) f.elements.montant.value = prix;
      if (duree === "mx" && e.target.name === "duree") { f.elements.montant.value = ""; f.elements.nbmois.focus(); }
    }
    // Nombre de mois libre : le montant reprend le tarif quand la durée en a un (1, 2, 3, 6, 12 mois)
    if (e.target.name === "nbmois" && f.dataset.form === "activer") {
      const prix = prixFormule("m" + Number(e.target.value), f.elements.vip && f.elements.vip.checked);
      f.elements.montant.value = prix || "";
      const m = $(".ea-msg", f); if (m) m.textContent = "";
    }
    if (e.target.id === "nType") $$("[data-pour]", f).forEach(x => { x.hidden = !x.dataset.pour.split(" ").includes(e.target.value); });
  });

  racine.addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target, msg = $(".ea-msg", f), bouton = $("button[type=submit]", f);
    const v = n => (f.elements[n] ? f.elements[n].value.trim() : "");
    const coches = () => $$("input[name=concours]:checked", f).map(x => x.value);
    msg.textContent = "";

    if (f.dataset.form === "tiktok") { await soumettreTiktok(f, msg, bouton); return; }
    if (f.dataset.form === "facebook") { await soumettreFacebook(f, msg, bouton); return; }
    if (f.dataset.form === "eb-choix") { await telechargerEpreuveB(Number(choixEb.id), bouton, choixEb.format === "word" ? "word" : "pdf"); return; }
    if (f.dataset.form === "mfa") {
      const code = v("code").replace(/\D/g, "");
      if (code.length !== 6) { msg.textContent = "Le code compte 6 chiffres."; return; }
      bouton.disabled = true;
      const { error } = await client.auth.mfa.challengeAndVerify({ factorId: f.dataset.facteur, code });
      bouton.disabled = false;
      if (error) { msg.textContent = "Code incorrect ou expiré. Saisissez le code affiché en ce moment par l'application."; return; }
      deuxEtapes = true;
      await chargerFacteurs();
      if (f.dataset.secours) { panneauSecours(); toast("Clé de secours enregistrée. Gardez le papier en lieu sûr."); return; }
      afficher();
      toast("Validation en deux étapes activée. Le code sera demandé à chaque connexion.");
      return;
    }

    if (f.id === "adConnexion") {
      bouton.disabled = true;
      const { error } = await client.auth.signInWithPassword({ email: v("aEmail") || $("#aEmail").value.trim(), password: $("#aMdp").value });
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      demarrer();
      return;
    }

    if (f.dataset.form === "activer") {
      const a = abonnes.find(x => x.user_id === f.closest(".ad-ligne").dataset.uid);
      const duree = v("duree"), montant = v("montant");
      const mois = duree === "mx" ? Number(v("nbmois")) : duree[0] === "m" ? Number(duree.slice(1)) : 0;
      if (duree === "mx" && !(Number.isInteger(mois) && mois >= 1 && mois <= 24)) { msg.textContent = "Indiquez un nombre de mois entier, de 1 à 24."; return; }
      // Durées en jours : fin calculée côté site. Pour un nouvel accès, le jour même est offert (activation en
      // cours de journée) : « 1 jour » ouvre jusqu'au lendemain soir. Une prolongation s'enchaîne sans jour offert.
      const nJours = duree[0] === "j" ? Number(duree.slice(1)) : 0;
      const vip = !!(f.elements.vip && f.elements.vip.checked);
      const debut = vip ? f.dataset.debutVip : f.dataset.debut, suite = vip ? f.dataset.suiteVip : f.dataset.suite;
      const jusqua = nJours ? plusJours(debut, suite === "1" ? nJours - 1 : nJours) : v("jusqua");
      if (!mois && !jusqua) { msg.textContent = "Choisissez la date de fin."; return; }
      const deja = paiementsMemeReference(v("note"))[0];
      if (deja && !confirm(`Attention : la référence « ${v("note")} » a déjà servi le ${dateFr(deja.cree_le)} pour ${deja.prenom} ${deja.nom}${deja.montant != null ? ` (${fcfa(deja.montant)})` : ""}.\n\nUne même référence Mobile Money ne correspond normalement qu'à un seul paiement. Enregistrer quand même ?`)) return;
      const fenWa = vip ? window.open("", "_blank") : null;
      bouton.disabled = true;
      const { data: fin, error } = await client.rpc("admin_activer_periode", {
        p_user: a.user_id, p_mois: mois || null, p_jusqu_au: mois ? null : jusqua,
        p_montant: montant === "" ? null : Math.round(Number(montant)), p_moyen: v("moyen") || null, p_note: v("note") || null, p_vip: vip
      });
      bouton.disabled = false;
      if (error) { if (fenWa) fenWa.close(); msg.textContent = messageErreur(error); return; }
      const texte = `Bonjour ${a.prenom},\n\nVotre abonnement ${vip ? "VIP " : ""}à l'espace abonnés des Cours Sésame et SAJ est activé jusqu'au ${dateFr(fin)}.${vip ? " Les ouvrages complets et les vidéos réservées de l'espace VIP vous sont ouverts." : ""}\nConnectez-vous ici : ${URL_ESPACE}\n\nBonne préparation !`;
      if (fenWa) fenWa.location.href = lienWa(numeroWa(a.telephone), texte);
      retours[a.user_id] = `<div class="ad-retour"><p>Abonnement ${vip ? "VIP " : ""}de ${esc(a.prenom)} actif jusqu'au <b>${dateFr(fin)}</b>.</p><a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), texte)}" target="_blank" rel="noopener">${icone("i-wa")}Prévenir ${esc(a.prenom)} sur WhatsApp</a></div>`;
      if (f.closest(".ad-afaire")) retourAFaire = retours[a.user_id];
      recharger("Abonnement enregistré.");
      return;
    }

    if (f.dataset.form === "note") {
      const a = abonnes.find(x => x.user_id === f.closest(".ad-ligne").dataset.uid);
      const note = v("note");
      bouton.disabled = true;
      const { error } = note ? await client.from("notes_abonnes").upsert({ user_id: a.user_id, note, maj_le: new Date().toISOString() })
        : await client.from("notes_abonnes").delete().eq("user_id", a.user_id);
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      recharger(note ? "Note enregistrée." : "Note effacée.");
      return;
    }

    if (f.id === "adAgentReglages") {
      const nb = n => Number(v(n));
      const maj = { actif: f.elements.actif.checked, modele: v("modele"), quota_jour: nb("quota_jour"), quota_mois: nb("quota_mois"), plafond_mois_fcfa: nb("plafond_mois_fcfa"),
        prix_entree_usd: nb("prix_entree_usd"), prix_sortie_usd: nb("prix_sortie_usd"), prix_cache_usd: nb("prix_cache_usd"), taux_fcfa: nb("taux_fcfa"), maj_le: new Date().toISOString() };
      if (Object.values(maj).some(x => typeof x === "number" && !(x >= 0))) { msg.textContent = "Vérifiez les nombres saisis."; return; }
      if (maj.actif && !CONSIGNES.every(([k]) => agentConsignes.has(k))) { msg.textContent = "Enregistrez d'abord les quatre consignes."; return; }
      bouton.disabled = true;
      const { error } = await client.from("agent_reglages").update(maj).eq("id", true);
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      f.closest("details").open = false;
      recharger(maj.actif ? "Réglages enregistrés. L'agent est ouvert aux abonnés." : "Réglages enregistrés.");
      return;
    }

    if (f.dataset.form === "consigne") {
      const texte = f.elements.texte.value.trim();
      if (texte.length < 50) { msg.textContent = "Le texte est trop court."; return; }
      bouton.disabled = true;
      const { error } = await client.from("agent_consignes").upsert({ cle: f.dataset.cle, texte, maj_le: new Date().toISOString() });
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      f.closest("details").open = false;
      recharger("Méthode enregistrée.");
      return;
    }

    if (f.id === "adBlanc") {
      const debut = v("debut"), duree = Number(v("duree"));
      if (v("titre").length < 3) { msg.textContent = "Indiquez un titre."; return; }
      if (!debut) { msg.textContent = "Indiquez la date et l'heure du début."; return; }
      if (!(duree >= 30 && duree <= 600)) { msg.textContent = "La durée va de 30 à 600 minutes."; return; }
      if (v("sujet").length < 10) { msg.textContent = "Collez le sujet complet."; return; }
      // Heure d'Abidjan = temps universel
      const debutIso = new Date(debut + ":00Z").toISOString();
      if (new Date(debutIso) < new Date()) { msg.textContent = "Le début doit être dans le futur."; return; }
      bouton.disabled = true;
      const { error } = await client.from("concours_blancs").insert({ titre: v("titre"), exercice: v("exercice"), matiere: v("matiere"), sujet: v("sujet"), debut: debutIso, duree_minutes: duree, publie: f.elements.publie.checked });
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      recharger(f.elements.publie.checked ? "Concours blanc publié." : "Concours blanc enregistré en brouillon.");
      return;
    }

    if (f.id === "adAnnonce") {
      const texte = v("texte"), lien = v("lien");
      if (texte.length < 2) { msg.textContent = "Écrivez l'annonce."; return; }
      if (lien && !lienSur(lien)) { msg.textContent = "Le lien doit commencer par https://"; return; }
      if (v("fin") && v("fin") < (v("debut") || auj())) { msg.textContent = "La date de fin précède la date de début."; return; }
      bouton.disabled = true;
      const { error } = await client.from("annonces").insert({ texte, lien: lien || null, debut: v("debut") || auj(), fin: v("fin") || null });
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      recharger("Annonce publiée.");
      return;
    }

    if (f.id === "adCommande") {
      const t = totalCommande(f);
      if (v("client").length < 1) { msg.textContent = "Indiquez le nom du client."; return; }
      if (!t.lignes.length) { msg.textContent = "Choisissez au moins un ouvrage."; return; }
      const montant = v("montant") === "" ? t.total : Math.max(0, Math.round(Number(v("montant"))));
      bouton.disabled = true;
      const { error } = await client.from("commandes").insert({ client: v("client"), telephone: v("telephone") || null, ville: v("ville") || null,
        lignes: t.lignes, montant, moyen: v("moyen") || null, statut: v("statut") || "nouvelle", note: v("note") || null, cree_par: moi.id });
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      recharger("Commande enregistrée.");
      return;
    }

    if (f.dataset.form === "pages") {
      const c = contenus.find(x => String(x.id) === f.closest(".ad-ligne").dataset.cid);
      if (c) await telechargerPages(c, v("pages"), f, msg, bouton);
      return;
    }

    if (f.dataset.form === "corriger-copie") {
      const x = copies.find(y => String(y.id) === f.closest(".ad-ligne").dataset.copie);
      const note = Number(String(v("note")).replace(",", "."));
      if (v("note") === "" || !(note >= 0 && note <= 20)) { msg.textContent = "Indiquez une note entre 0 et 20."; return; }
      const fichier = f.elements.fichier.files[0];
      let chemin = null;
      bouton.disabled = true;
      if (fichier) {
        const mime = fichier.type;
        if (!["application/pdf", "image/jpeg", "image/png"].includes(mime)) { bouton.disabled = false; msg.textContent = "Le corrigé doit être un PDF, un JPEG ou un PNG."; return; }
        if (fichier.size > TAILLE_MAX) { bouton.disabled = false; msg.textContent = "Fichier trop lourd : 50 Mo au plus."; return; }
        chemin = `copies/${x.user_id}/corrige-${x.id}-${Date.now()}.${{ "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" }[mime]}`;
        msg.textContent = "Envoi du corrigé annoté…";
        const { error } = await client.storage.from("exclusif").upload(chemin, fichier, { contentType: mime, upsert: false });
        if (error) { bouton.disabled = false; msg.textContent = "Envoi impossible : " + messageErreur(error); return; }
      }
      const { error } = await client.rpc("admin_corriger_copie", { p_id: x.id, p_note: note, p_appreciation: v("appreciation") || null, p_correction: f.elements.correction.value.trim() || null, p_fichier_corrige: chemin });
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      const a = abonnes.find(y => y.user_id === x.user_id);
      if (a) {
        const texte = `Bonjour ${a.prenom},\n\nVotre copie (${EPREUVES_COPIE[x.epreuve] || x.epreuve}) est corrigée : ${String(note).replace(".", ",")}/20. Retrouvez la correction dans votre espace VIP : ${URL_ESPACE}\n\nBonne préparation !`;
        retours["copie" + x.id] = `<div class="ad-retour"><p>Correction enregistrée.</p><a class="btn btn-wa btn-sm" href="${lienWa(numeroWa(a.telephone), texte)}" target="_blank" rel="noopener">${icone("i-wa")}Prévenir ${esc(a.prenom)} sur WhatsApp</a></div>`;
      }
      recharger("Correction enregistrée.");
      return;
    }

    if (f.dataset.form === "calendrier") {
      const ligne = { concours: v("concours"), intitule: v("intitule"), etape: v("etape"), debut: v("debut"), fin: v("fin") || null, source_nom: v("source_nom"), source_url: v("source_url") || null };
      if (ligne.intitule.length < 3 || ligne.etape.length < 3) { msg.textContent = "Indiquez l'intitulé et l'étape."; return; }
      if (!ligne.debut) { msg.textContent = "Indiquez la date."; return; }
      if (ligne.fin && ligne.fin < ligne.debut) { msg.textContent = "La date de fin précède la date de début."; return; }
      if (ligne.source_nom.length < 3) { msg.textContent = "Indiquez la source officielle de cette date."; return; }
      if (ligne.source_url && !/^https:\/\//.test(ligne.source_url)) { msg.textContent = "Le lien de la source doit commencer par https://"; return; }
      bouton.disabled = true;
      const { error } = await client.from("calendrier_concours").insert(ligne);
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      recharger("Date ajoutée au calendrier.");
      return;
    }

    if (f.dataset.form === "modifier") {
      const c = contenus.find(x => String(x.id) === f.closest(".ad-ligne").dataset.cid);
      const maj = { titre: v("titre"), matiere: v("matiere") || null, description: v("description") || null, concours: coches() };
      if (v("publie_le")) maj.publie_le = new Date(v("publie_le")).toISOString();
      if (c.type === "texte") maj.texte = f.elements.texte.value;
      if (c.type === "pdf") maj.vip = f.elements.vip.checked;
      maj.avant_premiere = f.elements.avant_premiere.checked;
      if (c.type === "lien") { maj.lien = v("lien"); if (!lienSur(maj.lien)) { msg.textContent = "L'adresse doit commencer par https://"; return; } }
      if (maj.titre.length < 2) { msg.textContent = "Indiquez un titre."; return; }
      bouton.disabled = true;
      const { error } = await client.from("contenus").update(maj).eq("id", c.id);
      bouton.disabled = false;
      if (error) { msg.textContent = messageErreur(error); return; }
      recharger("Contenu modifié.");
      return;
    }

    if (f.id === "adNouveau") {
      const type = v("type"), titre = v("titre");
      const ligne = { titre, type, matiere: v("matiere") || null, description: v("description") || null, concours: coches(), publie: f.elements.publie.checked, vip: type === "pdf" && f.elements.vip.checked, avant_premiere: f.elements.avant_premiere.checked };
      if (v("publie_le")) ligne.publie_le = new Date(v("publie_le")).toISOString();
      if (titre.length < 2) { msg.textContent = "Indiquez un titre."; f.elements.titre.focus(); return; }
      let fichier = null;
      if (type === "video" || type === "pdf") {
        fichier = f.elements.fichier.files[0];
        if (!fichier) { msg.textContent = "Choisissez le fichier à déposer."; return; }
        const ext = (fichier.name.split(".").pop() || "").toLowerCase();
        const mime = fichier.type || { mp4: "video/mp4", webm: "video/webm", pdf: "application/pdf" }[ext] || "";
        if (type === "pdf" ? mime !== "application/pdf" : !/^video\/(mp4|webm)$/.test(mime)) { msg.textContent = type === "pdf" ? "Le fichier doit être un PDF." : "La vidéo doit être au format MP4."; return; }
        if (fichier.size > TAILLE_MAX) { msg.textContent = `Fichier trop lourd (${Math.round(fichier.size / 1048576)} Mo) : 50 Mo au plus. Compressez-le d'abord.`; return; }
        const slug = (window.SESAME ? window.SESAME.slugify(titre) : "contenu").slice(0, 60) || "contenu";
        ligne.fichier = `${type === "video" ? "videos" : "documents"}/${auj().slice(0, 4)}/${Date.now()}-${slug}.${EXTENSIONS[mime]}`;
        bouton.disabled = true;
        msg.textContent = `Envoi du fichier (${Math.max(1, Math.round(fichier.size / 1048576))} Mo)… Gardez cette page ouverte.`;
        const { error } = await client.storage.from("exclusif").upload(ligne.fichier, fichier, { contentType: mime, upsert: false, cacheControl: "3600" });
        if (error) { bouton.disabled = false; msg.textContent = "Envoi impossible : " + messageErreur(error); return; }
      } else if (type === "texte") {
        ligne.texte = f.elements.texte.value;
        if (ligne.texte.trim().length < 10) { msg.textContent = "Écrivez le texte de la fiche."; return; }
      } else {
        ligne.lien = v("lien");
        if (!lienSur(ligne.lien)) { msg.textContent = "L'adresse doit commencer par https://"; return; }
      }
      bouton.disabled = true;
      const { error } = await client.from("contenus").insert(ligne);
      bouton.disabled = false;
      if (error) {
        if (ligne.fichier) await client.storage.from("exclusif").remove([ligne.fichier]);
        msg.textContent = messageErreur(error);
        return;
      }
      recharger(ligne.publie ? "Contenu ajouté et publié." : "Contenu ajouté en brouillon.");
    }
  });

  client.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT" && moi) { moi = null; debrancherDirect(); connexion(); } });
  demarrer();
})();
