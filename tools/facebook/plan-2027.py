# Plan Facebook du 28 janvier au 2 mai 2027 : 95 jours, deux posts par jour (7 h 30 et 19 h 30), 190 posts.
# Suite de plan.py, dont les fonctions sont reprises. Chaque texte vient d'un contenu déjà vérifié du site (scripts des
# vidéos 21 à 33, QCM par matière, « L'essentiel » des fiches publiques, sujets corrigés, fiches des ouvrages, sujets des
# concours blancs) ou d'un conseil rédigé ici, sans fait nouveau. Rien de ce qui est paru du 28 octobre 2026 au
# 27 janvier 2027 n'est repris.
# Usage : python3 tools/facebook/plan-2027.py <donnees.json> <sortie.json> (depuis la racine du dépôt)
import os, datetime
_src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "plan.py"), encoding="utf-8").read()
exec(_src.split("# ---------- Les semaines ----------")[0])
FICHES = {f["numero"]: f for f in D["fiches"]}
PAP = {o["t"]: o.get("pap") for o in D["ouvrages"]}
nu = lambda t: re.sub(r"<[^>]+>", "", t).strip()
fin = lambda t: t if t.endswith((".", "?", "!")) else t + "."

def sans_source(t):
    return re.sub(r"\s*Sources? : [^.]*\.?$", "", t).strip()
NOMS |= {"Bléhi", "Ama", "Affoué"}

# ---------- Piège : la réponse à la question posée est donnée avant le piège ----------
def piege27(nom):
    p = piege(nom)
    cas = scene(script(nom), "cas")[0]["items"][0]
    rep = f"La réponse : {suite(cas['t'])}" + (f". {cas['d']}" if cas.get("d") else "")
    blocs = p["message"].split("\n\n")
    blocs.insert(-2, fin(rep))
    p["message"] = "\n\n".join(blocs)
    return p

# ---------- Fiches de révision et arrêts ----------
def fiche(num):
    f = FICHES[num]
    ess = [nu(x) for x in f["essentiel"]]
    return {"rubrique": "Une notion de droit", "titre": "Fiche : " + minus(f["titre"]),
            "message": f"La fiche de la semaine, {minus(f['matiere'])}.\n\n{fin(f['titre'])}\n\n" + "\n\n".join(ess) +
                       f"\n\nLes textes à relire : {fin(f['sources'])}\n\nL'essentiel de la fiche n° {num} est en accès libre :",
            "lien": f"{SITE}fiches/{f['slug']}/",
            "visuel": {"fond": "navy", "etiquette": f"La fiche de la semaine, {minus(f['matiere'])}", "titre": f["titre"],
                       "points": [["L'essentiel", ess[0]]], "pied": f"Fiche de révision n° {num}"}}

def arret(num, question, reponse):
    f = FICHES[num]
    m = re.match(r"^(Arrêt .+?)\s:\s", f["titre"])
    nom = m.group(1)
    jur = "Conseil d'État" if num >= 541 else "Cour suprême, chambre administrative"
    return {"rubrique": "Un arrêt, une minute", "titre": "Un arrêt, une minute : " + minus(nom),
            "message": f"Un arrêt, une minute.\n\n{question}\n\n{reponse}\n\n{nu(f['essentiel'][0])}\n\n{jur}, {minus(nom)}. L'essentiel de la fiche n° {num} est en accès libre :",
            "lien": f"{SITE}fiches/{f['slug']}/",
            "visuel": {"fond": "navy", "etiquette": "Un arrêt, une minute", "titre": question, "points": [[reponse, nu(f["essentiel"][0])]],
                       "pied": f"{jur}, {minus(nom)}" if num >= 541 else nom}}

# ---------- QCM : la correction renvoie au QCM de la matière ----------
def qcm27(slug, i):
    m, s = qcm(slug, i)
    nom = QCM[slug]["nom"]
    s["message"] = re.sub(r"Testez-vous sur les dix questions du QCM gratuit.*$", f"Testez-vous avec le QCM gratuit « {nom} », qui explique la correction de chaque réponse :", s["message"], flags=re.S)
    s["visuel"]["pied"] = f"QCM gratuit : coursesesame.com/qcm/{slug}"
    return m, s

# ---------- Ouvrages : prix des versions numérique et papier ----------
def ouvrage27(t, premier):
    p = ouvrage(t, premier)
    if PAP.get(t):
        p["message"] = p["message"].replace(f"Prix : {OUVR[t]['p']} FCFA.", f"Prix : {OUVR[t]['p']} FCFA en version numérique, {PAP[t]} FCFA en version papier.")
    return p

# ---------- Sujets d'entraînement tirés des concours blancs ----------
def duree(m):
    return f"{m // 60} heures"
def blanc(conc, serie, matiere, minutes, sujet=None, questions=None):
    nom = NOMS_CONC[conc]
    tete = f"Un sujet pour vous entraîner, en {matiere} ({nom}, série {serie})."
    if sujet:
        corps = f"« {sujet} »" if "«" not in sujet else sujet
        conseil = "Avant d'écrire, définissez chaque terme du sujet, puis cherchez le problème qu'il pose. Le plan est la réponse à ce problème."
        v = {"titre": sujet, "sous": f"Durée de l'épreuve : {duree(minutes)}"}
    else:
        corps = "\n".join(f"{i + 1}. {q}" for i, q in enumerate(questions))
        conseil = "Une bonne réponse commence par la définition, cite le texte exact, puis donne un exemple."
        v = {"titre": f"{matiere[0].upper() + matiere[1:]} : répondriez-vous à ces questions ?", "points": [["Question " + str(i + 1), q] for i, q in enumerate(questions[:3])]}
    v.update({"fond": "navy", "etiquette": "Concours blanc gratuit", "pied": f"{nom}, série {serie}"})
    return {"rubrique": "Concours blancs", "titre": f"Concours blanc : {matiere}, {minus(nom) if not nom.startswith(('ENA', 'EPPJEJ')) else nom}, série {serie}",
            "message": f"{tete}\n\n{corps}\n\n{conseil}\n\nComposez gratuitement, en {duree(minutes)}, chronomètre lancé et sans créer de compte. Le corrigé-type et la grille de notation sur 20 sont réservés aux abonnés, dès 2 000 FCFA la semaine :",
            "lien": f"{SITE}concours-blancs/", "visuel": v}

# ---------- Le site et l'espace abonnés (vendredi soir) ----------
SERVICES = [
 ("Espace abonnés", "Essai gratuit", "24 heures pour essayer, gratuitement", "espace-abonnes/", "Créez votre compte et essayez :",
  "Vous hésitez à vous abonner ? Tout nouvel inscrit peut essayer l'abonnement gratuitement pendant 24 heures.\n\nProfitez-en pour ouvrir un sujet corrigé, lire quelques fiches de révision et faire un QCM chronométré. Vous saurez alors si l'espace vous convient, avant de payer quoi que ce soit.",
  [["Un compte", "Créé en une minute"], ["24 heures d'essai", "Pour tout nouvel inscrit"], ["Vous décidez ensuite", "Dès 500 FCFA la journée"]]),
 ("Espace abonnés", "Fiches de révision", "579 fiches pour réviser", "fiches/", "Toutes les fiches :",
  "Droit pénal, procédure pénale, droit civil, famille, OHADA, droit administratif, droit constitutionnel, institutions juridictionnelles. Les 579 fiches de révision du site couvrent les matières juridiques des concours.\n\nChaque fiche donne l'essentiel en une phrase, les textes cités mot pour mot, un exemple, les pièges des correcteurs et des questions corrigées. L'essentiel de chaque fiche est en accès libre, et la fiche entière se lit avec l'abonnement.",
  [["L'essentiel", "En accès libre"], ["Les textes", "Cités mot pour mot"], ["Pièges et questions", "Dans la fiche entière"]]),
 ("Espace abonnés", "Copie corrigée", "Votre copie corrigée et notée sur 20", "espace-abonnes/", "L'espace abonnés :",
  "Lire un corrigé fait progresser. Voir corriger sa propre copie fait progresser davantage.\n\nAvec l'abonnement VIP, vous pouvez faire corriger une copie chaque mois. Elle est notée sur 20. Choisissez donc un sujet que vous redoutez, composez dans le temps de l'épreuve, puis envoyez votre copie.",
  [["Composez", "Dans le temps de l'épreuve"], ["Envoyez votre copie", "Une par mois avec le VIP"], ["Recevez votre note", "Sur 20, avec la correction"]]),
 ("Le site", "QCM gratuits", "Douze QCM gratuits, sans compte", "qcm/", "Choisissez votre matière :",
  "Dix minutes devant vous ? Douze QCM gratuits vous attendent sur le site, un par matière. Vous y trouverez notamment le droit civil, le droit pénal, la procédure pénale, le droit administratif, le droit OHADA, l'organisation judiciaire et la culture générale.\n\nChaque réponse est expliquée. Aucune inscription n'est demandée.",
  [["Douze matières", "Du droit civil à la culture générale"], ["Chaque réponse expliquée", "Pour comprendre ses erreurs"], ["Sans inscription", "Et sans payer"]]),
 ("Espace abonnés", "Vidéos du jour", "Une vidéo courte chaque jour", "espace-abonnes/", "L'espace abonnés :",
  "Le QCM du jour, l'article du jour, la fiche du jour. À tour de rôle, une nouvelle vidéo d'une minute environ entre chaque jour dans l'espace abonnés.\n\nLe QCM vous laisse quelques secondes pour répondre, l'article est cité mot pour mot, et la fiche va droit à l'essentiel. C'est peu de temps, mais c'est chaque jour.",
  [["Le QCM du jour", "Répondez avant la correction"], ["L'article du jour", "Cité mot pour mot"], ["La fiche du jour", "L'essentiel d'une notion"]]),
 ("Espace abonnés", "Grands arrêts en BD", "Les grands arrêts racontés en BD", "espace-abonnes/", "L'espace abonnés :",
  "Un arrêt se retient mieux quand il se raconte. Dans l'espace abonnés, plus de cent vidéos en bande dessinée font revivre les arrêts du droit administratif. Un vieux père explique l'affaire à Awa, puis la règle qu'il faut retenir.\n\nLes faits, la question, la solution. Vous retrouvez en deux minutes environ ce qu'un correcteur attend.",
  [["Les faits", "Racontés en images"], ["La règle", "Ce que le juge a décidé"], ["Deux minutes environ", "Par arrêt"]]),
 ("Le site", "Quel ouvrage pour moi", "Quel ouvrage pour votre concours ?", "", "Le test est sur la page d'accueil :",
  "Magistrature, greffe, pénitentiaire, EPPJEJ ou ENA, écrit ou présélection. Avec plus de cinquante ouvrages au catalogue, il n'est pas toujours facile de choisir.\n\nLe test « Quel ouvrage pour moi ? » vous pose quelques questions sur votre concours et votre préparation, puis vous propose les ouvrages adaptés. Vous pouvez aussi nous écrire sur WhatsApp au +225 01 60 86 05 37.",
  [["Votre concours", "Et votre niveau"], ["Quelques questions", "Pour situer vos besoins"], ["Une sélection", "D'ouvrages adaptés"]]),
 ("Le site", "Deux fiches offertes", "Deux fiches à lire en entier", "fiches/", "Les fiches de révision :",
  "Pour juger de la qualité de nos fiches, le plus simple est d'en lire une.\n\nDeux d'entre elles sont offertes en entier sur le site, sans abonnement. La fiche n° 1 porte sur le principe de légalité des délits et des peines, et la fiche n° 23 sur la garde à vue. Vous y verrez les textes cités, les exemples, les pièges et les questions corrigées.",
  [["Fiche n° 1", "Le principe de légalité des délits et des peines"], ["Fiche n° 23", "La garde à vue"], ["En entier", "Et sans abonnement"]]),
 ("Espace abonnés", "Planning magistrature", "Douze semaines pour préparer la magistrature", "espace-abonnes/", "L'espace abonnés :",
  "Par où commencer ? C'est la question que posent la plupart des candidats.\n\nL'espace abonnés contient un planning de révision de douze semaines pour le concours de la magistrature. Le tableau de bord vous indique la semaine en cours, le nombre de jours avant votre concours et votre progression.",
  [["Douze semaines", "Un programme déjà organisé"], ["Votre semaine en cours", "Sur le tableau de bord"], ["Le compte à rebours", "Jusqu'à votre concours"]]),
 ("Le site", "Remise de 10 %", "Trois ouvrages, 10 % de remise", "ouvrages/", "Le catalogue :",
  "Vous préparez plusieurs épreuves à la fois ? Dès trois ouvrages commandés, une remise de 10 % s'applique automatiquement au panier.\n\nC'est l'occasion de réunir une méthode, un résumé de cours et un recueil de sujets corrigés. Vous pouvez aussi commander sur WhatsApp au +225 01 60 86 05 37.",
  [["Une méthode", "Pour savoir composer"], ["Un résumé de cours", "Pour les connaissances"], ["Des sujets corrigés", "Pour vous entraîner"]]),
 ("Espace abonnés", "Maîtrise par matière", "Quelle est votre matière faible ?", "espace-abonnes/", "L'espace abonnés :",
  "On révise volontiers ce que l'on sait déjà. C'est agréable, mais cela rapporte peu de points.\n\nDans l'espace abonnés, la révision du jour affiche votre maîtrise matière par matière, à partir de vos réponses aux QCM. Vous voyez donc où vous perdez des points, et vous savez quoi travailler en premier.",
  [["Vos réponses", "Aux QCM de la révision du jour"], ["Votre maîtrise", "Affichée par matière"], ["Votre priorité", "La matière la plus faible"]]),
 ("Le site", "Commander", "Commander un ouvrage, comment faire ?", "ouvrages/", "Le catalogue :",
  "Vous ajoutez l'ouvrage au panier, ou vous écrivez directement sur WhatsApp au +225 01 60 86 05 37.\n\nLa livraison se fait à Abidjan sous 24 à 48 heures, et dans les autres villes sous 3 à 5 jours ouvrables. Les frais dépendent du lieu et vous sont annoncés avant tout paiement. Vous réglez par Orange Money, MTN MoMo, Wave ou Moov Money, ou en espèces à la livraison à Abidjan.",
  [["À Abidjan", "Sous 24 à 48 heures"], ["Dans les autres villes", "Sous 3 à 5 jours ouvrables"], ["Le paiement", "Mobile Money, ou espèces à Abidjan"]]),
 ("Le site", "Sujets corrigés gratuits", "Des corrigés à lire gratuitement", "sujets/", "Les sujets corrigés :",
  "Un référé administratif, un accident causé par un mineur, la tentative à l'article 28 du Code pénal, la migration clandestine en SOG. Tous ces sujets sont corrigés sur le site et se lisent en entier, sans abonnement.\n\nTraitez d'abord le sujet seul, puis comparez. Un corrigé lu trop tôt donne l'illusion de savoir.",
  [["Composez d'abord", "Sans regarder le corrigé"], ["Comparez ensuite", "Plan, textes, rédaction"], ["Notez vos écarts", "Et refaites le plan"]]),
 ("Espace abonnés", "Dernières révisions", "L'espace abonnés, à la veille des concours", "espace-abonnes/", "L'espace abonnés :",
  "Quand le concours approche, on n'a plus le temps de chercher. Il faut trouver tout de suite.\n\nL'espace abonnés réunit les sujets corrigés, les fiches de révision, les QCM, les textes officiels, le simulateur de grand oral et les corrigés des concours blancs. L'accès s'ouvre dès 500 FCFA la journée, ou 2 000 FCFA la semaine avec les corrigés des concours blancs.",
  [["Relire", "Fiches et textes officiels"], ["S'entraîner", "QCM, sujets et concours blancs"], ["Parler", "Simulateur de grand oral"]]),
]
def service(i):
    r, court, titre, chemin, appel, texte, pts = SERVICES[i]
    return {"rubrique": r, "titre": (r + " : " + minus(court)), "message": f"{texte}\n\n{appel}", "lien": SITE + chemin,
            "visuel": {"fond": "cream", "etiquette": "L'espace abonnés" if r == "Espace abonnés" else "Sur coursesesame.com", "titre": titre, "points": pts, "pied": "coursesesame.com"}}

# ---------- Méthodes (mardi matin) ----------
METHODES = [
 ("SOG de type 1 : le plan dialectique", [["La thèse", "L'opinion de l'auteur est fondée"], ["L'antithèse", "Elle a pourtant ses limites"], ["La synthèse", "On dépasse l'opposition"]],
  "La méthode du mardi : le SOG de type 1.\n\nUne seule idée dans l'énoncé et une consigne d'avis (« Qu'en pensez-vous ? », « Discutez ») annoncent un sujet dialectique. Le devoir compte alors trois parties, la thèse, l'antithèse et la synthèse.\n\nLa synthèse n'est pas un résumé des deux premières parties. Elle dépasse leur opposition, le plus souvent par des solutions concrètes."),
 ("SOG de type 2 : le plan d'inventaire", [["La consigne", "« Justifiez », « Montrez que »"], ["Trois parties thématiques", "Un aspect par partie"], ["Aucune antithèse", "On démontre, on ne discute pas"]],
  "La méthode du mardi : le SOG de type 2.\n\n« Justifiez », « Montrez comment », « À l'aide d'exemples, montrez que ». Ces consignes ne demandent pas votre avis. Elles demandent une démonstration.\n\nLe devoir compte trois parties thématiques, qui progressent, par exemple des causes vers les effets, puis vers les remèdes. Glisser une antithèse dans un type 2 est une faute de compréhension du sujet."),
 ("Commentaire d'arrêt : la fiche d'arrêt", [["Les faits et la procédure", "Qui, quoi, devant quel juge"], ["Le problème de droit", "Une question précise"], ["La solution", "Ce que le juge décide, et pourquoi"]],
  "La méthode du mardi : la fiche d'arrêt.\n\nAvant de commenter un arrêt, on le résume en cinq points.\n1. Les faits.\n2. La procédure.\n3. Les prétentions des parties.\n4. Le problème de droit.\n5. La solution.\n\nLe problème de droit se formule en une question, sans reprendre le nom des parties. Si cette question est mal posée, tout le commentaire part dans une mauvaise direction."),
 ("SOG de type 3 : plusieurs idées", [["Comptez les idées", "Avant de lire la consigne"], ["Commentez chaque idée", "Une par une"], ["Discutez ensuite", "Et dépassez l'opposition"]],
  "La méthode du mardi : le SOG de type 3.\n\nCertains énoncés portent deux idées. Il faut les repérer avant même de lire la consigne, car leur nombre décide du plan.\n\nOn commente la première idée, puis la deuxième, et la troisième partie les fait dialoguer. La faute la plus courante consiste à ne traiter que l'idée la plus facile et à oublier l'autre."),
 ("PECOS : trois familles de sujets", [["Famille A, analytique", "Analyse, puis incidence"], ["Famille B, discussion", "Justification, puis limites"], ["Famille C, comparaison", "Similitudes, puis différences"]],
  "La méthode du mardi : l'épreuve de PECOS à l'ENA.\n\nLes sujets se rangent en trois familles, et chacune a son plan.\n• La famille A est analytique. On analyse le phénomène, puis son incidence.\n• La famille B est une discussion. On justifie la position dominante, puis on en montre les limites.\n• La famille C est une comparaison. On traite les similitudes, puis les différences.\n\nIdentifiez la famille avant de chercher vos idées."),
 ("SOG de type 4 : une seule notion", [["Expliquer", "Définir et caractériser"], ["Illustrer", "Montrer ses manifestations"], ["Commenter", "Discuter ses enjeux"]],
  "La méthode du mardi : le SOG de type 4.\n\nUn seul terme, aucune consigne, par exemple « La solidarité ». C'est une étude de notion.\n\nLe devoir suit trois mouvements. On explique la notion, on l'illustre par des exemples précis, puis on commente les enjeux qu'elle soulève. Le piège est de s'arrêter à la définition et de n'écrire, au fond, qu'une première partie très longue."),
 ("Note de synthèse : la neutralité", [["Aucun avis personnel", "Vous rendez compte du dossier"], ["Aucune citation directe", "Vous reformulez"], ["Un plan en deux parties", "Par thèmes, pas par documents"]],
  "La méthode du mardi : la note de synthèse.\n\nLe rédacteur d'une note ne donne pas son avis. Il extrait l'essentiel d'un dossier et le restitue de façon ordonnée, dans un style administratif.\n\nDeux erreurs reviennent souvent. La première consiste à résumer les documents l'un après l'autre, alors que le plan regroupe les idées par thèmes. La seconde consiste à ajouter ses propres connaissances, qui n'ont pas leur place dans la note."),
 ("SOG de type 5 : deux notions", [["La conjonction", "Ce qui les rapproche"], ["La disjonction", "Ce qui les oppose"], ["La synthèse", "Comment les concilier"]],
  "La méthode du mardi : le SOG de type 5.\n\nDeux termes, aucune consigne, par exemple « Tradition et modernité ». Le sujet porte sur leur rapport.\n\nOn étudie ce qui les rapproche, puis ce qui les oppose, avant de proposer une conciliation. L'erreur classique consiste à consacrer une partie à chaque terme. Les deux notions doivent dialoguer dans chacune des trois parties."),
 ("Étude de texte : quatre parties", [["Compréhension et vocabulaire", "5 points chacune"], ["Résumé", "5 points, au quart du texte"], ["Production écrite", "5 points, un texte argumentatif"]],
  "La méthode du mardi : l'étude de texte au concours des agents d'encadrement pénitentiaire.\n\nL'épreuve compte quatre parties de 5 points chacune.\n1. La compréhension du texte.\n2. Le vocabulaire.\n3. Le résumé, au quart de la longueur du texte.\n4. La production écrite.\n\nLes quatre parties valent autant. Ne sacrifiez donc pas la production écrite parce que le résumé vous a pris trop de temps."),
 ("Dissertation : la problématique", [["Définissez les termes", "Tous, et juridiquement"], ["Cherchez la tension", "Ce qui fait débat"], ["Posez une question", "À laquelle le plan répond"]],
  "La méthode du mardi : la problématique de la dissertation juridique.\n\nElle ne consiste pas à remettre un point d'interrogation derrière le sujet. Elle naît des définitions et fait apparaître une tension, par exemple entre un pouvoir et ses limites.\n\nPour la vérifier, lisez vos deux titres de parties juste après votre question. S'ils forment une réponse, votre plan tient."),
 ("PECOS : le paragraphe", [["L'idée générale", "Annoncée par un connecteur"], ["Deux explications", "Pour développer l'idée"], ["Un exemple chiffré", "Puis la conclusion et la transition"]],
  "La méthode du mardi : le paragraphe en PECOS.\n\nChaque paragraphe suit le même ordre. Un connecteur, l'idée générale, une première explication, une seconde explication, un exemple chiffré, une conclusion, puis la transition.\n\nL'exemple chiffré fait souvent la différence. Donnez toujours l'année et la source du chiffre, et n'inventez jamais une donnée. Un ordre de grandeur exact vaut mieux qu'un chiffre précis mais faux."),
 ("Cas pratique : qualifier les faits", [["Triez les faits", "Gardez ceux qui comptent en droit"], ["Nommez les personnes", "Par leur qualité juridique"], ["Traduisez", "Des faits vers les catégories du droit"]],
  "La méthode du mardi : qualifier les faits d'un cas pratique.\n\nQualifier, c'est traduire l'histoire dans la langue du droit. Le voisin devient un tiers, le patron un commettant, l'argent remis pour être gardé un dépôt.\n\nRelevez les âges, les dates, les liens de parenté et les lieux. L'auteur du sujet les a rarement écrits par hasard. Une fois les faits qualifiés, la règle applicable se trouve beaucoup plus vite."),
 ("Dissertation : les chapeaux", [["Une ou deux phrases", "Sous le titre de chaque partie"], ["Il annonce le A et le B", "Et montre leur lien"], ["Jamais de formule vide", "« Nous verrons que… »"]],
  "La méthode du mardi : le chapeau dans la dissertation juridique.\n\nLe chapeau se place sous le titre de chaque grande partie. En une ou deux phrases, il annonce les deux sous-parties et montre le lien qui les unit.\n\nUn titre suivi directement d'un autre titre laisse le correcteur sans guide. Évitez aussi « Dans cette partie, nous verrons ». Dites tout de suite ce que la partie démontre."),
]
def methode(i):
    t, pts, msg = METHODES[i]
    return {"rubrique": "Méthode", "titre": "Méthode : " + (t if t.startswith(("SOG", "PECOS")) else minus(t)), "message": msg + f"\n\nToutes les méthodes des épreuves :", "lien": f"{SITE}methodes/",
            "visuel": {"fond": "cream", "etiquette": "La méthode du mardi", "titre": t, "etapes": pts, "pied": "coursesesame.com/methodes"}}

# ---------- Conseils (dimanche matin) ----------
CONSEILS = [
 ("Le bilan de janvier", [["Ce qui est fait", "Chapitres et sujets terminés"], ["Ce qui manque", "Les matières oubliées"], ["Ce qui change", "Un seul objectif pour février"]],
  "Le conseil du dimanche : faites le bilan de janvier.\n\nReprenez les objectifs fixés au début de l'année. Notez ce que vous avez terminé, puis ce que vous avez laissé de côté. Ne cherchez pas à tout rattraper d'un coup. Choisissez une seule priorité pour février et donnez-lui une place fixe dans votre semaine."),
 ("Tenez un cahier d'erreurs", [["Une erreur, une ligne", "Notée le jour même"], ["La bonne réponse", "Avec le texte exact"], ["Une relecture", "Chaque semaine"]],
  "Le conseil du dimanche : tenez un cahier d'erreurs.\n\nChaque fois que vous vous trompez, dans un QCM ou dans un devoir, notez l'erreur et la bonne réponse, avec le texte qui la justifie. Relisez ce cahier une fois par semaine. Il contient exactement ce qui vous manque, et aucun livre ne peut vous le donner."),
 ("Apprenez les définitions", [["Le mot juste", "Un terme juridique ne se remplace pas"], ["Les éléments", "Ce que la définition exige"], ["Un exemple", "Pour la retenir"]],
  "Le conseil du dimanche : apprenez les définitions.\n\nUne introduction, une question de cours, un oral commencent par une définition. Retenez les mots exacts, puis les éléments qu'ils contiennent. Celui qui définit bien a déjà la moitié de son plan. Commencez cette semaine par dix définitions de la matière que vous préparez."),
 ("Écrivez à la main", [["Un devoir complet", "Au moins une fois par semaine"], ["Une montre", "Pour connaître votre rythme"], ["Une écriture lisible", "Même après trois heures"]],
  "Le conseil du dimanche : écrivez à la main.\n\nLe jour du concours, vous écrirez pendant plusieurs heures. Si vous ne travaillez que sur un téléphone ou un ordinateur, votre main se fatiguera avant votre tête. Composez régulièrement un devoir complet sur papier et mesurez votre rythme. Vous saurez alors combien de pages vous pouvez réellement rédiger."),
 ("Récitez à voix haute", [["Fermez la fiche", "Puis expliquez la notion"], ["Écoutez-vous", "Où hésitez-vous ?"], ["Rouvrez la fiche", "Et complétez"]],
  "Le conseil du dimanche : récitez à voix haute.\n\nRelire une fiche donne le sentiment de la connaître. Fermez-la, puis expliquez la notion à voix haute, comme devant un jury. Les endroits où vous hésitez sont ceux qu'il faut revoir. Vous préparez ainsi l'écrit et l'oral en même temps."),
 ("Alternez les matières", [["Deux matières par jour", "Plutôt qu'une seule"], ["Une difficile d'abord", "Quand l'esprit est frais"], ["Une plus légère ensuite", "Pour tenir la durée"]],
  "Le conseil du dimanche : alternez les matières.\n\nTrois semaines de droit pénal, puis trois semaines de droit civil, et la première matière est déjà oubliée. Répartissez plutôt vos matières sur toute la semaine. Commencez la journée par la plus difficile et terminez par une plus légère. Chaque matière doit revenir avant que vous ne l'ayez perdue."),
 ("Travailler et préparer un concours", [["Des horaires fixes", "Même courts"], ["Le week-end", "Pour les devoirs complets"], ["Le soutien des proches", "Dites-leur votre objectif"]],
  "Le conseil du dimanche : concilier le travail et le concours.\n\nBeaucoup de candidats travaillent ou ont une famille. Ils réussissent quand ils protègent des horaires fixes, même courts. Une heure tôt le matin, chaque jour, vaut mieux qu'une nuit entière de temps en temps. Gardez les devoirs complets pour le week-end et prévenez vos proches de votre objectif."),
 ("Apprenez à lire un code", [["Le plan", "Livre, titre, chapitre"], ["L'article entier", "Tous ses alinéas"], ["Les articles voisins", "Ils éclairent la règle"]],
  "Le conseil du dimanche : apprenez à lire un code.\n\nUn article ne se lit jamais seul. Regardez d'abord sa place dans le code, puis lisez tous ses alinéas, car l'exception se trouve souvent dans le dernier. Jetez enfin un œil aux articles voisins. Vérifiez toujours que le texte est à jour, car une loi récente a pu le modifier."),
 ("N'inventez jamais une référence", [["Vous êtes sûr ?", "Citez l'article et la loi"], ["Vous hésitez ?", "Citez le texte sans numéro"], ["Vous ne savez pas ?", "Énoncez la règle seule"]],
  "Le conseil du dimanche : n'inventez jamais une référence.\n\nUn numéro d'article faux ou un arrêt imaginaire fait perdre la confiance du correcteur. Si vous hésitez sur le numéro, écrivez « le Code pénal prévoit que » et énoncez la règle exactement. Une règle juste sans numéro garde sa valeur, alors qu'une fausse référence met en doute le reste de la copie."),
 ("Utilisez les temps morts", [["Dans les transports", "Un QCM ou une fiche"], ["Dans une file d'attente", "Cinq définitions"], ["Avant de dormir", "Relisez l'essentiel du jour"]],
  "Le conseil du dimanche : utilisez les temps morts.\n\nUn trajet, une file d'attente, dix minutes avant un repas. Mis bout à bout, ces moments font plusieurs heures par semaine. Gardez sur vous quelques fiches ou un QCM sur votre téléphone. Réservez les longues séances aux devoirs et aux chapitres nouveaux."),
 ("Soignez votre français", [["Des phrases courtes", "Un sujet, un verbe, une idée"], ["Vos fautes habituelles", "Faites-en la liste"], ["Une vraie relecture", "Uniquement pour la langue"]],
  "Le conseil du dimanche : soignez votre français.\n\nUn bon devoir mal écrit perd des points. Préférez les phrases courtes et relevez vos fautes habituelles, comme les accords du participe passé ou les confusions entre « ses » et « ces ». Gardez du temps, à la fin de l'épreuve, pour une relecture consacrée uniquement à la langue."),
 ("Préparez votre dossier", [["Les pièces demandées", "Lisez l'arrêté d'ouverture"], ["Les actes et diplômes", "Demandez-les tôt"], ["Des copies", "Rangées au même endroit"]],
  "Le conseil du dimanche : préparez votre dossier d'inscription.\n\nCertaines pièces demandent du temps, notamment les actes de l'état civil et les copies de diplômes. N'attendez pas l'ouverture des inscriptions pour les réunir. Le jour venu, fiez-vous uniquement à l'arrêté et aux communiqués officiels pour la liste exacte, les conditions et les dates."),
 ("Après un échec", [["Comprenez", "Quelle épreuve a manqué ?"], ["Corrigez", "Un point à la fois"], ["Recommencez", "Avec un plan différent"]],
  "Le conseil du dimanche : se relever après un échec.\n\nNe pas être admis ne dit rien de votre valeur. Cela dit seulement que quelque chose a manqué ce jour-là. Cherchez quoi, avec honnêteté. La méthode, les connaissances, le temps, la langue ? Reprenez ensuite la préparation autrement, car les mêmes efforts donnent souvent les mêmes résultats."),
 ("Relisez les conditions de votre concours", [["Les épreuves", "Durées et coefficients"], ["Votre programme", "Matière par matière"], ["Votre priorité", "Les plus forts coefficients"]],
  "Le conseil du dimanche : relisez les conditions de votre concours.\n\nLes épreuves, les durées et les coefficients sont fixés par les textes officiels, et ils peuvent changer d'une session à l'autre. Lisez l'arrêté de votre session dès sa parution. Donnez ensuite plus de temps aux épreuves qui ont le plus fort coefficient, sans abandonner les autres."),
]
_conseil = conseil
def conseil(i):
    p = _conseil(i)
    p["message"] = p["message"].replace("\n\nNos concours blancs gratuits :", "\n\nPour vous entraîner, nos concours blancs gratuits :")
    return p

# ---------- Contenu semaine par semaine (du jeudi au mercredi) ----------
PIEGES = ["21-escroquerie", "22-detention-preventive", "23-formation-du-mariage", "24-responsabilite-commettant", "25-sarl", "26-abus-de-confiance", "28-etablissement-filiation",
          "29-controle-constitutionnalite", "30-hypotheque", "27-vol", "31-crpc", "32-omission-de-porter-secours", "33-recel", "20-cautionnement"]
NOTIONS = ["29-controle-constitutionnalite", "27-vol", "30-hypotheque", "31-crpc", "32-omission-de-porter-secours", "33-recel", "21-escroquerie", "22-detention-preventive",
           "23-formation-du-mariage", "24-responsabilite-commettant", "25-sarl", "26-abus-de-confiance", "28-etablissement-filiation"]
ARRETS = [
 (423, "Un fonctionnaire rejoint son poste avec quelques jours de retard. Peut-on le révoquer pour refus de rejoindre son poste ?", "Non."),
 (556, "Peut-on attaquer le certificat foncier d'autrui sans avoir soi-même un titre sur le lot ?", "Non."),
 (572, "La perte du salaire peut-elle justifier le sursis à l'exécution d'une radiation ?", "Oui, avec un moyen sérieux."),
 (553, "Que vaut un certificat de propriété foncière obtenu avec une fausse pièce d'identité ?", "Il est nul et de nul effet."),
 (564, "Peut-on demander le sursis à exécution sans recours préalable régulier ?", "Non."),
 (424, "L'administration doit-elle attendre le juge pénal pour radier des agents qui ont avoué ?", "Non."),
 (554, "Le vendeur cache à l'administration que le lot est déjà vendu. Que devient son titre ?", "Il est annulé."),
 (563, "Une requête qui ne contient aucun moyen peut-elle prospérer ?", "Non."),
 (573, "L'AGEF vous retire un lot réservé pour défaut de paiement. Quel juge saisir ?", "Le juge du contrat."),
 (557, "Un tiers au procès peut-il former un recours en rétractation ?", "Non."),
 (566, "Un chef de village peut-il attester de droits sur une parcelle qui ne relève pas de son village ?", "Non."),
 (547, "Votre propre recours gracieux peut-il se retourner contre vous ?", "Oui."),
 (575, "Que devient le recours contre une suspension qui n'est plus en vigueur ?", "Il devient sans objet."),
 (550, "Peut-on faire annuler un certificat de propriété foncière en invoquant ses droits coutumiers ?", "Pas devant le juge de l'excès de pouvoir."),
]
FICHES_VEN = [7, 145, 285, 92, 68, 321, 233, 457, 339, 179, 35, 239, 74, 363]
SOGS = [("greffe_cs", 2), ("ena_cms", 1), ("penitentiaire_cms", 2), ("eppjej_cs", 3), ("magistrature", 5), ("greffe_cm", 2), ("ena_cm", 1), ("penitentiaire_cs", 4), ("eppjej_cm", 2),
        ("magistrature", 7), ("greffe_cms", 3), ("ena_cs", 4), ("penitentiaire_cms", 3), ("eppjej_cms", 4)]
B = {
 "imprevu": ("greffe_cs", 4, "droit administratif", 180, "La responsabilité sans faute de l'Administration"),
 "mobile": ("ena_cms", 4, "PECOS", 180, "Le paiement mobile est-il un instrument d'inclusion financière en Afrique ?"),
 "justif": ("penitentiaire_cs", 3, "droit pénal", 180, "Les faits justificatifs en droit pénal ivoirien"),
 "interet": ("eppjej_cs", 1, "droits de l'enfant", 180, "L'intérêt supérieur de l'enfant en droit ivoirien"),
 "autorite": ("magistrature", 10, "droit civil", 240, "L'autorité parentale, prérogative des parents ou fonction au service de l'enfant ?"),
 "ordres": ("greffe_cm", 3, "organisation judiciaire", 180, None, ["Combien y a-t-il d'ordres de juridiction en Côte d'Ivoire ? Quelle est la juridiction suprême de chacun d'eux ?", "Quel est le rôle de la Cour de cassation ?", "Qu'est-ce que la Cour des comptes ?", "Quelles sont les principales attributions du Conseil constitutionnel ?", "Qu'est-ce que la Haute Cour de justice ?"]),
 "revision": ("ena_cms", 4, "droit constitutionnel", 180, "Le pouvoir de révision de la Constitution est-il illimité ?"),
 "fouille": ("penitentiaire_cms", 3, "droit pénitentiaire", 180, None, ["Distinguez l'extraction et le transfèrement.", "Dans quelles conditions les détenus peuvent-ils être fouillés ?", "Dans quels cas le personnel pénitentiaire peut-il faire usage de la force et des armes à feu ?", "Quelles interdictions pèsent sur le personnel pénitentiaire dans ses rapports avec les détenus ?"]),
 "charte": ("eppjej_cms", 2, "droits de l'enfant", 180, None, ["Présentez la Charte africaine des droits et du bien-être de l'enfant : adoption, originalités et organe de contrôle.", "Comment le droit ivoirien garantit-il le droit de l'enfant à l'éducation ?", "Présentez les seuils d'âge de la responsabilité pénale du mineur.", "Quel est le rôle de l'éducateur de la protection judiciaire de l'enfance et de la jeunesse dans la liberté surveillée ?"]),
 "ccja": ("magistrature", 9, "droit commercial et OHADA", 240, "La Cour commune de justice et d'arbitrage et l'unité du droit des affaires dans l'espace OHADA"),
 "contrat": ("greffe_cms", 5, "droit administratif", 180, None, ["À quels critères reconnaît-on un contrat administratif ?", "Quelles sont les prérogatives de l'administration dans l'exécution du contrat administratif ?", "Qu'est-ce que la théorie de l'imprévision ?", "Distinguez le fait du prince de la force majeure."]),
 "matieres": ("ena_cs", 2, "PECOS", 180, "La transformation locale des matières premières agricoles est-elle la clé de l'industrialisation de la Côte d'Ivoire ?"),
 "detenu": ("penitentiaire_cs", 3, "droit pénitentiaire", 180, "Les droits du détenu en droit pénitentiaire ivoirien"),
 "fonct": ("eppjej_cs", 1, "statut et déontologie de la fonction publique", 120, None, ["Qui a la qualité de fonctionnaire, et quelle est sa situation à l'égard de l'administration ?", "Présentez la liberté d'opinion, le droit syndical et le droit de grève du fonctionnaire.", "Quelles sont les obligations déontologiques du fonctionnaire ?"]),
 "nullites": ("magistrature", 10, "droit pénal et procédure pénale", 240, "Les nullités de la procédure pénale"),
 "indep": ("greffe_cs", 4, "organisation judiciaire", 120, "L'indépendance du pouvoir judiciaire en Côte d'Ivoire"),
 "voiefait": ("magistrature", 8, "droit administratif", 240, "Expropriation pour cause d'utilité publique et voie de fait"),
}
def bl(cle):
    return blanc(*B[cle])
BLANCS_MAR = ["autorite", "ordres", "mobile", "justif", "interet", "nullites", "contrat", "revision", "fouille", "charte", "ccja", "indep", "matieres"]
SAMEDI = ["theorie-imprevision-contrat-administratif", "greffe-dissertation-contrats-administratifs-2026", "cas-pratique-legitime-defense-agression-nocturne", "sog-ouvrez-des-ecoles-vous-fermerez-des-prisons",
          "commentaire-article-1376-repetition-indu", "*imprevu", "cas-pratique-accident-voirie-communale", "*detenu", "*fonct", "cas-pratique-kfk-gang-des-barbares",
          "plan-recherche-judiciaire-paternite", "cas-pratique-sarl-gerant-depassement-pouvoirs", "*voiefait", "cas-pratique-magistrature-2023-dorpa"]
OUV_DIM = ["Les QCM de la Présélection Magistrature, Édition 2027", "Épreuve de Spécialité Trésor, Cycle Moyen Supérieur de l'ENA, Édition 2027",
  "Le Résumé de Droit Pénitentiaire aux Concours Administratifs, Édition 2027", "Le Résumé de Droit de la Fonction Publique aux Concours Administratifs, Édition 2027",
  "Le Résumé de Procédure Pénale au Concours de la Magistrature, Édition 2027", "L'Oral du Greffe, Cycle Moyen, Édition 2026", "Les Annales Corrigées de l'ENA, Édition 2027",
  "L'Étude et le Résumé de Texte aux Concours Administratifs, Édition 2027", "Le Guide de Culture Générale", "Les Annales des Anciens Sujets Corrigés Magistrature",
  "Le Code de Procédure Pénale Commenté", "Les QCM de la Présélection ENA, Édition 2027", "Le Contentieux Administratif Foncier devant le Conseil d'État, Édition 2027", "Le Code Civil Commenté"]
OUV_LUN = ["Le Guide Méthodologique de la Note de Synthèse, Édition 2027", "Le Petit Manuel de Droit Administratif", "Le Guide Méthodologique de Droit Pénitentiaire Ivoirien, Édition 2027",
  "Le Code des Personnes et de la Famille Commenté", "Le Petit Manuel de Droit Commercial", "Les Annales INFJ, Organisation Judiciaire, OPEAJ et Droit Administratif, Édition 2025-2026",
  "Le Résumé de Droit Constitutionnel aux Concours Administratifs, Édition 2026", "Le Code Pénal Commenté", "Le Guide d'Anglais", "Le Résumé de Droit Administratif au Concours de la Magistrature",
  "Le Code de Procédure Civile Commenté", "Le Concours de la Magistrature en 1200 Dissertations Corrigées", "Le Concours de la Magistrature en 2000 Articles Commentés"]
QCMS = [("procedure-penale", 18), ("droit-de-la-famille", 0), ("droit-constitutionnel", 6), ("droit-ohada", 13), ("droits-de-l-enfant", 2), ("organisation-judiciaire", 14), ("culture-generale", 6),
        ("droit-penal-general", 10), ("droit-civil", 14), ("droit-administratif", 19), ("procedure-penale", 19), ("droit-penal-special", 0), ("culture-generale", 1)]

TAGS = {"INFJ Magistrature": "infj", "INFJ Greffe": "greffe", "INFJ Pénitentiaire": "penitentiaire", "INFJ EPPJEJ": "eppjej", "ENA": "ena"}
def tag_ouv(t):
    return [TAGS[c] for c in OUVR[t]["concs"] if c in TAGS] or TOUS
def tag_conc(c):
    return CONC_TAG[c.split("_")[0]]

posts = []
def ajoute(jour, creneau, p, conc=TOUS):
    h = "07:30" if creneau == "matin" else "19:30"
    p.update({"n": f"p{(jour - debut).days // 7 + 1:02d}-{(jour - debut).days % 7 * 2 + (1 if creneau == 'matin' else 2):02d}",
              "prevue": f"{jour.isoformat()}T{h}:00Z", "creneau": creneau, "concours": conc})
    posts.append(p)

debut, terme = datetime.date(2027, 1, 28), datetime.date(2027, 5, 2)
for k in range(14):
    j = [debut + datetime.timedelta(days=7 * k + d) for d in range(7)]
    ajoute(j[0], "matin", (piege if PIEGES[k] == "20-cautionnement" else piege27)(PIEGES[k]))
    ajoute(j[0], "soir", arret(*ARRETS[k]), ["infj", "greffe", "ena"])
    ajoute(j[1], "matin", fiche(FICHES_VEN[k]), FICHES[FICHES_VEN[k]]["concours"])
    ajoute(j[1], "soir", service(k))
    ajoute(j[2], "matin", sog(*SOGS[k]), tag_conc(SOGS[k][0]))
    s = SAMEDI[k]
    if s[0] == "*":
        ajoute(j[2], "soir", bl(s[1:]), tag_conc(B[s[1:]][0]))
    else:
        ajoute(j[2], "soir", sujet(s), SUJETS[s]["concours"])
    ajoute(j[3], "matin", conseil(k))
    ajoute(j[3], "soir", ouvrage27(OUV_DIM[k], True), tag_ouv(OUV_DIM[k]))
    if j[4] > terme:
        break
    ajoute(j[4], "matin", notion(NOTIONS[k]))
    ajoute(j[4], "soir", ouvrage27(OUV_LUN[k], False), tag_ouv(OUV_LUN[k]))
    ajoute(j[5], "matin", methode(k))
    ajoute(j[5], "soir", bl(BLANCS_MAR[k]), tag_conc(B[BLANCS_MAR[k]][0]))
    m, s = qcm27(*QCMS[k])
    ajoute(j[6], "matin", m); ajoute(j[6], "soir", s)

# ---------- Contrôles ----------
assert len(posts) == 190 and len({p["n"] for p in posts}) == 190 and len({p["prevue"] for p in posts}) == 190
assert posts[0]["prevue"] == "2027-01-28T07:30:00Z" and posts[-1]["prevue"] == "2027-05-02T19:30:00Z"
assert len({p["message"] for p in posts}) == 190 and len({p["titre"] for p in posts}) == 190
for p in posts:
    tout = json.dumps(p, ensure_ascii=False)
    assert not re.search("[\u2013\u2014]|\\*\\*|<[a-z]+>|undefined|None", tout), (p["n"], tout[:300])
    assert len(p["titre"]) <= 200
json.dump(posts, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
print(len(posts), "publications,", sum(1 for p in posts if p.get("visuel")), "visuels")
