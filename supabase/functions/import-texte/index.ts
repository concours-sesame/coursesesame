// Fonction « import-texte » : verse dans l'espace abonnés un texte officiel (loi, décret, acte uniforme, décision)
// téléchargé directement depuis sa source officielle, ou depuis CIVLII (civlii.laws.africa), source approuvée par
// l'éditeur. Elle n'est appelable que par la base (en-tête x-import, clé gardée dans le coffre et vérifiée par
// textes_verifier_import) et ne télécharge que depuis les sites listés dans HOTES. Le contenu est créé en brouillon :
// il n'est visible des abonnés qu'une fois publié.
// Requête : POST { url, titre, description, matiere, concours: [...], nom } ; nom = nom du fichier, sans extension.
// Variante pour un fichier transmis par l'éditeur : POST { action: "televersement", nom } renvoie une adresse de dépôt
// signée, valable deux heures, pour le seul fichier textes/<nom>.pdf (sans remplacement d'un fichier existant) ;
// avec format: "mp4", pour la vidéo videos/<nom>.mp4 (vidéo réservée aux abonnés, contenu de type « video ») ; avec
// format: "morceau" et chemin: "pages/<contenu>/<empreinte>/<k>.pdf", pour un morceau de 20 pages découpé d'avance.
// Cartes de l'espace VIP : POST { action: "cartes", nom } (voir plus bas).
// QCM de l'espace abonnés : POST { action: "qcm", nom } lit le fichier JSON déposé à textes/<nom>.pdf (tableau de
// { titre, description, matiere, concours, texte }, texte = { qcm: { duree, questions: [{ q, options, bonne, reference,
// explication, fiche? }] } } en JSON), crée chaque QCM en brouillon (contenu de type « texte », matière « QCM · … »)
// puis efface le fichier. Les questions ne passent jamais par le dépôt GitHub, qui est public.
// Chargement des concours blancs : POST { action: "epreuves_blanches", nom } lit le fichier JSON déposé à textes/<nom>.pdf
// (tableau de lignes { concours, serie, ordre, epreuve, titre, nature, duree_minutes, sujet, corrige }), l'enregistre dans
// epreuves_blanches (une épreuve existante est remplacée, sa publication est conservée) puis efface le fichier.
// Texte des textes officiels et décisions, préparé hors du navigateur (extraction et reconnaissance de caractères) :
// POST { action: "lecture", contenu_id } renvoie une adresse de lecture de dix minutes pour le PDF d'un contenu
// « Texte officiel », « Jurisprudence » ou « Ouvrage » (relecture et extrait gratuit d'un ouvrage) ; POST { action: "passages", nom } lit le fichier JSON déposé à textes/<nom>.pdf
// (tableau de { contenu_id, pages: [texte de chaque page] }), remplace les passages de ces seuls contenus puis efface
// le fichier. La fréquence des mots (passages_lexiques) se recalcule ensuite en SQL.
import { createClient } from "npm:@supabase/supabase-js@2.117.0";

const HOTES = [/(^|\.)ohada\.org$/, /(^|\.)ccja-ohada\.org$/, /(^|\.)gouv\.ci$/, /(^|\.)conseil-constitutionnel\.ci$/,
  /(^|\.)courdecassation\.ci$/, /(^|\.)assemblee-nationale\.ci$/, /(^|\.)senat\.ci$/, /(^|\.)presidence\.ci$/, /(^|\.)conseil-etat\.ci$/,
  // ONECI (organisme public, copies du Journal officiel) et CIVLII (Laws.Africa : scans du Journal officiel et textes consolidés)
  /(^|\.)oneci\.ci$/, /(^|\.)laws\.africa$/,
  // Assemblée nationale (site officiel assnat.ci : textes votés)
  /(^|\.)assnat\.ci$/];
const TAILLE_MAX = 50 * 1024 * 1024;

function cleJson(nom: string, ancien: string): string {
  try {
    const cles = JSON.parse(Deno.env.get(nom) ?? "{}");
    if (cles.default) return cles.default;
  } catch {
    // ancienne forme seulement
  }
  return Deno.env.get(ancien) ?? "";
}
const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { "Content-Type": "application/json" } });
const autorise = (u: string) => {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && HOTES.some((h) => h.test(x.hostname));
  } catch {
    return false;
  }
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const service = createClient(Deno.env.get("SUPABASE_URL")!, cleJson("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: valide } = await service.rpc("textes_verifier_import", { p_cle: req.headers.get("x-import") ?? "" });
  if (valide !== true) return json({ error: "Accès refusé" }, 403);

  let d: Record<string, unknown>;
  try {
    d = await req.json();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }
  if (d.action === "televersement") {
    // Morceau de 20 pages d'un gros ouvrage, découpé d'avance pour la fonction « pages » (qui ne peut pas ouvrir un PDF de
    // plus d'un millier de pages dans son temps de calcul) : pages/<contenu>/<empreinte>/<k>.pdf
    if (d.format === "morceau") {
      const chemin = String(d.chemin ?? "");
      if (!/^pages\/\d+\/[0-9a-f]{16}\/\d+\.pdf$/.test(chemin)) return json({ error: "Chemin invalide" }, 400);
      const { data, error } = await service.storage.from("exclusif").createSignedUploadUrl(chemin);
      return error ? json({ error: `Stockage ${error.message}` }, 409) : json({ chemin: data.path, url: data.signedUrl });
    }
    const nomDepot = String(d.nom ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
    if (!nomDepot) return json({ error: "Nom manquant" }, 400);
    // Une vidéo réservée aux abonnés (format "mp4") est déposée dans videos/<nom>.mp4
    const chemin = d.format === "mp4" ? `videos/${nomDepot}.mp4` : `textes/${nomDepot}.pdf`;
    const { data, error } = await service.storage.from("exclusif").createSignedUploadUrl(chemin);
    return error ? json({ error: `Stockage ${error.message}` }, 409) : json({ chemin: data.path, url: data.signedUrl });
  }
  if (d.action === "epreuves_blanches") {
    const nomDepot = String(d.nom ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
    const chemin = `textes/${nomDepot}.pdf`;
    const { data: fichier, error: errLecture } = await service.storage.from("exclusif").download(chemin);
    if (errLecture || !fichier) return json({ error: `Stockage ${errLecture?.message ?? "fichier absent"}` }, 404);
    let lignes: Record<string, unknown>[];
    try {
      lignes = JSON.parse(await fichier.text());
      if (!Array.isArray(lignes) || !lignes.length) throw new Error();
    } catch {
      return json({ error: "Fichier JSON invalide" }, 400);
    }
    const champs = ["concours", "serie", "ordre", "epreuve", "titre", "nature", "duree_minutes", "sujet", "corrige"];
    const propres = lignes.map((l) => Object.fromEntries(champs.map((c) => [c, l[c]])));
    const { error } = await service.from("epreuves_blanches").upsert(propres, { onConflict: "concours,serie,ordre" });
    if (error) return json({ error: `Base ${error.message}` }, 500);
    await service.storage.from("exclusif").remove([chemin]);
    return json({ lignes: propres.length });
  }
  // Ménage du stockage (compression des PDF et des vidéos, effacement des anciennes versions) :
  // POST { action: "stockage", op: "lire", chemin } renvoie une adresse de lecture de dix minutes pour un fichier de
  // textes/, documents/, videos/ ou pages/ ; POST { action: "stockage", op: "supprimer", chemins: [...] } efface au plus
  // 200 fichiers de ces dossiers, et seulement ceux qu'aucun contenu ne désigne plus (contenus.fichier,
  // documents_pages.fichier, ou dossier pages/ de la version en cours d'un document). Les images des réseaux sociaux ne
  // sont jamais concernées. Une copie d'abonné (copies/<compte>/) ne peut être effacée que si son compte n'existe plus.
  // POST { action: "stockage", op: "lire_lot", chemins: [...] } renvoie des adresses d'une heure pour 500 fichiers au plus
  // (copie de sauvegarde des PDF et des vidéos) ; POST { action: "stockage", op: "alleger", nombre } efface les morceaux
  // de lecture de documents que plus aucun abonné n'ouvre (fonction SQL documents_dormants) : la fonction « pages » les
  // refait depuis l'original à la lecture suivante.
  if (d.action === "stockage") {
    const dossierPermis = (c: string) => /^(textes|documents|videos|pages)\/[^\s]+$/.test(c) && !c.includes("..");
    if (d.op === "lire") {
      const chemin = String(d.chemin ?? "");
      if (!dossierPermis(chemin)) return json({ error: "Chemin invalide" }, 400);
      const { data, error } = await service.storage.from("exclusif").createSignedUrl(chemin, 600);
      return error ? json({ error: `Stockage ${error.message}` }, 404) : json({ url: data.signedUrl });
    }
    const empreinte = async (s: string) =>
      Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))))
        .map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
    if (d.op === "lire_lot") {
      const chemins = Array.isArray(d.chemins) ? (d.chemins as unknown[]).map(String) : [];
      if (!chemins.length || chemins.length > 500 || !chemins.every(dossierPermis)) return json({ error: "De 1 à 500 chemins valides" }, 400);
      const { data, error } = await service.storage.from("exclusif").createSignedUrls(chemins, 3600);
      return error ? json({ error: `Stockage ${error.message}` }, 500) : json({ urls: data.map((x) => [x.path, x.error ? null : x.signedUrl]) });
    }
    if (d.op === "alleger") {
      const nombre = Math.min(40, Math.max(1, Number(d.nombre) || 20));
      const { data: dormants, error } = await service.rpc("documents_dormants");
      if (error) return json({ error: `Base ${error.message}` }, 500);
      const effaces: Record<string, number> = {};
      for (const x of ((dormants ?? []) as { contenu_id: number; fichier: string }[]).slice(0, nombre)) {
        const dossier = `pages/${x.contenu_id}/${await empreinte(x.fichier)}`;
        const { data: liste, error: e1 } = await service.storage.from("exclusif").list(dossier, { limit: 100 });
        if (e1) return json({ error: `Stockage ${e1.message}`, effaces }, 500);
        const noms = (liste ?? []).filter((o) => /^\d+\.pdf$/.test(o.name)).map((o) => `${dossier}/${o.name}`);
        if (!noms.length) continue;
        const { data, error: e2 } = await service.storage.from("exclusif").remove(noms);
        if (e2) return json({ error: `Stockage ${e2.message}`, effaces }, 500);
        effaces[x.contenu_id] = (data ?? []).length;
      }
      return json({ restants: Math.max(0, (dormants ?? []).length - nombre), effaces });
    }
    if (d.op === "supprimer") {
      const chemins = Array.isArray(d.chemins) ? (d.chemins as unknown[]).map(String) : [];
      if (!chemins.length || chemins.length > 200) return json({ error: "De 1 à 200 chemins" }, 400);
      // Une réponse de l'API est limitée à mille lignes : la recherche porte sur les seuls chemins demandés, par lots
      const c1: { fichier: string }[] = [], c2: { contenu_id: number; fichier: string }[] = [];
      for (let i = 0; i < chemins.length; i += 40) {
        const lot = chemins.slice(i, i + 40);
        const numeros = [...new Set(lot.map((c) => Number(c.match(/^pages\/(\d+)\//)?.[1] ?? 0)).filter(Boolean))];
        const [a, b, e] = await Promise.all([
          service.from("contenus").select("fichier").in("fichier", lot),
          service.from("documents_pages").select("contenu_id, fichier").in("fichier", lot),
          service.from("documents_pages").select("contenu_id, fichier").in("contenu_id", numeros),
        ]);
        if (a.error || b.error || e.error) return json({ error: "Lecture des contenus impossible" }, 500);
        c1.push(...a.data);
        c2.push(...b.data, ...e.data);
      }
      const utilises = new Set<string>([...c1.map((x) => x.fichier), ...c2.map((x) => x.fichier)]);
      const prefixes = await Promise.all(c2.map(async (x) => `pages/${x.contenu_id}/${await empreinte(x.fichier)}/`));
      const compteDe = (c: string) => c.match(/^copies\/([0-9a-f-]{36})\/[A-Za-z0-9._-]{1,120}$/)?.[1];
      const comptes = [...new Set(chemins.map(compteDe).filter((x): x is string => !!x))];
      const { data: presents, error: e3 } = await service.from("profils").select("id").in("id", comptes);
      if (e3) return json({ error: "Lecture des comptes impossible" }, 500);
      const orpheline = (c: string) => !!compteDe(c) && !presents.some((x) => x.id === compteDe(c));
      const refuses: string[] = [], aEffacer: string[] = [];
      for (const c of chemins) {
        if (!orpheline(c) && (!dossierPermis(c) || utilises.has(c) || prefixes.some((p) => c.startsWith(p)))) refuses.push(c);
        else aEffacer.push(c);
      }
      if (!aEffacer.length) return json({ effaces: [], refuses });
      const { data, error } = await service.storage.from("exclusif").remove(aEffacer);
      if (error) return json({ error: `Stockage ${error.message}`, refuses }, 500);
      return json({ effaces: (data ?? []).map((o) => o.name), refuses });
    }
    return json({ error: "Opération inconnue" }, 400);
  }
  const estTexte = (m: unknown) => /^(texte officiel|jurisprudence)/i.test(String(m ?? ""));
  if (d.action === "lecture") {
    const { data: c } = await service.from("contenus").select("fichier, matiere").eq("id", Number(d.contenu_id)).maybeSingle();
    const lisible = estTexte(c?.matiere) || /^ouvrage/i.test(String(c?.matiere ?? ""));
    if (!c?.fichier || !lisible) return json({ error: "Contenu introuvable ou non autorisé" }, 404);
    const { data, error } = await service.storage.from("exclusif").createSignedUrl(c.fichier, 600);
    return error ? json({ error: `Stockage ${error.message}` }, 409) : json({ url: data.signedUrl });
  }
  if (d.action === "passages") {
    const nomDepot = String(d.nom ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
    const chemin = `textes/${nomDepot}.pdf`;
    const { data: fichier, error: errLecture } = await service.storage.from("exclusif").download(chemin);
    if (errLecture || !fichier) return json({ error: `Stockage ${errLecture?.message ?? "fichier absent"}` }, 404);
    let lots: { contenu_id: number; pages: string[] }[];
    try {
      lots = JSON.parse(await fichier.text());
      if (!Array.isArray(lots) || !lots.length) throw new Error();
    } catch {
      return json({ error: "Fichier JSON invalide" }, 400);
    }
    const faits: number[] = [];
    for (const lot of lots) {
      const id = Number(lot.contenu_id);
      const { data: c } = await service.from("contenus").select("matiere").eq("id", id).maybeSingle();
      if (!c || !estTexte(c.matiere) || !Array.isArray(lot.pages)) continue;
      const { error: e1 } = await service.from("passages").delete().eq("contenu_id", id);
      if (e1) return json({ error: `Base ${e1.message}`, faits }, 500);
      const pages = lot.pages.map((t) => String(t ?? "").replace(/\u0000/g, "").slice(0, 20000));
      for (let i = 0; i < pages.length; i += 100) {
        const { error } = await service.from("passages").insert(pages.slice(i, i + 100).map((texte, j) => ({ contenu_id: id, page: i + j + 1, texte })));
        if (error) return json({ error: `Base ${error.message}`, faits }, 500);
      }
      faits.push(id);
    }
    await service.storage.from("exclusif").remove([chemin]);
    return json({ contenus: faits.length });
  }
  // QCM de l'espace abonnés (voir l'en-tête) : créés en brouillon, publiés ensuite depuis l'administration
  if (d.action === "qcm") {
    const nomDepot = String(d.nom ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
    const chemin = `textes/${nomDepot}.pdf`;
    const { data: fichier, error: errLecture } = await service.storage.from("exclusif").download(chemin);
    if (errLecture || !fichier) return json({ error: `Stockage ${errLecture?.message ?? "fichier absent"}` }, 404);
    let qcms: Record<string, unknown>[];
    try {
      qcms = JSON.parse(await fichier.text());
      if (!Array.isArray(qcms) || !qcms.length) throw new Error();
    } catch {
      return json({ error: "Fichier JSON invalide" }, 400);
    }
    // Contrôle de chaque QCM : matière « QCM · … », au moins deux options par question et bonne réponse parmi elles
    const lignes = [];
    for (const [i, c] of qcms.entries()) {
      const matiere = String(c.matiere ?? "").slice(0, 80);
      let qs: { options?: unknown[]; bonne?: number; q?: string }[] = [];
      try { qs = JSON.parse(String(c.texte ?? "")).qcm.questions; } catch { /* contrôlé ci-dessous */ }
      if (!/^QCM · /.test(matiere) || !Array.isArray(qs) || !qs.length
        || qs.some((q) => !q.q || !Array.isArray(q.options) || q.options.length < 2 || !Number.isInteger(q.bonne) || q.bonne! < 0 || q.bonne! >= q.options.length)) {
        return json({ error: `QCM n° ${i + 1} invalide` }, 400);
      }
      lignes.push({ titre: String(c.titre ?? "").slice(0, 200), description: String(c.description ?? "").slice(0, 600), matiere, type: "texte",
        concours: Array.isArray(c.concours) ? c.concours.map(String) : [], texte: String(c.texte), publie: false });
    }
    const { data: crees, error } = await service.from("contenus").insert(lignes).select("id, titre");
    if (error) return json({ error: `Base ${error.message}` }, 500);
    await service.storage.from("exclusif").remove([chemin]);
    return json({ crees });
  }
  // Cartes de l'espace VIP (« Les articles à savoir par cœur ») : POST { action: "cartes", nom } lit le fichier JSON
  // déposé à textes/<nom>.pdf (tableau de cartes) et l'enregistre dans cartes_articles, une carte par fiche et référence
  if (d.action === "cartes") {
    const nomDepot = String(d.nom ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
    const chemin = `textes/${nomDepot}.pdf`;
    const { data: fichier, error: errLecture } = await service.storage.from("exclusif").download(chemin);
    if (errLecture || !fichier) return json({ error: `Stockage ${errLecture?.message ?? "fichier absent"}` }, 404);
    let cartes: Record<string, unknown>[];
    try {
      cartes = JSON.parse(await fichier.text());
      if (!Array.isArray(cartes) || !cartes.length) throw new Error();
    } catch {
      return json({ error: "Fichier JSON invalide" }, 400);
    }
    const lignes = cartes.map((c, i) => ({
      fiche: Number(c.fiche), titre_fiche: String(c.titre_fiche ?? "").slice(0, 200), matiere: String(c.matiere ?? "").slice(0, 80),
      concours: Array.isArray(c.concours) ? c.concours.map(String) : [], reference: String(c.reference ?? "").slice(0, 300),
      texte: String(c.texte ?? "").slice(0, 4000), ordre: Number(c.ordre ?? i),
    }));
    for (let i = 0; i < lignes.length; i += 100) {
      const { error } = await service.from("cartes_articles").upsert(lignes.slice(i, i + 100), { onConflict: "fiche,reference" });
      if (error) return json({ error: `Base ${error.message}` }, 500);
    }
    await service.storage.from("exclusif").remove([chemin]);
    return json({ cartes: lignes.length });
  }
  const url = String(d.url ?? ""), titre = String(d.titre ?? "").trim().slice(0, 160), matiere = String(d.matiere ?? "").trim().slice(0, 80);
  const nom = String(d.nom ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
  if (!autorise(url)) return json({ error: "Source non autorisée" }, 400);
  if (!titre || !nom || !/^(texte officiel|jurisprudence)/i.test(matiere)) return json({ error: "Titre, nom ou matière manquant" }, 400);

  // Téléchargement (redirections suivies, mais la destination finale doit rester une source autorisée)
  const rep = await fetch(url, { redirect: "follow" });
  if (!rep.ok) return json({ error: `Source ${rep.status}` }, 502);
  if (!autorise(rep.url)) return json({ error: "Redirection vers une source non autorisée" }, 400);
  const octets = new Uint8Array(await rep.arrayBuffer());
  if (octets.length > TAILLE_MAX) return json({ error: "Fichier trop lourd" }, 413);
  if (new TextDecoder().decode(octets.slice(0, 5)) !== "%PDF-") return json({ error: "Ce n'est pas un PDF" }, 415);

  const chemin = `textes/${nom}.pdf`;
  const { error: errEnvoi } = await service.storage.from("exclusif").upload(chemin, octets, { contentType: "application/pdf", upsert: false });
  if (errEnvoi) return json({ error: `Stockage ${errEnvoi.message}` }, 409);
  const concours = Array.isArray(d.concours) ? (d.concours as unknown[]).map(String).slice(0, 10) : [];
  const { data: c, error } = await service.from("contenus").insert({
    titre, description: String(d.description ?? "").slice(0, 600), type: "pdf", fichier: chemin, matiere, concours, publie: false,
  }).select("id").single();
  if (error) {
    await service.storage.from("exclusif").remove([chemin]);
    return json({ error: `Base ${error.message}` }, 500);
  }
  return json({ id: c.id, chemin, octets: octets.length });
});
