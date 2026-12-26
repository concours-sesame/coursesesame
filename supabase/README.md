# Espace abonnés (Supabase)

L'espace abonnés repose sur un projet Supabase : comptes, abonnements, contenus exclusifs et fichiers.
Le site, lui, reste une suite de pages fixes sur GitHub Pages. **Aucun contenu exclusif n'est placé
dans ce dépôt** : le dépôt est public, les contenus vivent uniquement dans Supabase.

## Sécurité

- Les règles d'accès sont dans la base (`migrations/`, à appliquer dans l'ordre). Un compte connecté ne lit les contenus et ne
  peut demander un lien vers un fichier que si son abonnement est en cours ; les brouillons restent invisibles.
- Les fonctions d'administration vérifient que l'appelant figure dans la table `admins`.
- Ouvrages complets réservés aux formules d'un mois et plus (`20261013102633_ouvrages_formules_longues.sql`) :
  un contenu dont la matière commence par « Ouvrage » n'ouvre son fichier que si la période d'abonnement en cours
  compte au moins 28 jours (`acces_ouvrages`, `fichier_autorise`). Avec une formule courte, l'ouvrage reste visible
  dans la bibliothèque avec un cadenas. Un ouvrage doit donc être saisi avec une matière « Ouvrage · … ».
- Validation en deux étapes de l'administrateur (`20261013101259_admin_double_authentification.sql`) : une fois
  activée depuis la page d'administration (code QR à scanner avec Google Authenticator ou Microsoft Authenticator),
  `est_admin()` n'est vrai qu'avec une session validée par le code (niveau `aal2` du jeton). Toutes les règles
  d'accès et fonctions d'administration en dépendent ; `admin-mot-de-passe` fait la même vérification.
  Clés de secours : la page d'administration permet d'enregistrer d'autres facteurs du même type (« Clé de
  secours … »), dont la clé est recopiée sur papier ou scannée sur un second appareil ; à la connexion, le code est
  essayé sur chaque facteur validé. Téléphone perdu : se connecter avec une clé de secours, puis retirer le téléphone
  depuis « Gérer ». Sans clé de secours : supprimer le facteur dans le tableau de bord Supabase (Authentication,
  Users, le compte, section MFA factors), puis réactiver la validation depuis la page d'administration.
- Suspension, suppression, présence et suivi en direct (`20261013180000_suspension_presence_direct.sql`) :
  `admin_suspendre` coupe l'accès sans toucher aux périodes (table `suspensions`) ; `admin_reactiver` décale les
  périodes en cours ou à venir du nombre de jours suspendus. `admin_supprimer_abonnement` marque une période (ou la
  période en cours et ses prolongations) comme supprimée (`supprime_le`, `supprime_par`) : elle est ignorée partout,
  sans être effacée. `verifier_appareil` note l'heure du dernier passage (`connexions.vu_le`), lue par
  `admin_activite`. Les tables `abonnements`, `suspensions` et `profils` sont diffusées par Supabase Realtime
  (publication `supabase_realtime`), sous les règles d'accès : seul l'administrateur reçoit les changements de tous.
- Seuls les comptes confirmés (créés par la fonction `inscription`) reçoivent un profil.
- La clé publique du projet (dans `assets/js/espace-config.js`) n'est pas secrète. La clé secrète
  (`service_role` ou `sb_secret_…`) ne doit **jamais** apparaître dans le site.
- Les vidéos s'ouvrent par des liens temporaires (4 heures), avec le nom et le téléphone de l'abonné en
  surimpression. Les PDF se lisent dans la page seulement (pages dessinées en image avec ce nom incrusté, et une
  signature répétée sur toute la page : nom, téléphone, e-mail, date et heure de lecture) : pas de bouton de
  téléchargement, ni de copie, de sélection, de clic droit ou d'impression ; lien de 60 secondes. Les fiches et QCM
  portent la même signature répétée. Le contenu est voilé dès que la page perd le premier plan (outil de capture,
  autre application) ; la touche Impr. écran vide le presse-papiers. Aucune de ces mesures n'empêche une capture
  faite par le téléphone ou l'ordinateur : elles la découragent et la rendent traçable.
- Un compte ne s'utilise que sur un appareil à la fois (`20261012225803_un_appareil_a_la_fois.sql`) : après une
  connexion, le site enregistre la session (`prendre_appareil`) dans la table `connexions`, et seule la dernière
  session enregistrée donne accès aux contenus et aux fichiers (`abonnement_actif`). L'ancien appareil est
  déconnecté à sa prochaine action, ou dans la minute (`verifier_appareil`). Les administrateurs ne sont pas
  concernés. La page d'administration signale les comptes utilisés sur 3 appareils ou plus en 7 jours.

## Fonctions

- `functions/inscription` : crée un compte confirmé (le site n'envoie pas d'e-mails), au plus 60 par heure
  et par adresse IP (les clients d'un même opérateur mobile, ou d'une même salle de cours, partagent souvent
  une adresse). À déployer **sans** vérification de jeton.
- `functions/admin-mot-de-passe` : mot de passe provisoire donné par l'administrateur. Déployée sans
  vérification de jeton par la plateforme : la fonction vérifie elle-même la session de l'appelant,
  puis qu'il figure dans la table `admins`.
- `functions/agent-revision` : agent de révision (rédaction intégrale ou correction notée sur 20 d'un cas
  pratique, d'une dissertation ou d'un commentaire d'article). Déployée sans vérification de jeton : la
  fonction vérifie la session, l'abonnement (formules d'un mois et plus), l'appareil, le quota et le plafond
  de dépense du mois (`agent_reglages`). Elle cherche les passages utiles dans `passages` (texte des contenus,
  préparé depuis l'administration), lit la méthode dans `agent_consignes` (réservée à l'administrateur,
  jamais dans ce dépôt public) et appelle l'API d'Anthropic avec le secret `ANTHROPIC_API_KEY`. Seuls le
  sujet, la copie et les passages sont transmis, jamais le nom, l'e-mail ou le téléphone de l'abonné.
  Chaque demande est enregistrée dans `agent_echanges` (historique de l'abonné, coûts pour l'administrateur).
- `functions/pages` : seule porte d'accès des abonnés aux PDF (les règles de `storage.objects` ne leur ouvrent plus
  que les vidéos, par `fichier_direct_autorise`). Déployée sans vérification de jeton : la fonction vérifie la session,
  l'appareil et le droit de lire le document (`fichier_autorise`, avec le jeton de l'abonné). Elle découpe le document
  en morceaux de 20 pages (`exclusif/pages/<contenu>/<empreinte du fichier>/<n>.pdf`, préparés à la première lecture),
  imprime la signature de l'abonné sur la page puis la transforme en image (PDFium en WebAssembly, chargé depuis
  jsDelivr et contrôlé par son empreinte SHA-256) : le filigrane fait partie des pixels. Il tient sur deux lignes :
  nom, téléphone et e-mail, puis « compte XXXXXXXX » (les huit premiers signes de l'identifiant du compte, que la
  recherche de l'administration retrouve) et la date. Lecture à l'écran : 300 pages
  différentes par jour (`noter_page_lue`, table `pages_lues`). Téléchargement : réservation par `reserver_telechargement`
  (sur 30 jours glissants, 20 pages en tout et 5 pages par document, valeurs données par `telechargement_limites`, table `telechargements`), puis chaque page
  réservée livrée en PDF image pendant 30 minutes. Nombre de pages gardé dans `documents_pages`.
  Gros ouvrage (plus d'un millier de pages, que la fonction ne peut pas ouvrir dans son temps de calcul) : découper
  les morceaux d'avance avec pdf-lib (même découpage que `morceau()` de `rendu.ts`), les réunir en un lot (format de
  `tiktok-depot`, chemins `<n>.pdf`), le déposer par `import-texte` (`televersement`), le déballer par `tiktok-depot`
  `{ nom, morceaux: <contenu> }`, et remplir `documents_pages` à la main. Exemple : contenu n° 553, Code de procédure
  pénale commenté (1 419 pages, 71 morceaux).
- `functions/telechargement` : fermée le 19 octobre 2026 (réponse 410), remplacée par `pages`.
- `functions/emails` : e-mails aux abonnés par Brevo, depuis infos@coursesesame.com (secret `BREVO_API_KEY`).
  Déployée sans vérification de jeton. La tâche planifiée `emails-abonnes` (pg_cron, toutes les 15 minutes) l'appelle
  avec une clé gardée dans le coffre (Vault, `emails_planif`), vérifiée par `emails_verifier_planif`. La base prépare la
  file (`emails_file`) : bienvenue au premier abonnement, rappels 7 et 3 jours avant la fin d'un abonnement non
  prolongé, relance d'inactivité (abonné en cours sans passage depuis 5 jours, entre 9 h et 20 h, une par semaine au
  plus, jamais un jour d'annonce ni dans les 3 derniers jours ; dernier passage lu dans `connexions.vu_le`),
  annonce quotidienne (à partir de 9 h) des contenus mis en ligne, aux abonnés en cours qui ne l'ont pas refusée
  (`profils.emails_nouveautes`, lien de désinscription par `profils.jeton_emails`). Rien ne part tant que
  `emails_reglages.actif` est faux (onglet « E-mails » de l'administration). Chaque envoi est noté dans `emails_envoyes`,
  dont la clé unique empêche les doublons.

- `functions/import-texte` : versement des textes officiels (voir l'en-tête du fichier), appelable par la base seule
  (clé `textes_import` du coffre). Actions : téléchargement depuis une source officielle, `televersement` (adresse de
  dépôt signée), `epreuves_blanches` (chargement des concours blancs), `lecture` (adresse de lecture de dix minutes d'un
  PDF « Texte officiel » ou « Jurisprudence ») et `passages` (remplace le texte, page par page, de ces contenus).
  Le texte des textes officiels est ainsi préparé hors du navigateur : extraction par `pdftotext`, reconnaissance de
  caractères Tesseract (français) pour les pages scannées, puis `refresh materialized view public.passages_lexiques`.
  Entretien du stockage (action `stockage`) : `alleger` efface, par lots de 40 documents, les morceaux de lecture que
  personne n'a ouverts depuis 14 jours (`documents_dormants`, ouvrages de plus de 700 pages exclus) ; `pages` les refait
  à la lecture suivante. À relancer quand la place manque. `supprimer` n'accepte un fichier de `copies/<compte>/` que si
  le compte n'existe plus.
- Textes de loidici.biz : `sources_loidici` (table privée, 5 879 pages relevées le 27 octobre 2026 par pg_net, voir la
  migration `20261027150000_sources_loidici.sql`), pour la rédaction des fiches de révision (`tools/fiches/README.md`).
  Recherche : `select id, titre from sources_loidici where to_tsvector('french', titre || ' ' || texte) @@ websearch_to_tsquery('french', '…')`.
- `functions/facebook` : publication sur la page Facebook « LES Cours Sesame et Saj » (voir l'en-tête du fichier),
  appelable par la base seule (même clé `textes_import`). Actions : `verifier`, `televersement` (image
  `exclusif/facebook/<nom>.png`, ou lot `facebook/lots/<nom>.pdf`), `deballer` (images d'un lot), `plan` (lignes d'un lot), `publier` (tout de suite ou programmé, avec lien, image, carrousel ou vidéo du site),
  `planif`, `essai`, `programmes`, `statistiques`, `supprimer`. Plan de publication : table `facebook_publications`
  (une ligne par post, `prevue_le`, `statut` programmee, publiee, erreur ou manquee), publiée à l'heure par la tâche
  pg_cron `facebook-publications` (toutes les cinq minutes, action `planif`). La clé permanente de la page est le secret
  des fonctions `FB_PAGE_TOKEN` (application Meta « Sésame Publication », cas d'utilisation « Tout gérer sur votre
  Page », autorisations `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`, `read_insights`).
- Recherche dans les textes : `rechercher_textes` (abonnés en cours et administrateur) cherche dans `passages`, pour
  les seuls contenus « Texte officiel » et « Jurisprudence », et renvoie un court extrait par page trouvée. Elle ne
  donne des résultats qu'après « Préparer le texte pour l'agent de révision » dans l'administration.
- Parrainage : `profils.code_parrain` (6 caractères, créé à l'inscription), `profils.parrain_id` (enregistré par
  `functions/inscription` à partir du code saisi ou du lien `espace-abonnes/?parrain=CODE`). Au premier abonnement
  payé du filleul, le déclencheur `abonnements_parrainage` offre 7 jours au parrain (période à 0 FCFA, moyen
  « Parrainage », à la suite de son abonnement) et l'inscrit dans `parrainages` (une récompense par filleul).
  Pour annuler une récompense abusive : supprimer cette période depuis l'administration.
- Concours blanc : tables `concours_blancs` (créées et publiées par l'administrateur, onglet « Concours blancs ») et
  `copies_blanc`. `mes_concours_blancs` ne livre le sujet qu'à partir de l'heure du début ; `enregistrer_copie_blanc`
  accepte la copie jusqu'à 5 minutes après la fin, puis la fige une fois rendue ; `noter_copie_blanc` ne retient la note
  de l'agent que si la correction porte exactement sur le sujet et la copie rendue. Classement anonyme (rang, nombre de
  copies notées, moyenne, meilleure note).
  Concours blancs en accès libre (page `concours-blancs/`) : table `epreuves_blanches`, une ligne par épreuve (concours, série, ordre). Concours : `magistrature`, puis `greffe_cs`, `greffe_cms` et `greffe_cm` pour les trois cycles de l'École des greffes, et `penitentiaire_cs`, `penitentiaire_cms` et `penitentiaire_cm` pour ceux de l'École du personnel pénitentiaire (les identifiants `eppjej_cs`, `eppjej_cms` et `eppjej_cm` sont prêts pour l'EPPJEJ). Épreuves propres au pénitentiaire : `systeme_penitentiaire` (droit pénitentiaire), `administration_penitentiaire` et `etude_texte` (cycle moyen) ; l'intitulé affiché est la colonne `titre`. Les épreuves `preselection` et `informatique` sont en vrai ou faux (sujet et corrigé en JSON). Chargement par la fonction `import-texte` (action `epreuves_blanches`).
  Chaque épreuve peut être rattachée à un corrigé-type (`concours_blancs.corrige_id`, contenu programmé pour paraître à
  la fin de l'épreuve) ; `corrige_blanc` ne le livre qu'après la fin. Les corrigés se rattachent en SQL pour l'instant.
- Sauvegarde automatique : `sauvegardes.prendre()`, chaque dimanche à 3 h (pg_cron `sauvegarde-hebdomadaire`), copie
  les tables utiles dans `sauvegardes.instantanes` (schéma privé, 8 emplacements réutilisés à tour de rôle), sans les
  adresses IP, les jetons TikTok, les clés de notification, les visites, les clics ni les textes que l'on sait refaire.
  Protège contre une erreur de manipulation, pas contre la perte du projet (voir la sauvegarde du README principal).

## Mise en service (faite le 9 octobre 2026)

Projet `iyftcjszvnaaakirlsdd`, région Paris (eu-west-3).

1. Créer le projet Supabase, région Europe (les mentions légales l'indiquent).
2. Appliquer les fichiers de `migrations/`, dans l'ordre.
3. Déployer les deux fonctions.
4. Renseigner l'adresse du projet et la clé publique dans `assets/js/espace-config.js`.
5. Créer le compte de l'administrateur sur la page « Espace abonnés » du site, puis exécuter :
   `insert into public.admins (user_id) select id from auth.users where email = 'adresse@exemple.com';`

## Alertes du conseiller Supabase

Le tableau de bord signale quelques points qui sont voulus :

- `journal_inscriptions` sans règle d'accès : seule la fonction `inscription` (clé secrète) s'en sert.
- `connexions` sans règle d'accès : seules les fonctions `prendre_appareil`, `verifier_appareil` et
  `admin_appareils` s'en servent.
- `apercu_contenus` appelable sans connexion : elle ne renvoie que les titres, descriptions, types, matières et
  concours des contenus publiés (jamais un fichier, un texte ou un lien), au plus 1 000. La page de l'espace
  abonnés s'en sert pour la liste « Au programme », rangée par rubrique.
- Fonctions appelables par les comptes connectés : celles d'administration vérifient `est_admin()`,
  les autres ne renvoient que la situation du compte qui les appelle.
- Protection contre les mots de passe divulgués : option de l'offre Pro.

En cas de souci, les erreurs inattendues des deux fonctions apparaissent dans leurs journaux (Edge Functions, Logs).

Connexions : Supabase en accepte par défaut 150 toutes les 5 minutes depuis une même adresse, ce qui suffit
pour une salle de cours (plafond réglable dans Authentication, Rate Limits).

## Gestion courante

Tout se fait depuis `espace-abonnes/admin/` : activer ou prolonger un abonnement après paiement,
relancer sur WhatsApp, donner un mot de passe provisoire, ajouter et publier les contenus.

## Limites de l'offre gratuite de Supabase

50 Mo par fichier, 1 Go de fichiers, 5 Go de téléchargement par mois (environ 900 visionnages de vidéos
de 5 Mo), et mise en pause du projet après une semaine sans activité. Au-delà, l'offre Pro.

La mise en pause est évitée par la tâche GitHub `.github/workflows/eveil-espace-abonnes.yml`, qui interroge la
base chaque matin (onglet Actions du dépôt, « Éveil de l'espace abonnés »). GitHub suspend les tâches planifiées
d'un dépôt resté 60 jours sans modification : il suffit alors de la réactiver dans l'onglet Actions. Si le projet
est tout de même en pause, le relancer depuis le tableau de bord Supabase (Restore project).

## Essai gratuit et mesure des clics (migration `20261111120000_essai_gratuit_et_clics.sql`)

**Essai gratuit.** Tout nouvel inscrit peut ouvrir lui-même, une fois, un essai de l'abonnement normal depuis son
espace (bouton « Commencer l'essai gratuit », fonction `demarrer_essai`). L'essai est une ligne de `abonnements` de
montant 0 et de moyen « Essai gratuit », du jour même au lendemain : toutes les règles d'accès s'appliquent sans
changement. Il n'ouvre ni l'espace VIP, ni les ouvrages complets, ni les corrigés des concours blancs, ni le
téléchargement de pages (`telechargement_limites_de` renvoie 0). Un essai par compte (index unique) et par numéro de
téléphone (`norm_telephone`). Il ne déclenche ni la récompense de parrainage, ni l'e-mail de bienvenue, ni la
validation d'une demande d'activation en attente ; la relance des inscrits jamais abonnés continue après l'essai.

Réglages : table `essai_reglages` (une ligne). L'administrateur met fin à l'essai, ou le propose de nouveau, depuis
l'administration, onglet Abonnés, bloc « Essai gratuit » (fonction `admin_regler_essai`, migration
`20261112090000_essai_gratuit_administration.sql`). Le même bloc arrête les essais en cours et affiche les essais
ouverts, en cours et devenus abonnés payants (`admin_essai`). L'annonce du site suit ce réglage sans régénérer les
pages : chaque mention existe en deux versions (`data-si-essai`, `data-si-sans-essai`) et `assets/js/essai.js` lit
`essai_ouvert()` (réponse gardée dix minutes par navigateur). `ESSAI_GRATUIT` dans `assets/js/data.js` ne sert qu'à
retirer toute mention de l'essai des pages générées. `jours` règle la durée (1 par défaut, 7 au plus) ; le site
annonce « 24 heures », à corriger dans `ESSAI_GRATUIT.duree` si la durée change.

Suivre les essais : `select * from abonnements where moyen = 'Essai gratuit' order by cree_le desc;`

**Clics.** `assets/js/visite.js` enregistre, avec l'identifiant anonyme des visites, les clics qui mènent à une
commande ou à un compte : `whatsapp`, `panier`, `compte`, `essai`, `formules`, `extrait` (fonction `enregistrer_clic`,
table `clics`, 180 jours, aucun droit direct). Exemple, les pages qui déclenchent le plus de clics WhatsApp :
`select page, count(*) from clics where action = 'whatsapp' and quand > now() - interval '30 days' group by 1 order by 2 desc;`

## Accès offert sans VIP (migration `20261117120000_acces_particuliers.sql`)

- Table `acces_particuliers` : pour un abonné en formule normale, `copies` ouvre la copie corrigée du mois et `ouvrages` ouvre les ouvrages complets, sauf les ouvrages réservés au VIP (fonction `ouvrage_reserve_vip`) : les Codes commentés (titre « …, ouvrage VVIP »), les Annales, Le concours de la magistrature en 1200 dissertations corrigées, Le concours de la magistrature en 2000 articles commentés et le Guide méthodologique magistrature (migration `20261117150000_ouvrages_vip_seul.sql`).
- L'accès ne vaut que pendant un abonnement en cours et jusqu'à `jusqu_au` (sans date : sans limite).
- Contrôles : `fichier_autorise`, `deposer_copie_vip` et la règle de stockage « exclusif : copies VIP, dépôt ».
- Administration : bouton « Offrir copie et ouvrages » sur la fiche de l'abonné (fonction `admin_acces_particulier`), jusqu'à la fin de l'abonnement en cours.

## Accès associé (migration `20261225210000_acces_associes.sql`)

- Table `associes` : un compte sans abonnement ouvre, sans date de fin, tous les ouvrages (y compris ceux réservés au VIP), les fiches, les QCM, les vidéos, les textes officiels, les plans, les méthodes et le recueil de corrigés de la magistrature (`contenu_associe`, migrations `20261225220000_associes_contenus_et_telechargements.sql` et `20261226003000_associes_plans_et_methodes.sql`). `abonnement_actif()` reste faux, donc rien d'autre ne s'ouvre (jurisprudence, autres corrigés, copies, concours blancs, agent, administration).
- Téléchargement d'un associé : 20 pages par jour et 100 par semaine, du lundi au dimanche, tous documents confondus (`telechargement_associe`). Les textes officiels se téléchargent aussi page par page, dans cette limite.
- Affichage : `espace.js` pose une marque sur l'appareil de l'associé et `assets/js/associe.js` masque sur tout le site les rubriques fermées (menus, sections, recherche) ; leurs adresses et celle de l'administration renvoient à l'espace. La marque part à la déconnexion ou au retrait de l'accès.
- Lien direct vers une rubrique de la bibliothèque, pour tout compte : `espace-abonnes/#ouvrages`, `#fiches`, `#videos`, `#plans`, `#textes`… Il est retenu pendant la connexion.
- Suivi : l'onglet En direct montre pour chaque associé sa présence, le dernier document ouvert, les pages lues du jour, les ouvertures et les téléchargements des 7 derniers jours (tables `connexions`, `lectures`, `pages_lues`, `telechargements`).
- Administration : bouton « Donner l'accès associé » ou « Retirer l'accès associé » sur la fiche du compte (fonction `admin_acces_associe`), inscrit au journal.
- Un associé ne reçoit pas les relances d'inscription et ne peut pas ouvrir l'essai gratuit.

## Annonce des nouveautés le jeudi (migration `20261117130000_nouveautes_le_jeudi.sql`)

- L'e-mail des nouveautés part le jeudi à partir de 9 h et regroupe les mises en ligne depuis la dernière annonce ; le récapitulatif part le lundi.
- La relance d'inactivité garde sa règle : elle ne part que les jours sans aucune nouveauté depuis la dernière annonce.
- E-mail « Un accès offert dans votre espace abonnés » (type `acces_offert`, fonction `emails_file_offert`, migration `20261117160000_email_acces_offert.sql`) : il part dans les 15 minutes qui suivent l'ouverture d'un accès offert, avec la liste des ouvrages ouverts.

## Audit de sécurité du 29 novembre 2026 (migration `20261129120000_audit_securite.sql`)

- Quinze scénarios d'attaque testés avec l'identité d'un abonné ordinaire : aucune lecture des données d'un autre compte, aucune écriture hors de ses propres réglages, aucune fonction d'administration ouverte, aucun fichier réservé lisible sans droit.
- Dépôt des copies VIP limité aux fichiers `.pdf`, `.jpg`, `.jpeg` et `.png`.
- Droits d'écriture retirés aux rôles publics sur `acces_particuliers`, et `TRUNCATE` retiré sur toutes les tables du schéma public.
- Le montant d'une demande d'activation est déclaré par l'abonné : l'administration affiche désormais le prix de la formule quand il diffère.

## Suppression du compte à la demande de l'abonné (migration `20261129130000_suppression_compte.sql`)

- L'abonné demande la suppression dans « Mon compte » (`demander_suppression_compte`, table `demandes_suppression`) et peut l'annuler (`annuler_suppression_compte`).
- L'administrateur la voit en tête de l'onglet Demandes et l'exécute (`admin_supprimer_compte_demande`) au plus tard 30 jours après, comme le promet la politique de confidentialité : les fichiers `copies/<abonné>/` sont effacés par l'interface de stockage, puis le compte et tout ce qui s'y rattache, par cascade.
- Les paiements sont d'abord recopiés dans `paiements_archives`, sans nom, sans coordonnées et sans identifiant, pour la comptabilité.
- Alerte e-mail à l'administrateur à chaque nouvelle demande de suppression (type `alerte_suppression`, migration `20261129140000_alerte_suppression.sql`, modèle `alerteSuppression` de la fonction `emails`, version 21).

## Corrections de l'audit du 24 décembre 2026 (migration `20261224110000_corrections_audit.sql`)

- Pannes réparées. L'annonce du jeudi et le réglage de l'essai gratuit échouaient sans bruit, car l'interface refuse un `UPDATE` sans condition (extension `safeupdate`). La relance d'inactivité ne partait plus. Le formulaire de la lettre d'information était refusé par une contrainte de `prospects`.
- Compteurs publics plafonnés : 200 visites par minute, 10 000 par jour et 600 000 lignes (`enregistrer_visite`), 40 clics par heure et par visiteur, 60 par minute, 2 000 par jour et 200 000 lignes (`enregistrer_clic`). Au-delà, la mesure s'arrête sans gêner la page.
- Adresse IP des formulaires (`inscription`, `fiche-offerte`, `mot-de-passe-oublie`) : lue dans l'en-tête posé par l'hébergeur, que le visiteur ne peut pas falsifier. Elle est effacée au bout d'un jour par la tâche pg_cron `effacement-adresses-ip`.
- Copies VIP : 10 Mo par fichier, 16 fichiers et 50 Mo sur 30 jours glissants (`copie_vip_acceptee`, dans la règle de stockage du dépôt). Le site réduit les photos avant l'envoi.
- Ancienne identité : à chaque changement de prénom, de nom ou de téléphone, le déclencheur `profils_garder_ancien` garde la précédente dans `profils_anciens` (lecture réservée à l'administrateur, dix par jour au plus, effacée avec le compte).
- Sauvegarde : `tools/sauvegarde.sql` et `sauvegardes.prendre()` couvrent les mêmes tables. Toute nouvelle table à garder s'ajoute aux deux, ainsi qu'à la liste `AUTRES` de `tools/sauvegarde.py`, qui donne l'ordre de restauration.
