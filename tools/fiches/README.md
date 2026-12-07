# Fiches de révision

Série de fiches courtes, une notion par fiche, publiées en PDF dans l'espace abonnés (rubrique « Fiches de révision »,
matière `Fiches · <matière>`). Objectif : 1 000 fiches. Les visiteurs non abonnés en voient les titres, avec un cadenas,
dans l'aperçu « Au programme » de la page Espace abonnés (`apercu_contenus`) ; seuls les abonnés les ouvrent.

**Le texte des fiches n'est pas dans ce dépôt, qui est public.** Les sources Markdown sont gardées dans le stockage
privé `exclusif`, en archives `textes/sources-fiches-NNNN-NNNN.pdf` (un `.tar.gz` sous ce nom, déposé par l'action
`televersement` de `import-texte`). Les fiches 1 à 100 sont dans `textes/sources-fiches-0001-0100.pdf` ; à partir de la fiche 101, une archive par série de dix
(`textes/sources-fiches-0101-0110.pdf`, etc.), avec le registre des contrôles à l'écran (`controle-ecran.txt`).

## Format d'une fiche (`NN.md`)

```
numero: 1
titre: Le principe de légalité des délits et des peines
matiere: Droit pénal général
concours: infj, greffe, penitentiaire, eppjej, ena
sources: Constitution du 8 novembre 2016, article 7 ; Code pénal (loi n° 2019-574 du 26 juin 2019), articles …
note: (facultatif) mention de bas de fiche remplaçant celle par défaut, par exemple pour le Code civil
---
## 1. L'essentiel en une phrase
…
```

Corps : titres `##`, paragraphes, listes `- ` et `1. `, citations `> ` (une ligne par alinéa), tableaux `| … |`,
`**gras**`, `*italique*`. Plan : l'essentiel, les textes cités mot pour mot, conditions et effets, exemples (noms
inventés), pièges des correcteurs, à l'écrit, testez-vous avec corrigé.

## Règles de rédaction

- Rien qui ne soit lu dans un texte : chaque citation entre « » est vérifiée dans le texte officiel (`passages`) ;
  pour une disposition modifiée, dans la loi modificative. Les textes de loidici.biz (`sources_loidici`, table privée)
  servent à trouver et à suivre les modifications, pas de source de citation : le site ajoute parfois une virgule ou
  un chiffre entre parenthèses, et ses pages consolidées ne suivent pas toujours les lois modificatives.
- Pas de tiret cadratin ni demi-cadratin, pas de date d'arrêt du droit, pas de jurisprudence non lue.
- Pièges relevés en vérifiant : loidici ajoute des chiffres entre parenthèses (« soixante (60) ans ») absents du Journal
  officiel, a perdu un mot à l'article 95 du Code de procédure pénale (« à titre de simple renseignement ») et n'a pas
  reporté la loi de 2021 dans sa page de l'article 107 du Code pénal. Le Code civil n'étant pas dans l'espace, il est cité
  dans sa rédaction applicable (note de bas de fiche adaptée), en évitant les alinéas dont la version ivoirienne est
  incertaine (article 1384, alinéa 4).
- Pour les textes absents de loidici ou dont loidici n'a qu'une version ancienne (loi de 2018 sur l'état civil, loi de 2023
  sur les majeurs protégés, AUPSRVE de 2023, AUA de 2017), la lecture se fait directement dans `passages`. L'OCR y est
  parfois bruité (« fans » pour « faits », colonnes entremêlées) : un écart à la vérification se contrôle à l'écran avant
  de conclure. Quand le Journal officiel contient lui-même une coquille (numérotation « 1°, 2°, 2° » de l'article 308 du
  Code pénal), la citation la reproduit et le signale.
- Une loi temporaire dont le maintien en vigueur n'est pas établi (loi n° 2018-863 sur la procédure spéciale de
  déclaration de naissance) ne fait pas l'objet d'une fiche.

## Vérification des citations (à partir de la fiche 101)

Le texte officiel est lu dans le PDF du Journal officiel lui-même : l'action `lecture` de `import-texte` donne une adresse de
dix minutes, et `pdftotext` en tire le texte (identique à `passages`, reconnaissance de caractères comprise).

```
python3 tools/fiches/articles.py <texte.txt> 37-50 106              # lire les articles officiels pour rédiger
python3 tools/fiches/verifier_citations.py <NNN.md> <texte.txt> …   # chaque « … » : article où elle se lit, ou ABSENTE
```

La comparaison ignore accents et ponctuation et corrige les confusions courantes de la reconnaissance (« Ie », « it »,
« II », « contr6le ») ; elle donne pour chaque citation le ou les articles où elle se lit, ce qui contrôle aussi le numéro
cité. Une citation ABSENTE se contrôle à l'écran sur l'image de la page (`pdftoppm`) et se note dans `controle-ecran.txt`.

Constitution (fiches 142 à 150) : le PDF « texte d'origine » de la base (contenu 91) était un document Word sans origine
sûre, qui s'écartait du texte officiel sur une cinquantaine d'articles ; il a été remplacé le 3 novembre 2026 par le projet
de loi officiel du Gouvernement du 12 octobre 2016 (`textes/constitution-2016-projet-officiel.pdf`, passages de recherche
refaits). Le texte de 2016 est lu dans ce projet de loi, adopté par référendum ; les articles réécrits en 2020 sont transcrits sur
l'image du Journal officiel du 19 mars 2020, ceux de 2023 sur le Journal officiel du 9 août 2023 (articles 179 à 182
abrogés). Le texte consolidé et la transcription sont archivés avec les sources des fiches 141 à 150.

## Fabrication et publication

```
python3 tools/fiches/rendu.py <dossier>             # NN.md -> NN.html (polices et logo du site)
node tools/fiches/pdf.js <dossier>                  # NN.html -> NN.pdf (A4, pied de page paginé)
node tools/fiches/pdf.js <dossier> 10,12 0.96       # resserre les fiches dont la dernière page serait presque vide
                                                    # (0.93 si 0.96 ne suffit pas, comme pour la fiche 65)
```

Avant publication, chaque PDF peut être repassé dans la chaîne du lecteur de l'espace (pdf-lib puis PDFium, comme la
fonction `pages`) pour s'assurer qu'il s'affiche. Un fichier déjà publié ne se remplace pas : on dépose `fiche-NNNN-v2`
et on met à jour `contenus.fichier`.

Puis, pour chaque fiche : adresse de dépôt `import-texte` `{ action: "televersement", nom: "fiche-NNNN" }`, envoi du
PDF (`PUT`, `Content-Type: application/pdf`), et ligne `contenus` : titre `Fiche n° N · <titre>`, type `pdf`, fichier
`textes/fiche-NNNN.pdf`, matière `Fiches · <matière>`, concours, `publie = true`. L'annonce aux abonnés part avec
l'e-mail quotidien des nouveautés.

## Vitrine publique (fiches/)

Chaque fiche publiée a une page publique `fiches/NNN-titre/` : titre, « L'essentiel en une phrase », sources et plan,
le reste étant réservé aux abonnés. Après une nouvelle série, régénérer les données puis le site :

```
python3 tools/fiches/vitrine.py <dossier des sources>   # -> contenu/fiches.js (seulement ce que la vitrine affiche)
node tools/build.js
```

## Fiches publiées

| N° | Thème | Contenus |
|---|---|---|
| 1 à 12 | Droit pénal général : légalité, élément moral, tentative, auteur et complice, légitime défense, ordre de la loi, état de nécessité, imputabilité, excuses, récidive, concours d'infractions, immunité familiale | 147 à 158 |
| 13 à 17 | Droit pénal spécial : escroquerie, abus de confiance, meurtre et assassinat, violences volontaires, violences domestiques et viol | 159 à 163 |
| 18 à 28 | Procédure pénale : actions publique et civile, extinction, police judiciaire, enquête préliminaire, flagrance, garde à vue, juge d'instruction, détention préventive, CRPC, appel et opposition, pourvoi | 164 à 174 |
| 29 à 35 | Famille : mariage (formation, effets), filiation, autorité parentale, tutelle, adoption, successions | 175 à 181 |
| 36 à 40 | Obligations : validité du contrat, vices du consentement, responsabilité du fait personnel, commettant, répétition de l'indu | 182 à 186 |
| 41 à 46 | Institutions : ordres de juridiction, Cour de cassation, Conseil d'État, recours pour excès de pouvoir, Conseil constitutionnel, révision de la Constitution | 187 à 192 |
| 47 à 50 | OHADA : commerçant, bail à usage professionnel, SARL, injonction de payer | 193 à 196 |
| 51 à 66 | Pénal : vol, recel, association de malfaiteurs, omission de porter secours, faux, circonstances atténuantes, classification, loi pénale dans le temps et dans l'espace, peines principales, peines complémentaires et confiscation (2024), mesures de sûreté, sursis, grâce et prescription de la peine, personnes morales, mineur | 197 à 212 |
| 67 à 78 | Procédure pénale : ministère public, contrôle judiciaire, chambre d'instruction, tribunal criminel, contumace, saisine du tribunal correctionnel, casier judiciaire, réhabilitation, libération conditionnelle, juridictions pour mineurs, révision, nullités | 213 à 224 |
| 79 à 86 | Personnes et famille : actes de l'état civil, rectification et jugements supplétifs, émancipation, communauté de biens, séparation de biens, option successorale, partage, majeurs protégés | 225 à 232 |
| 87 à 89 | Institutions : indépendance et statut du magistrat, Conseil supérieur de la magistrature, Haute Cour de justice | 233 à 235 |
| 90 à 100 | OHADA : fonds de commerce et location-gérance, vente du fonds, vente commerciale, cautionnement, hypothèque, gage, saisie-attribution, saisie-vente, redressement et liquidation, conciliation et règlement préventif, arbitrage | 236 à 246 |
| 101 à 110 | Sociétés commerciales (AUSCGIE) : contrat de société, apports, société en formation, nullités, dissolution, SNC, SCS, société anonyme, direction de la SA, commissaire aux comptes | 312 à 321 |
| 111 à 120 | Sociétés commerciales (AUSCGIE) : abus de majorité et de minorité, responsabilité des dirigeants, SA avec administrateur général, assemblées de SA, SAS, décisions de SARL, GIE, fusion et scission, société en participation et société de fait, conventions réglementées | 322 à 331 |
| 121 à 130 | Sûretés (AUS) : notion et agent des sûretés, garantie autonome, droit de rétention, réserve de propriété, propriété cédée en garantie, nantissement de créance et de compte, nantissement du fonds de commerce, privilèges, ordre de distribution, hypothèque judiciaire conservatoire | 332 à 341 |
| 131 à 140 | Procédures collectives (AUPC) : organes, période suspecte, production et vérification des créances, salariés, bailleur, coobligés et conjoint, revendications, contrats en cours, concordat de redressement, liquidation des biens, comblement du passif et extension, faillite personnelle et réhabilitation | 342 à 351 |
| 141 à 150 | Banqueroute (AUPC) ; Constitution : droits civils et politiques, droits économiques et sociaux, devoirs, État et souveraineté, Président (élection, pouvoirs), vice-Président, Gouvernement, Parlement | 352 à 361 |
| 151 à 160 | Constitution : domaine de la loi et lois organiques, ordonnances et état de siège, procédure législative, lois de finances, communication et contrôle, traités, Conseil économique et Médiateur, collectivités territoriales et chefferie ; successions : administration et succession vacante, salaire différé et partage d'ascendant | 555 à 564 |
| 161 à 164 | OHADA : registre du commerce et du crédit mobilier, entreprenant, intermédiaires de commerce (AUDCG) ; saisies conservatoires (AUPSRVE révisé de 2023) | 578 à 581 |
| 165 à 191 | Pénal spécial : génocide et crimes contre l'humanité, trahison et espionnage, attentat et complot, bandes armées et insurrection, agression et mercenariat, attroupements et manifestations, groupes de combat, cultes et morts, mendicité et charlatanisme, infractions électorales, abus d'autorité, outrages et violences envers les autorités, rébellion, faux témoignage, usurpation de fonctions, infractions par système d'information, homicide involontaire, infanticide, abandon d'enfant, enlèvement de mineur, séquestration, esclavage, dénonciation calomnieuse et secret professionnel, violation de domicile, abandon de famille et bigamie, extorsion et chantage, destructions et incendies | 582 à 608 |
| 192 à 228 | Procédure pénale : principes directeurs, avocat pendant l'enquête, plainte avec constitution de partie civile, transports et perquisitions, témoins devant le juge d'instruction, mandats, commission rogatoire, expertise, dessaisissement, non-lieu et charges nouvelles, appel des ordonnances, fonctionnaires à pouvoirs de police judiciaire, appréhension et découverte de cadavre, audience correctionnelle, comparution du prévenu, partie civile à l'audience, preuve, témoins à l'audience, jugement correctionnel, frais et restitutions, simple police, citations et significations, juridictions spécialisées, faux, dépositions des ministres, règlement de juges et renvois, récusation, infractions d'audience, préfets et officiers de police judiciaire poursuivis, infractions commises à l'étranger, exécution des sentences, établissements pénitentiaires, juge de l'application des peines, contrainte par corps, recouvrement des amendes, mineurs victimes, poursuite et garde à vue des mineurs | 609 à 645 |
| 229 à 268 | Droit constitutionnel : définition et sources, notion de Constitution, hiérarchie des normes, pouvoir constituant originaire et dérivé, Constitutions de la Côte d'Ivoire, État et éléments constitutifs, souveraineté, État unitaire et décentralisation, fédéralisme et confédération, État de droit, séparation des pouvoirs, séparation souple et rigide, régime parlementaire, parlementarisme rationalisé, régime présidentiel, semi-présidentiel et cohabitation, régime ivoirien, bicamérisme, souveraineté nationale et populaire, formes de démocratie, référendum, suffrage, modes de scrutin, partis politiques, fondements et modèles du contrôle de constitutionnalité, bloc de constitutionnalité, Conseil constitutionnel (composition, fonctionnement, voie d'action, exception, avis, contentieux présidentiel et parlementaire, référendum, serments et vacances), responsabilité des gouvernants, pouvoirs de crise, statut des parlementaires, régime britannique | 646 à 685 |
| 269 à 314 | Droit de la famille : mariage civil et dissolution, âge et bigamie, consentement, délai de viduité, prohibitions, opposition, formalités préalables, célébration, mariage à l'étranger, nullités absolues et relatives, mariage putatif, preuve du mariage, obligation alimentaire, domicile et résidence séparée, logement familial ; présomption de paternité, désaveu, preuve de la filiation, réclamation d'état ; minorité, exercice de l'autorité parentale, délégation volontaire et judiciaire, déchéance et retrait, assistance éducative et sa procédure, incapacité du mineur, nullité de ses actes, administration légale, juge des tutelles, conseil de famille, charges tutélaires, pouvoirs du tuteur, compte de tutelle, appel ; ouverture de la succession, capacité et comourants, indignité, degrés de parenté, représentation, conjoint survivant, dettes, séparation des patrimoines, rescision du partage | 686 à 731 |
| 315 à 366 | Droit civil (Code civil) : non-rétroactivité, déni de justice et ordre public ; classification des contrats, capacité et objet, cause, porte-fort et stipulation pour autrui, force obligatoire et bonne foi, effet relatif et action oblique, obligation de donner et risques, obligations de faire, mise en demeure et cause étrangère, dommages-intérêts, clause pénale, interprétation ; condition, résolution judiciaire, terme, solidarité active et passive, contribution à la dette ; paiement, imputation, subrogation, novation et délégation, remise de dette et confusion, compensation, offres réelles, nullité et rescision ; preuve, acte authentique, acte sous seing privé, présomptions et chose jugée, aveu et serment ; gestion d'affaires, fait des choses, animaux et ruine des bâtiments ; vente, délivrance, garantie d'éviction et des vices cachés, obligations de l'acheteur, lésion ; mandat, commodat, prêt de consommation, dépôt, transaction ; meubles et immeubles, propriété et accession, usufruit, servitudes, possession et prescription acquisitive, prescription extinctive | 732 à 783 |
| 367 à 399 | Institutions (organisation judiciaire) : Cour de cassation, rang et mission, attributions, Président, magistrats du siège, principes statutaires, secrétariat général et greffe, chambres et parquet général, audience solennelle et assemblée générale, assemblée plénière et chambre mixte, pourvoi, instruction, effets de la cassation, exécution et suspension, règlement de juges, renvoi et révision, prise à partie et récusation, inscription de faux et excès de pouvoir des juges, recours contre les arrêts, police de l'audience, frais et autonomie financière ; Conseil d'État, rang, attributions contentieuses et consultatives, Président, présidents et conseillers d'État, conseillers référendaires et auditeurs, service extraordinaire, sections, cabinet et greffe, formations, avis contentieux, audience et frais ; tableau comparatif | 784 à 816 |
| 400 à 425 | Droit administratif (contentieux devant le Conseil d'État) : recours pour excès de pouvoir et recours parallèle, recours administratif préalable, délais et forclusion, requête, ordonnances de tri, instruction, rapport, sursis à exécution, référé, intervention et récusation, vérification d'écriture et faux, tierce opposition, révision, rectification et interprétation, contentieux électoral, règlement de juges, renvoi et connexité, pourvoi en cassation, instruction et effets de la cassation, force exécutoire, injonction et astreinte, inexécution ; arrêts Fadoul El Achkar, Néa Gahou, Komenan Yao et Séry Ouanda, Zunon Séri | 817 à 842 |
| 426 à 462 | Droit pénal général : notion d'infraction, fonctions de la peine, égalité et immunité diplomatique, agent public, condamnation définitive, sentences étrangères, temps et lieu de l'infraction, actes préparatoires, auteur intellectuel, pénalité du complice, personnalisation, ordre des aggravations, emprisonnement et détention militaire, calcul des peines, exécution, femme enceinte et parents, amende, solidarité, travail d'intérêt général, privation de droits, destitution, publicité, internement de sûreté, maison de santé, interdiction de paraître, interdiction du territoire, fermeture, interdiction professionnelle, surveillance, caution de bonne conduite, article 71, amnistie, aggravante de l'agent public, comparaison et confusion des peines, infractions militaires, tableau des faits justificatifs | 843 à 879 |
| 463 à 485 | Droit pénal spécial : secret et autres atteintes à la défense nationale, non-dénonciation et repentir, propagande, provocation publique, établissements d'enseignement, discrimination, détentions irrégulières et empiètements, offenses aux chefs d'État, inobservation des peines et scellés, évasion, archives et service public, fraude aux examens, abstentions coupables, documents administratifs et casier, sceaux et timbres, crédit de l'État, concurrence, denrées, dopage et épizootie, proxénétisme, insoumission, désertion, révolte et refus d'obéissance | 880 à 902 |
| 486 à 518 | Droit administratif (organismes publics) : notion et catégories d'établissements publics nationaux, création et spécialité, double tutelle, conseil de gestion, directeur ordonnateur, agent comptable et contrôleur budgétaire, budget et compte financier, règles administratives et financières, fusion, scission et transfert, dissolution et liquidation ; réforme hospitalière, missions de l'EPH, droits des usagers, service public hospitalier et délégation, catégories et tutelle, organes, régime financier, personnel et sanctions ; société d'État, création, conseil d'administration, direction générale et conventions réglementées, contrôle contractuel, tutelle, contrôle des comptes, transformation et dissolution ; sociétés à participation financière publique, prise de participation, représentation de l'État, contrôle contractuel et commissaires aux comptes, tutelle et contrôles externes | 903 à 935 |
| 519 à 540 | Institutions (organisation judiciaire) : statut de la magistrature, corps judiciaire et hiérarchie, indépendance et inamovibilité, serment et droit syndical, protection et responsabilité, résidence, costume et intérim, concours et auditeurs de justice, accès direct, formation, nomination et avancement, hors hiérarchie et honorariat, positions, cessation des fonctions et rémunération, déontologie, incompatibilités et interdictions, discipline ; Cour des comptes, nature et attributions, composition et organisation, formations, parquet général, jugement des comptes, gestion de fait et faute de gestion, sanctions et voies de recours, contrôle non juridictionnel et autonomie financière | 936 à 957 |
| 541 à 579 | Droit administratif (jurisprudence du Conseil d'État, contentieux foncier) : contrat administratif et recours pour excès de pouvoir, recours administratif préalable, connaissance acquise et délais, intérêt à agir, rétractation et tierce opposition, désistement et non-lieu, certificat de propriété foncière, droits coutumiers, fraude et double attribution, lotissement et enquête de commodo et incommodo, retrait de la lettre d'attribution, compétence ministérielle, juge du contrat, sursis à exécution | 958 à 996 |

Les fiches 2, 13, 14 et 16 ont été republiées en version 2 (`fiche-NNNN-v2.pdf`) après correction de l'espace des
milliers dans `rendu.py` : « 3.000.000 » s'affichait « 3 000.000 ».

La fiche 41 a été republiée en version 2 (`fiche-0041-v2.pdf`, source dans `textes/sources-fiche-0041-v2.pdf`) : elle
présentait l'article 181 issu de la révision de 2020 comme en vigueur, alors que la loi n° 2023-693 du 25 juillet 2023
(article 2) a abrogé les articles 179 à 182.

La fiche 148 a été republiée en version 2 (`fiche-0148-v2.pdf`, source dans `textes/sources-fiches-0151-0160.pdf`) :
l'article 79 issu de la révision de 2020 se poursuit sur la page suivante du Journal officiel et applique au
vice-Président les articles 60 (déclaration de patrimoine) et 61 (incompatibilités), ce que la version 1 omettait.

Les fiches 165 à 191 citent le Code pénal dans le texte d'origine du Journal officiel et ne citent entre guillemets aucun article modifié en 2021 ou 2024 ; ceux-ci sont seulement signalés (262-1, 285, 393, 424-1). Un projet de loi modifiant le Code pénal (viol, mineurs, environnement, orpaillage), adopté en Conseil des ministres le 23 septembre 2026, était en examen à l'Assemblée nationale lors de leur rédaction : ces thèmes ont été laissés de côté.

Les fiches 192 à 228 citent le Code de procédure pénale (loi n° 2018-975 du 27 décembre 2018, Journal officiel du 13 mars 2019) ; les citations dont l'extraction texte était altérée ont été contrôlées sur l'image de la page du Journal officiel. Les articles modifiés par les lois de 2022, 2023 et 2024 ne sont pas cités entre guillemets. Un projet de loi modifiant le Code de procédure pénale (suppression du double degré d'instruction criminelle, transaction proposée par le procureur, comparution libre devant le tribunal criminel), adopté en Conseil des ministres le 25 novembre 2026, n'était pas encore voté lors de leur rédaction : ces thèmes ont été laissés de côté.

Les fiches 229 à 268 citent la Constitution du 8 novembre 2016 dans sa version en vigueur (lois constitutionnelles de 2020 et 2023) et la loi organique n° 2022-222 du 25 mars 2022 déterminant l'organisation et le fonctionnement du Conseil constitutionnel ; ce texte n'existant qu'en version scannée, chaque citation a été contrôlée sur l'image de la page du Journal officiel. Les fiches de théorie générale (régimes étrangers, modes de scrutin, modèles de justice constitutionnelle) ne citent entre guillemets que des textes ivoiriens.

Les fiches 269 à 314 citent les lois n° 2019-570 (mariage), 2019-571 (filiation), 2019-572 (minorité) et 2019-573 (successions) du 26 juin 2019 d'après les Journaux officiels des 12 et 16 juillet 2019 ; les citations dont l'extraction en colonnes était altérée ont été lues dans l'extraction en mise en page ou contrôlées sur l'image de la page. Pour la loi sur la filiation, seuls les articles 1er à 19 figurent dans le JO de la base : les articles suivants, connus seulement par une transcription Word, ne sont pas cités. La loi sur l'adoption n'est disponible dans la base qu'en transcription Word et la loi n° 2022-793 du 13 octobre 2022 relative au divorce et à la séparation de corps n'y figure pas : aucune fiche de cette série ne les cite. L'article 21 de la loi sur les successions porte au JO « ligne directe ascendante » alors que son second alinéa vise les descendants ; la fiche 310 le signale.

Les fiches 315 à 366 citent le Code civil dans sa rédaction en vigueur au 7 août 1960, extraite de la base LEGI de la DILA (données ouvertes officielles qui alimentent Légifrance) : pour chaque article, la version dont la période de vigueur couvre cette date. Les versions issues de textes français de 1958 et 1960 et les alinéas ajoutés après 1804 dont l'extension à la Côte d'Ivoire n'est pas vérifiée ne sont pas cités ; les matières régies par des lois ivoiriennes ou par l'OHADA (famille, sûretés, bail d'habitation) sont laissées de côté.

Les fiches 367 à 399 citent la loi organique n° 2020-967 du 17 décembre 2020 relative à la Cour de cassation (Journal officiel du 28 décembre 2020) et la loi organique n° 2020-968 du 17 décembre 2020 relative au Conseil d'État (Journal officiel du 14 janvier 2021) ; les erreurs de la couche texte des PDF ont été corrigées après contrôle sur l'image des pages.

Les fiches 400 à 421 citent la loi organique n° 2020-968 du 17 décembre 2020 relative au Conseil d'État (Journal officiel du 14 janvier 2021), dont les passages mal extraits ont été contrôlés sur l'image des pages ; les fiches 422 à 425 citent quatre arrêts de la chambre administrative de la Cour suprême (1988, 1989, 1992 et 2006), lus sur la copie publiée par le Conseil d'État.

Les fiches 426 à 485 citent le Code pénal dans le texte d'origine de la loi n° 2019-574 du 26 juin 2019 et ne citent entre guillemets aucun article modifié ou abrogé par les lois n° 2021-893 du 21 décembre 2021 et n° 2024-358 du 11 juin 2024 (notamment 3, 39, 59 à 67, 90, 94, 107, 113, 183, 185, 226 à 228, 247, 248, 285, 314, 346 à 349, 357, 381, 383, 393, 397, 399, 402, 403, 411, 413, 427, 439, 444, 445, 452, 461, 467, 492). Les thèmes du projet de loi en examen (viol, mineurs, environnement, orpaillage) sont laissés de côté.

Les fiches 486 à 518 citent la loi n° 2020-627 du 14 août 2020 relative aux établissements publics nationaux, la loi n° 2019-678 du 23 juillet 2019 portant réforme hospitalière, la loi n° 2020-626 du 14 août 2020 portant définition et organisation des sociétés d'État et la loi n° 2020-886 du 21 octobre 2020 relative aux sociétés à participation financière publique, d'après les copies certifiées conformes du Secrétaire général du Gouvernement publiées par le ministère chargé du Portefeuille de l'État. Ces copies sont des images : le texte a été lu par reconnaissance de caractères, et chaque passage cité a été contrôlé sur l'image de la page. Sources dans `textes/sources-fiches-0486-0518.pdf` (archive).

Les fiches 519 à 540 citent la loi n° 2022-194 du 11 mars 2022 portant Statut de la Magistrature (Journal officiel n° 30 du 14 avril 2022) et la loi organique n° 2018-979 du 27 décembre 2018 relative à la Cour des comptes (Journal officiel, numéro spécial n° 2 du 6 mars 2019). Les lois de 2018 sur la Cour suprême, la Cour de cassation et le Conseil d'État, publiées dans le même numéro, sont remplacées et ne sont pas citées. Les erreurs de la couche texte des PDF ont été corrigées après contrôle sur l'image des pages. Sources dans `textes/sources-fiches-0519-0540.pdf` (archive).

Les fiches 541 à 579 commentent 39 arrêts de la Chambre administrative et du Conseil d'État reproduits dans le Recueil des arrêts du Conseil d'État n° 1, 2023 (CNDJ). Les textes appliqués par les arrêts (loi n° 94-440, loi organique n° 2018-978 et autres) sont cités comme textes de l'époque ; le droit actuel est cité d'après la loi organique n° 2020-968 du 21 décembre 2020 sur le Conseil d'État. Les noms des parties restent anonymisés comme dans le recueil. Sources dans `textes/sources-fiches-0541-0579.pdf` (archive).

## Banque de plans (espace VIP)

Les plans de dissertation suivent le même format et la même chaîne, avec trois lignes de plus dans l'en-tête :
`etiquette: Plan`, `collection: Banque de plans · VIP` et `reserve: Plan réservé aux abonnés VIP…`. Impression :
`node tools/fiches/pdf.js <dossier> "" 1 Plan`. Dépôt sous `textes/plan-vip-NNNN.pdf`, ligne `contenus` avec la matière
`Plans · <matière>` (rubrique « Banque de plans ») et `vip = true`. Comme les fiches, leur texte reste hors du dépôt : les sources des plans 1 à 10 et du guide « Préparer le grand oral »
(impression `node tools/fiches/pdf.js <dossier> "" 0.96 Guide`) sont archivées dans `textes/sources-vip-plans-1-10-grand-oral.pdf` ; celles des plans 1 à 40 (volume 1 : droit pénal et
procédure pénale ; volume 2 : famille et obligations ; volume 3 : institutions, droit administratif et constitutionnel ;
volume 4 : OHADA), des tableaux comparatifs, des pièges des correcteurs, du kit 48 heures et des cartes d'articles, dans
`textes/sources-vip-plans-1-40-tableaux-pieges-kit-cartes.pdf`.

Avant impression, chaque plan passe `python3 tools/fiches/verifier_plans.py <plan.md> <fiche.md>` (pour un plan tiré de
plusieurs fiches, leur concaténation) : toute citation « … » doit se lire telle quelle dans la fiche source, tout article
cité doit y figurer, et aucun tiret cadratin n'est admis. Seuls les adages peuvent rester hors de la fiche.
