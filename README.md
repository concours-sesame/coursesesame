# Les Cours Sésame et SAJ

Site : https://coursesesame.com/

## Modifier les ouvrages, prix, avis ou FAQ

1. Tout le contenu se trouve dans `assets/js/data.js`.
   Pour ajouter un ouvrage, copiez une ligne de `OUVRAGES` et modifiez-la.
   Champs facultatifs : `"phase"` (ex. `"Présélection"`, `"Écrit"`), `"numerique":true`
   et `"extrait"` (nom d'un PDF placé dans `assets/extraits/`, proposé en extrait gratuit).
2. Régénérez les pages : `node tools/build.js`
   (met à jour l'accueil et toutes les pages générées, ainsi que `sitemap.xml`).
3. Publiez les fichiers modifiés sur la branche `main`.

Chaque ouvrage a sa page, `ouvrages/<adresse>/`, dont l'adresse est tirée du titre sans
l'édition : elle ne change pas quand l'ouvrage passe d'une édition à la suivante.

## Ajouter un sujet corrigé

1. Ajoutez sa fiche dans `contenu/sujets.js` (titre, épreuve, matière, concours, ouvrage d'origine…).
2. Placez son texte dans `contenu/sujets/<adresse>.html` : l'énoncé après `<!-- énoncé -->`,
   le corrigé après `<!-- corrigé -->`.
3. Lancez `node tools/build.js` : la page `sujets/<adresse>/` est créée et le sujet apparaît
   dans la liste, sur les pages des concours concernés et sur la page de l'ouvrage.

## Modifier les QCM

- QCM de méthode : `QCM` dans `assets/js/data.js` (page `methodes/`).
- QCM par matière : `assets/js/qcm-matieres.js` (pages `qcm/<matière>/`).
  L'ordre des réponses est mélangé à l'affichage ; `"bonne"` donne la position de la bonne
  réponse dans la liste écrite (0 = première).

## Ajouter une vidéo

1. Compressez la vidéo pour le web (720 pixels de large, lecture progressive), par exemple :
   `ffmpeg -i source.mp4 -vf scale=720:-2 -c:v libx264 -preset slow -crf 29 -maxrate 850k -bufsize 1700k -pix_fmt yuv420p -c:a aac -b:a 80k -movflags +faststart assets/video/<nom>.mp4`
2. Tirez son affiche (une image de la vidéo, 540 pixels de large, 720 pour une vidéo carrée) :
   `ffmpeg -ss 5 -i source.mp4 -frames:v 1 -vf scale=540:-2 -q:v 4 assets/img/videos/<nom>.jpg`
   Si l'image de la vidéo ne suit pas le modèle des affiches (nuit marine, emblème, surtitre or, titre), ajoutez
   plutôt la vidéo à la liste de `tools/videos/affiches.mjs`, qui compose l'affiche : `node tools/videos/affiches.mjs`.
3. Ajoutez sa fiche dans `VIDEOS` (`assets/js/data.js`) : titre, présentation, durée, format
   (`"vertical"` ou `"carre"`) et, au choix, le concours, l'ouvrage, le sujet corrigé ou la fiche méthode
   auxquels elle se rattache.
4. Lancez `node tools/build.js` : la vidéo apparaît sur l'accueil (section « En vidéo ») et sur les pages
   rattachées, avec ses données pour Google.

## Espace abonnés

- Page publique : `espace-abonnes/` (connexion, inscription, contenus exclusifs).
- Administration : `espace-abonnes/admin/` (activer les abonnements, relancer, publier les contenus).
- Téléchargements de l'administrateur : contenus d'origine sans filigrane (un par un, tout en .zip, ou les seules fiches de
  révision en .zip) ; concours blancs avec leurs corrigés en Word ou en PDF (une épreuve, une série ou tout en .zip), aux
  couleurs de la charte, fabriqués dans le navigateur par `assets/js/word.js` et `assets/js/pdf-doc.js` (logo :
  `assets/img/logo-documents.png` ; pour le PDF, pdf-lib, fontkit et les polices de `assets/vendor/polices-pdf/`).
- Tarifs affichés : `TARIFS_ABONNEMENT` dans `assets/js/data.js`.
- Base, règles d'accès et fonctions : dossier `supabase/` (voir `supabase/README.md`).
- Les contenus exclusifs ne sont jamais placés dans ce dépôt : on les dépose depuis l'administration.
- Sauvegarde de la base : requête `tools/sauvegarde.sql` (lecture seule, avec le connecteur Supabase), puis
  `python3 -I tools/sauvegarde.py <résultat> <dossier hors du dépôt>`, qui fabrique un classeur Excel lisible
  et un fichier SQL de restauration, toutes tables utiles comprises. Ces fichiers contiennent les données des abonnés :
  ne jamais les déposer ici. Avec `--drive`, il prépare aussi un CSV par tableau et la restauration en parties, que
  le connecteur Google Drive envoie dans le dossier privé « Sauvegardes coursesesame (privé) ».

## Images

- `assets/img/apercus/` : pages des extraits gratuits montrées sur les pages ouvrages
  (`<extrait>-p<numéro de page>.jpg`, 1000 pixels de large, tirées du PDF de l'extrait).
- `assets/img/ouvrages/` : image de partage de chaque ouvrage (1200 × 630), affichée quand on
  envoie le lien sur WhatsApp ou Facebook. Après l'ajout d'un ouvrage ou un changement de titre
  ou de prix : `node tools/images-partage.js` (nécessite Playwright), puis `node tools/build.js`.
  Sans image, la page utilise l'image générale du site.
- `assets/img/icone-192.png`, `icone-512.png` et `icone-masquable-512.png` : icônes du site installé sur
  l'écran d'accueil d'un téléphone (déclarées dans `manifest.webmanifest`). Tirées du logo par
  `node tools/icones-application.js` (nécessite Playwright), à relancer seulement si le logo change.

## Organisation

- `index.html` : page d'accueil. Les parties entre `<!-- partial:… -->` sont reprises
  sur toutes les pages ; celles entre `<!-- build:… -->` sont remplies par le générateur.
- `concours/`, `ouvrages/`, `sujets/`, `qcm/`, `methodes/`, `mentions-legales/` et `espace-abonnes/` : pages générées, à ne pas modifier à la main.
- `404.html` : page affichée pour une adresse inconnue, générée elle aussi. Ses liens partent de la racine du site (« / »).
- Plan du site : la date de chaque page est celle de sa dernière vraie modification, tenue dans `tools/dates-pages.json`
  par le générateur (à livrer avec les pages, ne pas la modifier à la main).
- Titres et descriptions des pages : le générateur les ramène à la longueur que Google affiche en entier
  (65 caractères pour le titre, 160 pour la description). Un titre de sujet trop long reçoit une forme courte
  dans `TITRES_SUJETS` (`tools/build.js`), un titre d'ouvrage dans `TITRES_COURTS`.
- `assets/video/` et `assets/img/videos/` : les vidéos et leurs affiches.
- Règle d'écriture : pas de tiret cadratin dans les textes. L'édition ou le tome d'un ouvrage s'écrit après une
  virgule (« Le Guide Méthodologique Magistrature, Édition 2027 »).
- `assets/js/render.js` : affichage des couvertures, fiches et packs (navigateur et générateur).
- `assets/js/app.js` : panier, filtres, test « Quel ouvrage pour moi ? », QCM, partage.
- `assets/css/style.css` : apparence (charte : bleu marine et or en aplats). Les titres sont en Source Serif 4,
  la police du nom de la maison, le texte courant en Mona Sans (direction « Édition », en fin de fichier).
- Couvertures : dans les listes, chaque ouvrage a une couverture composée (collection, titre, concours), en trois
  habillages, papier, marine et or pour les ouvrages VVIP (`coverHTML` de `render.js`). La vraie première page
  s'affiche sur la page de l'ouvrage et dans sa fenêtre.
- Listes longues : `data-repli="8"` sur une liste n'affiche que les huit premiers éléments, avec un bouton pour la
  suite (`data-repli-mobile` pour le téléphone). `data-rubriques` sur une barre de liens `.pill` et `data-rubrique`
  sur chaque groupe affichent une rubrique à la fois (fiches par matière, ouvrages par collection). Sans
  JavaScript, tout reste visible.
- Essai gratuit de l'espace abonnés : annoncé sur le site quand `ESSAI_GRATUIT` (`assets/js/data.js`) est actif ;
  l'essai lui-même est tenu par la base (voir `supabase/README.md`).
- Aucune image n'est chargée depuis un autre site : toute photographie ajoutée doit être déposée dans `assets/img/`.
