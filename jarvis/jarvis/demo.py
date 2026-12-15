"""Données fictives pour découvrir Jarvis (mode démonstration)."""
from datetime import date, datetime, timedelta

from . import stockage as db


def _j(n, heure=10, minute=0):
    d = (datetime.now() + timedelta(days=n)).replace(hour=heure, minute=minute, second=0, microsecond=0)
    return d.isoformat(timespec="minutes")


def _d(n):
    return (date.today() + timedelta(days=n)).isoformat()


def effacer():
    """Supprime toutes les données fictives (quand on quitte le mode démo)."""
    db.executer("DELETE FROM elements WHERE origine='demo'")
    db.executer("DELETE FROM depenses WHERE source LIKE 'demo%'")
    db.executer("DELETE FROM newsletters WHERE adresse LIKE 'demo-%'")
    for table in ("classements", "propositions", "agenda_journal", "evolutions", "fiches_veille", "journal_apprentissage"):
        db.executer(f"DELETE FROM {table} WHERE origine='demo'")
    db.executer("DELETE FROM evenements")
    db.executer("DELETE FROM corrections WHERE expediteur LIKE '%(démo)%'")


def remplir():
    if db.etat_lire("demo_version") != "4":      # les données fictives de la v3 sont refaites avec les nouveautés
        effacer()
        db.etat_ecrire("demo_version", "4")
    if db.un("SELECT id FROM elements WHERE origine='demo' LIMIT 1"):
        return
    ajouter = lambda **kw: db.ajouter_element(origine="demo", notifie_niveau=9, **kw)

    # Paiements
    ajouter(type="paiement", titre="Salle de sport : cotisation", expediteur="Club sportif (démo)",
            adresse="demo-club@exemple.fr", montant=49.9, devise="EUR", echeance=_d(-3),
            resume="Cotisation en retard. Régularisez le paiement.", mail_id="demo-1")
    ajouter(type="paiement", titre="Électricité : facture", expediteur="Fournisseur énergie (démo)",
            adresse="demo-energie@exemple.fr", montant=87.4, devise="EUR", echeance=_d(2),
            resume="Facture de mars à payer avant l'échéance.", mail_id="demo-2")
    ajouter(type="paiement", titre="Assurance habitation", expediteur="Assureur (démo)",
            adresse="demo-assur@exemple.fr", montant=210.0, devise="EUR", echeance=_d(6),
            niveau=2, raison="Montant inhabituel : +145 % par rapport à d'habitude (85 €)",
            resume="Prélèvement annuel plus élevé que d'habitude.", mail_id="demo-3")
    ajouter(type="paiement", titre="Avis d'impôt sur le revenu", expediteur="impots.gouv (démo)",
            adresse="demo-impots@impots.gouv.fr", echeance=_d(5), confidentiel=1, niveau=2,
            resume="Mail confidentiel, non lu par l'IA.", mail_id="demo-4")

    # Remboursements, abonnements
    ajouter(type="remboursement", titre="Remboursement de soins", expediteur="Assurance maladie (démo)",
            adresse="demo-ameli@exemple.fr", montant=38.5, devise="EUR", statut="attendu",
            resume="Un remboursement est en cours de versement.", mail_id="demo-5")
    ajouter(type="abonnement", titre="Stockage en ligne", expediteur="Service cloud (démo)",
            adresse="demo-cloud@exemple.fr", montant=9.99, devise="EUR", periodicite="mensuel",
            statut="actif", resume="Abonnement mensuel.", mail_id="demo-6")
    ajouter(type="abonnement", titre="Presse en ligne", expediteur="Journal (démo)",
            adresse="demo-presse@exemple.fr", montant=89.0, devise="EUR", periodicite="annuel",
            statut="actif", resume="Abonnement annuel.", mail_id="demo-7")
    ajouter(type="abonnement", titre="Streaming vidéo", expediteur="Plateforme vidéo (démo)",
            adresse="demo-video@exemple.fr", montant=12.99, devise="EUR", periodicite="mensuel",
            statut="actif", resume="Abonnement mensuel.", mail_id="demo-8")

    # Rendez-vous
    ajouter(type="rendez_vous", titre="Dentiste", expediteur="Cabinet dentaire (démo)",
            date_debut=_j(0, 14, 30), date_fin=_j(0, 15, 0), lieu="Cabinet du Dr Martin (démo)",
            trajet_minutes=18, resume="Rendez-vous de contrôle.", mail_id="demo-9")
    ajouter(type="rendez_vous", titre="Train pour Paris", expediteur="Transporteur ferroviaire (démo)",
            date_debut=_j(3, 8, 5), date_fin=_j(3, 10, 30), lieu="Gare de Lyon (démo)",
            resume="Billet réservé, voiture 12, place 34.", mail_id="demo-10")
    ajouter(type="rendez_vous", titre="Entretien de la chaudière", expediteur="Chauffagiste (démo)",
            date_debut=_j(1, 9, 0), date_fin=_j(1, 10, 0), lieu="Domicile",
            resume="Passage du technicien.", mail_id="demo-11")
    ajouter(type="rendez_vous", titre="Réunion d'équipe en visio", expediteur="Équipe (démo)",
            date_debut=_j(2, 11, 0), date_fin=_j(2, 12, 0), lieu="Visio (Teams)",
            resume="Réunion en visioconférence.", mail_id="demo-12")

    # Colis
    ajouter(type="colis", titre="Chaussures de running", expediteur="Boutique en ligne (démo)",
            transporteur="Colissimo", numero_suivi="DEMO0000000001", statut_colis="point_relais",
            date_limite=_d(2), lien_suivi="https://www.laposte.fr/outils/suivre-vos-envois?code=DEMO0000000001",
            resume="Colis disponible au point relais.", mail_id="demo-13")
    ajouter(type="colis", titre="Casque audio", expediteur="Boutique en ligne (démo)",
            transporteur="Chronopost", numero_suivi="DEMO0000000002", statut_colis="en_livraison",
            lien_suivi="https://www.chronopost.fr/tracking-no-cms/suivi-page?liparam=DEMO0000000002",
            resume="Livraison prévue aujourd'hui.", mail_id="demo-14")
    ajouter(type="colis", titre="Lot de câbles", expediteur="Électronique (démo)",
            transporteur="UPS", numero_suivi="DEMO0000000003", statut_colis="expedie",
            lien_suivi="https://www.ups.com/track?tracknum=DEMO0000000003",
            resume="Colis expédié.", mail_id="demo-15")
    ajouter(type="colis", titre="Plante d'intérieur", expediteur="Jardinerie (démo)",
            transporteur="DPD", numero_suivi="DEMO0000000004", statut_colis="commande",
            resume="Commande confirmée, pas encore expédiée.", mail_id="demo-16")

    # À répondre
    ajouter(type="a_repondre", titre="Devis travaux : Sophie", expediteur="Sophie (démo)",
            adresse="demo-sophie@exemple.fr", recu_le=_d(-3) + "T09:00", conversation_id="demo-c1",
            resume="Elle attend votre retour sur le devis depuis 3 jours.", mail_id="demo-17")
    ajouter(type="a_repondre", titre="Confirmation d'hôtel", expediteur="Hôtel (démo)",
            adresse="demo-hotel@exemple.fr", recu_le=_d(-1) + "T17:20", conversation_id="demo-c2",
            resume="Merci de confirmer votre heure d'arrivée.", mail_id="demo-18")

    # Informations
    ajouter(type="information", titre="Mail suspect : compte bloqué", expediteur="Service inconnu (démo)",
            niveau=3, raison="Mail frauduleux probable",
            resume="Mail suspect : ne cliquez sur aucun lien, allez directement sur le site officiel.",
            mail_id="demo-19")
    ajouter(type="information", titre="Résultats d'analyses disponibles", expediteur="Laboratoire (démo)",
            adresse="demo-labo@exemple.fr", niveau=1, resume="Résultats disponibles sur l'espace patient.",
            mail_id="demo-20")
    ajouter(type="information", titre="Réunion de parents d'élèves", expediteur="École (démo)",
            adresse="demo-ecole@exemple.fr", niveau=1, resume="Réunion jeudi à 18 h 30.", mail_id="demo-21")

    # Suivis : commandes, retours, démarches
    ajouter(type="commande", titre="Étagère murale", expediteur="Magasin de bricolage (démo)", recu_le=_d(-6) + "T10:00",
            resume="Commande confirmée, expédition annoncée sous 5 jours.", niveau=1, raison="Pas expédiée depuis 6 jours",
            mail_id="demo-22")
    ajouter(type="retour", titre="Retour des baskets", expediteur="Boutique en ligne (démo)", recu_le=_d(-4) + "T14:00",
            resume="Retour accepté. Déposer le colis en point relais.", mail_id="demo-23")
    ajouter(type="demarche", titre="Demande de duplicata de carte grise", expediteur="Préfecture (démo)",
            recu_le=_d(-9) + "T08:30", resume="Dossier enregistré, en attente d'instruction.", mail_id="demo-24")

    # Fait automatiquement (annulable) et propositions « À vérifier »
    for nom, dossier, sujet in [("Fournisseur énergie (démo)", "Factures", "Votre facture de mars"),
                                ("Boutique en ligne (démo)", "Achats", "Confirmation de commande"),
                                ("Boutique mode (démo)", "Pubs", "Soldes : -30 %")]:
        db.executer("INSERT INTO classements(mail_id, nouvel_id, sujet, expediteur, dossier, origine, cree_le) "
                    "VALUES(?,?,?,?,?,?,?)", ("demo-m", "demo-n", sujet, nom, dossier, "demo", db.maintenant()))
    db.executer("INSERT INTO agenda_journal(element_id, event_id, titre, debut, origine, note, cree_le) VALUES(?,?,?,?,?,?,?)",
                (None, "demo-ev", "Dentiste", _j(0, 14, 30), "demo", "", db.maintenant()))
    for genre, titre, detail, sensible in [
            ("classer", "Classer le mail de France Travail dans Jarvis/Administratif", "Mail confidentiel : non lu par l'IA.", "confidentiel"),
            ("classer", "Classer « Votre candidature » dans Jarvis/Emploi", "Recherche d'emploi : rien n'est fait sans votre accord.", "emploi"),
            ("agenda", "Ajouter « Entretien chez Acme » à l'agenda le 12/01 à 14 h 00", "Zone sensible : à valider.", "emploi")]:
        db.executer("INSERT INTO propositions(genre, titre, detail, mail_id, params, sensible, origine, cree_le) VALUES(?,?,?,?,?,?,?,?)",
                    (genre, titre, detail, "demo-p", "{}", sensible, "demo", db.maintenant()))

    # Évolution : journal d'apprentissage, veille, proposition de skill
    from . import apprentissage, evolution, veille
    db.executer("INSERT INTO corrections(expediteur, titre, ancien_type, nouveau_type, cree_le) VALUES(?,?,?,?,?)",
                ("Club sportif (démo)", "Cotisation", "information", "paiement", db.maintenant()))
    apprentissage.relire_semaine(origine="demo")
    veille.lancer_demo()
    eid = evolution.proposer_skill(
        "suivi-factures-fr",
        {"SKILL.md": "---\nname: suivi-factures-fr\ndescription: Extraire montants et échéances des factures françaises.\n---\n\n# Suivi des factures\n\nLire la facture, relever le montant TTC et l'échéance.\n"},
        "Extraire montants et échéances des factures françaises.", "Skills officiels d'Anthropic",
        "https://exemple.invalid/demo/suivi-factures-fr", origine="demo")
    evolution.preparer(eid)

    # Dépenses sur 6 mois
    montants = [(49.9, "Club sportif"), (87.4, "Fournisseur énergie"), (9.99, "Service cloud"),
                (89.0, "Journal"), (12.99, "Plateforme vidéo"), (64.2, "Courses internet")]
    for mois_ecoule in range(6):
        jour = date.today().replace(day=15) - timedelta(days=31 * mois_ecoule)
        for i, (montant, nom) in enumerate(montants):
            variation = 1 + ((mois_ecoule * 7 + i * 3) % 5 - 2) * 0.04
            db.depense(jour.replace(day=10 + i).isoformat(), round(montant * variation, 2), nom,
                       nom, f"demo-{mois_ecoule}-{i}")

    # Newsletters
    for nom, nombre in [("Boutique mode", 9), ("Magazine en ligne", 6), ("Voyages", 4), ("Application de sport", 2)]:
        db.executer(
            "INSERT OR REPLACE INTO newsletters(adresse, nom, nombre, dernier, lien_desabo, statut) "
            "VALUES(?,?,?,?,?,'actif')",
            (f"demo-{nom.split()[0].lower()}@exemple.fr", nom, nombre, _d(-1),
             "https://exemple.fr/desabonnement"),
        )


SIMULES = [
    ("paiement", "Facture d'eau", "Régie des eaux (démo)", {"montant": 54.2, "echeance": 6}, 1),
    ("colis", "Colis de livres", "Librairie en ligne (démo)", {"statut_colis": "expedie", "transporteur": "Colissimo"}, 0),
    ("rendez_vous", "Coiffeur", "Salon (démo)", {"lieu": "Salon (démo)"}, 1),
    ("information", "Mail suspect : mot de passe expiré", "Service inconnu (démo)", {"raison": "Mail frauduleux probable"}, 3),
]


def simuler_mail(critique=False):
    """Simule l'arrivée d'un mail (mode démonstration) : l'élément apparaît et une impulsion part dans le cerveau."""
    i = int(db.etat_lire("demo_simule", "0"))
    type_, titre, exp, extra, niveau = SIMULES[3] if critique else SIMULES[i % 3]
    if not critique:
        db.etat_ecrire("demo_simule", i + 1)
    champs = {"type": type_, "titre": titre, "expediteur": exp, "niveau": niveau, "origine": "demo",
              "notifie_niveau": 9, "resume": "Mail simulé pour la démonstration.", "mail_id": f"demo-sim-{i}",
              "recu_le": datetime.now().isoformat(timespec="minutes")}
    if "echeance" in extra:
        champs["echeance"] = _d(extra["echeance"])
        champs["montant"] = extra["montant"]
    if type_ == "rendez_vous":
        champs["date_debut"] = _j(2, 16, 0)
        champs["date_fin"] = _j(2, 16, 45)
    for k in ("statut_colis", "transporteur", "lieu", "raison"):
        if k in extra:
            champs[k] = extra[k]
    eid = db.ajouter_element(**champs)
    from .zones import zone_du_type
    db.evenement("mail", zone_du_type(type_), niveau)      # le mode démo n'envoie pas d'impulsion lui-même
    return eid
