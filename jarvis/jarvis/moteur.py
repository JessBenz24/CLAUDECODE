"""Le moteur de Jarvis : lit les mails, les analyse, calcule les niveaux d'urgence,
envoie les alertes, prépare le résumé du matin et fait le ménage."""
import logging
import threading
import time
from datetime import date, datetime, timedelta, timezone

from . import agenda, analyse, apprentissage, classement, confidentiel, demo, emploi, envoi, notifications, suivi, verifier, veille
from . import stockage as db
from .config import entier, oui, parser_date, reglage
from .zones import zone_du_type
from .gmail import Gmail
from .outlook import Outlook

journal = logging.getLogger("jarvis")

NIVEAUX = {0: "normal", 1: "à surveiller", 2: "important", 3: "critique"}
CATEGORIES_OUTLOOK = {
    "paiement": "Jarvis · À payer", "remboursement": "Jarvis · Remboursement",
    "abonnement": "Jarvis · Abonnement", "rendez_vous": "Jarvis · Rendez-vous",
    "colis": "Jarvis · Colis", "a_repondre": "Jarvis · À répondre", "commande": "Jarvis · Commande",
    "retour": "Jarvis · Retour", "demarche": "Jarvis · Démarche",
    "information": "Jarvis · Important",
}


def en_silence(heure):
    debut, fin = entier("SILENCE_DEBUT"), entier("SILENCE_FIN")
    return heure >= debut or heure < fin


class Moteur:
    def __init__(self):
        self.outlook = Gmail() if reglage("MAIL_FOURNISSEUR").lower() == "gmail" else Outlook()
        self.statut = {"texte": "Démarrage…", "erreur": ""}
        self.dernier_cycle = ""
        self._reveil = threading.Event()
        self._force = False
        self._verrou = threading.Lock()

    # ----- Boucle ----------------------------------------------------------
    def demarrer(self):
        threading.Thread(target=self._boucle, daemon=True).start()

    def actualiser(self):
        """Demande une lecture complète tout de suite (bouton Actualiser, voix)."""
        self._force = True
        self._reveil.set()

    def _boucle(self):
        derniere_complete = 0.0
        while True:
            try:
                complet = self._force or time.time() - derniere_complete >= entier("FREQUENCE_MINUTES") * 60
                self._force = False
                if complet:
                    self.cycle(lire_mails=True)
                    derniere_complete = time.time()
                else:
                    self.cycle(lire_mails=False)
                self.statut["erreur"] = ""
            except Exception as e:  # une erreur ne doit jamais arrêter la boucle
                journal.exception("Erreur dans le cycle")
                self.statut["erreur"] = str(e)
            self._reveil.wait(300)  # petit cycle toutes les 5 minutes, ou réveil immédiat
            self._reveil.clear()

    def cycle(self, lire_mails=True):
        with self._verrou:
            if lire_mails:
                self._lire()
                self._purger()
            self._entretien()
            self._alertes()
            self._resume()
            envoi.en_attente()   # un mail en attente de confirmation depuis trop longtemps reste en brouillon
            self._hebdo()
        self.dernier_cycle = datetime.now().isoformat(timespec="seconds")

    # ----- Lecture et analyse ---------------------------------------------
    def _lire(self):
        if oui("MODE_DEMO"):
            self.statut["texte"] = "Mode démonstration : données fictives"
            return
        if not self.outlook.connecte():
            self.statut["texte"] = "La messagerie n'est pas connectée"
            return
        depuis_txt = db.etat_lire("derniere_lecture")
        if depuis_txt:
            # Rattrapage : on relit depuis le dernier mail traité, avec 15 minutes de marge
            debut = datetime.fromisoformat(depuis_txt.replace("Z", "+00:00")) - timedelta(minutes=15)
        else:
            debut = datetime.now(timezone.utc) - timedelta(days=entier("JOURS_HISTORIQUE"))
        mails = self.outlook.nouveaux_mails(debut, oui("LIRE_ONGLET_AUTRES"))
        premier = not depuis_txt
        dernier_traite = None
        suspendu = False
        for i, m in enumerate(mails, 1):
            self.statut["texte"] = f"Analyse du mail {i} sur {len(mails)}…"
            try:
                self._traiter(m, premier)
            except analyse.BudgetAtteint:
                self._alerte_budget()
                suspendu = True
                break  # les mails restants seront lus au prochain cycle (rattrapage)
            except analyse.CleAbsente:
                self.statut["texte"] = "Clé Claude absente : seuls les mails confidentiels sont triés"
                suspendu = True
                break
            except Exception:
                journal.exception("Mail ignoré en raison d'une erreur")
            dernier_traite = m.get("receivedDateTime")
        if dernier_traite:
            db.etat_ecrire("derniere_lecture", dernier_traite)
        elif not mails:
            db.etat_ecrire("derniere_lecture", datetime.now(timezone.utc).isoformat(timespec="seconds"))
        if not suspendu:
            self.statut["texte"] = "Surveillance active"

    def _alerte_budget(self):
        mois = datetime.now().strftime("%Y-%m")
        if db.etat_lire("alerte_budget") != mois:
            db.etat_ecrire("alerte_budget", mois)
            notifications.alerter("Jarvis · Budget IA atteint",
                                  "Le budget IA du mois est atteint : les mails seront analysés le mois prochain.", 2)
        self.statut["texte"] = "Budget IA atteint : analyse suspendue jusqu'au mois prochain"

    def _traiter(self, m, premier):
        if db.un("SELECT id FROM mails WHERE id=?", (m["id"],)):
            return
        exp = m.get("from", {}).get("emailAddress", {})
        mail = {
            "id": m["id"], "adresse": exp.get("address", ""),
            "expediteur": exp.get("name") or exp.get("address", ""),
            "sujet": m.get("subject") or "(sans objet)", "recu_le": m.get("receivedDateTime", ""),
            "conversation_id": m.get("conversationId", ""), "lien": m.get("webLink", ""),
            "corps": m.get("body", {}).get("content", ""), "categories": m.get("categories", []),
            # une invitation Outlook est déjà dans l'agenda : Jarvis n'y répond JAMAIS
            "invitation": bool(m.get("meetingMessageType")),
        }

        # 1. Mail confidentiel : tri local, aucun appel à l'IA
        tri = confidentiel.tri(mail)
        if tri is not None:
            if not tri.get("ignore"):
                db.ajouter_element(
                    origine="local", type="information", mail_id=mail["id"],
                    conversation_id=mail["conversation_id"], titre=f"Confidentiel · {mail['sujet']}"[:80],
                    resume="Mail confidentiel, non lu par l'IA.", expediteur=mail["expediteur"],
                    adresse=mail["adresse"], recu_le=mail["recu_le"], lien_mail=mail["lien"],
                    niveau=tri["niveau"], raison="Expéditeur confidentiel (tri local)",
                    confidentiel=1, notifie_niveau=tri["niveau"] if premier else -1,
                )
            db.executer("INSERT INTO mails(id, recu_le, expediteur, adresse, sujet, categorie, origine, "
                        "traite_le, conversation_id) VALUES(?,?,?,?,?,?,?,?,?)",
                        (mail["id"], mail["recu_le"], mail["expediteur"], mail["adresse"],
                         "(confidentiel)", "confidentiel", "local", db.maintenant(), mail["conversation_id"]))
            if not tri.get("ignore"):
                # Zone sensible : Jarvis propose, l'utilisateur valide. Aucune action automatique.
                verifier.proposer(
                    "classer", f"Classer ce mail de {mail['expediteur']} dans Jarvis/Administratif",
                    "Mail confidentiel : son contenu n'a pas été lu par l'IA.", mail_id=mail["id"],
                    params={"dossier": "Administratif", "sujet": "(confidentiel)", "expediteur": mail["expediteur"]},
                    sensible="confidentiel")
                db.evenement("mail", "verifier", tri["niveau"])
            return
        sensible = "emploi" if emploi.est_emploi(mail) else ""
        mail["sensible"] = sensible

        # 2. Analyse par l'IA (budget et clé vérifiés dans analyse.appeler)
        if not analyse.budget_disponible():
            raise analyse.BudgetAtteint()
        pieces = self._pieces_jointes(m) if oui("ANALYSER_PIECES_JOINTES") and m.get("hasAttachments") else []
        resultat = analyse.analyser_mail(mail, pieces)

        # 3. Rangement de chaque élément extrait
        for el in resultat.get("elements", []):
            self._ranger(el, mail, premier)
        if sensible:
            self._proposer_emploi(mail, resultat)

        est_pub = resultat.get("est_newsletter") or resultat.get("categorie") == "promotion"
        if est_pub:
            self._newsletter(mail)

        # 4. Actions Outlook (catégories, marquage des pubs comme lues)
        if not oui("MODE_DEMO") and not sensible:     # zone sensible : aucune action automatique
            self._actions_outlook(mail, resultat, est_pub)
            self._classer(mail, resultat, sensible)

        db.executer("INSERT INTO mails(id, recu_le, expediteur, adresse, sujet, categorie, origine, "
                    "traite_le, conversation_id) VALUES(?,?,?,?,?,?,?,?,?)",
                    (mail["id"], mail["recu_le"], mail["expediteur"], mail["adresse"], mail["sujet"][:200],
                     resultat.get("categorie", "autre"), "ia", db.maintenant(), mail["conversation_id"]))

    def _pieces_jointes(self, m):
        pieces = []
        try:
            for a in self.outlook.pieces_jointes(m["id"])[:2]:
                type_mime = a.get("contentType", "")
                if a.get("size", 0) > 4 * 1024 * 1024:
                    continue
                if type_mime == "application/pdf":
                    pieces.append({"type": "document", "source": {"type": "base64",
                                   "media_type": "application/pdf", "data": a["contentBytes"]}})
                elif type_mime in ("image/jpeg", "image/png", "image/gif", "image/webp"):
                    pieces.append({"type": "image", "source": {"type": "base64",
                                   "media_type": type_mime, "data": a["contentBytes"]}})
        except Exception:
            journal.exception("Pièces jointes ignorées")
        return pieces

    def _classer(self, mail, resultat, sensible):
        """Classement automatique dans Jarvis/... (sauf zone sensible), journalisé et annulable."""
        if sensible or not oui("CLASSEMENT_AUTO"):
            return
        dossier = classement.dossier_pour(resultat)
        if not dossier:
            return
        try:
            classement.classer(self.outlook, mail, dossier)
        except Exception:
            journal.exception("Classement ignoré")

    def _proposer_emploi(self, mail, resultat):
        """Recherche d'emploi : analysée par l'IA, mais seulement des propositions à valider."""
        verifier.proposer("classer", f"Classer « {mail['sujet'][:60]} » dans Jarvis/Emploi",
                          "Recherche d'emploi : zone sensible, rien n'est fait sans votre accord.",
                          mail_id=mail["id"], params={"dossier": "Emploi", "sujet": mail["sujet"][:120],
                                                      "expediteur": mail["expediteur"]}, sensible="emploi")
        for el in resultat.get("elements", []):
            if el.get("type") == "rendez_vous" and el.get("date_debut"):
                self._proposer_agenda(el, mail, sensible="emploi")
        db.evenement("mail", "verifier", 1)

    def _proposer_agenda(self, el, mail, sensible=""):
        d = parser_date(el["date_debut"])
        quand = f"le {d.day:02d}/{d.month:02d} à {d.hour} h {d.minute:02d}" if d else ""
        verifier.proposer("agenda", f"Ajouter « {(el.get('titre') or mail['sujet'])[:60]} » à l'agenda {quand}".strip(),
                          "Zone sensible : à valider.", mail_id=mail["id"],
                          params={"titre": (el.get("titre") or mail["sujet"])[:80], "debut": el["date_debut"],
                                  "fin": el.get("date_fin") or el["date_debut"], "lieu": el.get("lieu") or ""},
                          sensible=sensible)

    def _actions_outlook(self, mail, resultat, est_pub):
        try:
            if oui("CATEGORIES_OUTLOOK"):
                cats = sorted({CATEGORIES_OUTLOOK[e["type"]] for e in resultat.get("elements", [])
                               if e.get("type") in CATEGORIES_OUTLOOK})
                if cats:
                    self.outlook.categoriser(mail["id"], cats)
            if est_pub and oui("MARQUER_PUBS_LUES"):
                self.outlook.marquer_lu(mail["id"])
        except Exception:
            journal.exception("Action Outlook ignorée")

    def _newsletter(self, mail):
        db.executer(
            "INSERT INTO newsletters(adresse, nom, nombre, dernier, lien_desabo, statut) VALUES(?,?,1,?,?,'actif') "
            "ON CONFLICT(adresse) DO UPDATE SET nombre=nombre+1, dernier=excluded.dernier",
            (mail["adresse"], mail["expediteur"], mail["recu_le"], ""),
        )

    # ----- Rangement -------------------------------------------------------
    def _ranger(self, el, mail, premier):
        t = el.get("type")
        if not t:
            return
        exp = mail["expediteur"]
        montant = float(el.get("montant") or 0)
        niveau_ia = int(el.get("niveau") or 0)
        champs = {
            "origine": "ia", "type": t, "mail_id": mail["id"], "conversation_id": mail["conversation_id"],
            "titre": (el.get("titre") or mail["sujet"])[:80], "resume": el.get("resume", ""),
            "expediteur": exp, "adresse": mail["adresse"], "recu_le": mail["recu_le"],
            "lien_mail": mail["lien"], "montant": montant or None, "devise": el.get("devise") or "EUR",
            "echeance": el.get("echeance") or None, "periodicite": el.get("periodicite") or None,
            "date_debut": el.get("date_debut") or None, "date_fin": el.get("date_fin") or None,
            "lieu": el.get("lieu") or None, "transporteur": el.get("transporteur") or None,
            "numero_suivi": el.get("numero_suivi") or None, "statut_colis": el.get("statut_colis") or None,
            "date_limite": el.get("date_limite") or None,
        }
        if champs["numero_suivi"]:
            champs["lien_suivi"] = suivi.lien_suivi(champs["transporteur"], champs["numero_suivi"])
        champs["niveau"] = niveau_ia
        champs["raison"] = el.get("raison", "")

        if t == "paiement":
            if el.get("deja_paye"):
                if montant:
                    db.depense(mail["recu_le"][:10], montant, exp, champs["titre"], f"mail:{mail['id']}")
                return
            anomalie = self._montant_inhabituel(exp, montant)
            if anomalie:
                champs["niveau"] = max(champs["niveau"], 2)
                champs["raison"] = anomalie
            existant = db.un("SELECT * FROM elements WHERE type='paiement' AND statut='actif' "
                             "AND expediteur=? AND montant=?", (exp, montant))
            if existant:
                self._fusionner(existant, champs)
                return
            if premier:
                champs["notifie_niveau"] = champs["niveau"]
            db.ajouter_element(**champs)
        elif t == "remboursement":
            if el.get("statut") == "recu":
                attendu = db.un("SELECT * FROM elements WHERE type='remboursement' AND statut='actif' "
                                "AND expediteur=?", (exp,))
                if attendu:
                    db.maj_element(attendu["id"], statut="fait", fait_le=db.maintenant())
                return
            existant = db.un("SELECT * FROM elements WHERE type='remboursement' AND statut='actif' "
                             "AND expediteur=?", (exp,))
            if existant:
                self._fusionner(existant, champs)
            else:
                db.ajouter_element(**champs)
        elif t == "abonnement":
            existant = db.un("SELECT * FROM elements WHERE type='abonnement' AND statut='actif' "
                             "AND expediteur=?", (exp,))
            if el.get("statut") == "resilie":
                if existant:
                    db.maj_element(existant["id"], statut="fait", fait_le=db.maintenant())
                return
            if existant:
                self._fusionner(existant, champs)
            else:
                db.ajouter_element(**champs)
        elif t == "colis":
            numero = champs["numero_suivi"]
            existant = db.un("SELECT * FROM elements WHERE type='colis' AND numero_suivi=? AND statut='actif'",
                             (numero,)) if numero else None
            if champs.get("statut_colis") == "livre":
                if existant:
                    db.maj_element(existant["id"], statut="fait", fait_le=db.maintenant(),
                                   statut_colis="livre")
                return
            if existant:
                self._fusionner(existant, champs)
            else:
                db.ajouter_element(**champs)
        elif t == "rendez_vous":
            existant = db.un("SELECT * FROM elements WHERE type='rendez_vous' AND statut='actif' "
                             "AND date_debut=?", (champs["date_debut"],)) if champs["date_debut"] else None
            if existant:
                self._fusionner(existant, champs)
                el_id = existant["id"]
            else:
                if champs["lieu"] and not champs.get("trajet_minutes"):
                    champs["trajet_minutes"] = suivi.minutes_de_trajet(champs["lieu"])
                el_id = db.ajouter_element(**champs)
            self._agenda_auto(champs, el_id, mail)
        elif t in ("commande", "retour", "demarche"):
            existant = db.un("SELECT * FROM elements WHERE type=? AND statut='actif' AND expediteur=? AND titre=?",
                             (t, exp, champs["titre"]))
            if existant:
                self._fusionner(existant, champs)
            else:
                db.ajouter_element(**champs)
        elif t == "a_repondre":
            existant = db.un("SELECT * FROM elements WHERE type='a_repondre' AND statut='actif' "
                             "AND conversation_id=?", (mail["conversation_id"],))
            if existant:
                self._fusionner(existant, champs)
            else:
                db.ajouter_element(**champs)
        else:  # information
            if premier:
                champs["notifie_niveau"] = champs["niveau"]
            db.ajouter_element(**champs)

    def _agenda_auto(self, champs, el_id, mail):
        """Rendez-vous → agenda automatique (sans doublon). Zone sensible : sur validation seulement.
        Une invitation Outlook est déjà dans l'agenda : on n'y répond jamais."""
        if oui("MODE_DEMO") or not oui("AGENDA_AUTO") or not champs.get("date_debut") or mail.get("invitation"):
            return
        if mail.get("sensible"):
            self._proposer_agenda({"titre": champs["titre"], "date_debut": champs["date_debut"],
                                   "date_fin": champs.get("date_fin"), "lieu": champs.get("lieu")}, mail,
                                  sensible=mail["sensible"])
            return
        try:
            r = agenda.ajouter(self.outlook, {"titre": champs["titre"], "debut": champs["date_debut"],
                                              "fin": champs.get("date_fin"), "lieu": champs.get("lieu")}, element_id=el_id)
            if r["ok"] and not r["doublon"]:
                notifications.alerter("Jarvis · Agenda", f"{r['message']} (Annuler : dans Jarvis, rubrique À vérifier.)", 1)
        except Exception:
            journal.exception("Ajout à l'agenda ignoré")

    def _fusionner(self, existant, champs):
        """Met à jour un élément existant avec les nouvelles valeurs non vides. Le niveau ne baisse pas."""
        mises = {k: v for k, v in champs.items() if v not in (None, "") and k not in ("origine", "type")}
        mises["niveau"] = max(int(existant.get("niveau") or 0), champs.get("niveau") or 0)
        db.maj_element(existant["id"], **mises)

    def _montant_inhabituel(self, expediteur, montant):
        if not montant:
            return ""
        anciens = [r["montant"] for r in db.lire(
            "SELECT montant FROM depenses WHERE expediteur=? AND montant>0 "
            "UNION SELECT montant FROM elements WHERE type='paiement' AND expediteur=? AND montant>0",
            (expediteur, expediteur))]
        if len(anciens) < 2:
            return ""
        moyenne = sum(anciens) / len(anciens)
        if moyenne > 0 and montant > 1.4 * moyenne:
            pourcent = round((montant / moyenne - 1) * 100)
            return f"Montant inhabituel : +{pourcent} % par rapport à d'habitude ({moyenne:.0f} €)"
        return ""

    # ----- Veille et apprentissage (hebdomadaire) -------------------------------
    def _hebdo(self):
        """Le jour et l'heure choisis (dimanche 10 h par défaut) : apprentissage de la semaine puis veille."""
        if not oui("VEILLE_ACTIVE"):
            return
        now = datetime.now()
        jours = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
        if jours[now.weekday()] != reglage("JOUR_VEILLE").lower() or now.strftime("%H:%M") < reglage("HEURE_VEILLE"):
            return
        an, semaine, _ = now.isocalendar()
        cle = f"{an}-S{semaine:02d}"
        if db.etat_lire("derniere_hebdo") == cle:
            return
        db.etat_ecrire("derniere_hebdo", cle)
        try:
            apprentissage.relire_semaine(now, origine="demo" if oui("MODE_DEMO") else "reel")
            veille.lancer()
        except Exception:
            journal.exception("Veille hebdomadaire en erreur")

    # ----- Entretien : niveaux, suivi, rangement automatique ----------------
    def _entretien(self):
        now = datetime.now()
        aujourdhui = now.date()
        alerte_facture = entier("JOURS_ALERTE_FACTURE")
        sans_reponse = entier("JOURS_SANS_REPONSE")
        if not oui("MODE_DEMO") and self.outlook.connecte():
            self._verifier_reponses()
            self._suivre_colis()

        for el in db.elements("actif"):
            calc, raison = 0, ""
            t = el["type"]
            if t == "paiement" and el["echeance"]:
                jours = (date.fromisoformat(el["echeance"][:10]) - aujourdhui).days
                if jours < 0:
                    calc, raison = 3, f"En retard de {-jours} j"
                elif jours <= 1:
                    calc, raison = 3, "Échéance aujourd'hui ou demain"
                elif jours <= 3:
                    calc, raison = 2, f"Échéance dans {jours} j"
                elif jours <= alerte_facture:
                    calc, raison = 1, f"Échéance dans {jours} j"
            elif t == "rendez_vous" and el["date_debut"]:
                jour = parser_date(el["date_debut"])
                if jour and jour.date() == aujourdhui:
                    calc, raison = 2, "Rendez-vous aujourd'hui"
                elif jour and jour.date() == aujourdhui + timedelta(days=1):
                    calc, raison = 1, "Rendez-vous demain"
                fin = parser_date(el["date_fin"]) or jour
                if fin and fin + timedelta(hours=3) < now:
                    db.maj_element(el["id"], statut="fait", fait_le=db.maintenant())
                    continue
            elif t == "colis":
                if el["statut_colis"] == "point_relais":
                    calc, raison = 2, "Colis disponible en point relais"
                if el["date_limite"]:
                    jours = (date.fromisoformat(el["date_limite"][:10]) - aujourdhui).days
                    if jours <= 1:
                        calc, raison = 3, "Date limite de retrait proche"
                if el["statut_colis"] == "probleme":
                    calc, raison = 2, "Problème de livraison"
            elif t == "a_repondre":
                recu = parser_date(el["recu_le"])
                if recu and (now - recu).days >= sans_reponse:
                    calc, raison = 2, f"Sans réponse depuis {(now - recu).days} jours"
            elif t == "commande" and el["recu_le"]:
                recu = parser_date(el["recu_le"])
                if recu and (now - recu).days >= 5:
                    calc, raison = 1, f"Pas expédiée depuis {(now - recu).days} jours"
            elif t == "information" and int(el["niveau"] or 0) < 2:
                cree = parser_date(el["cree_le"])
                if cree and (now - cree).days > 10:
                    db.maj_element(el["id"], statut="fait", fait_le=db.maintenant())
                    continue

            if calc > int(el["niveau"] or 0):
                db.maj_element(el["id"], niveau=calc, raison=raison or el["raison"])

    def _verifier_reponses(self):
        for el in db.elements("actif"):
            if el["type"] == "a_repondre" and el["conversation_id"]:
                try:
                    if self.outlook.a_repondu(el["conversation_id"]):
                        db.maj_element(el["id"], statut="fait", fait_le=db.maintenant())
                except Exception:
                    pass

    def _suivre_colis(self):
        for el in db.elements("actif"):
            if el["type"] != "colis" or not el["numero_suivi"]:
                continue
            resultat = suivi.suivi_laposte(el["numero_suivi"])
            if not resultat:
                continue
            statut, libelle = resultat
            champs = {"statut_colis": statut, "dernier_suivi": libelle}
            if statut == "livre":
                champs.update(statut="fait", fait_le=db.maintenant())
            db.maj_element(el["id"], **champs)

    # ----- Alertes, résumé, ménage -----------------------------------------
    def _alertes(self):
        if en_silence(datetime.now().hour):
            return  # les alertes sont retenues et partiront à la fin de la plage de silence
        for el in db.elements("actif"):
            niveau = int(el["niveau"] or 0)
            if niveau >= 2 and niveau > int(el["notifie_niveau"] if el["notifie_niveau"] is not None else -1):
                titre = f"Jarvis · {NIVEAUX[niveau].capitalize()}"
                if el["confidentiel"]:
                    message = "Élément confidentiel : ouvrez Jarvis pour le voir."
                else:
                    message = f"{el['titre']}. {el['raison'] or ''}".strip()
                notifications.alerter(titre, message, niveau, lien=el["lien_mail"] or None)
                db.maj_element(el["id"], notifie_niveau=niveau)

    def _resume(self):
        now = datetime.now()
        if now.strftime("%H:%M") < reglage("HEURE_RESUME") or en_silence(now.hour):
            return
        if db.etat_lire("dernier_resume") == now.date().isoformat():
            return
        notifications.alerter("Jarvis · Résumé du matin", resume_du_jour(), 3)
        db.etat_ecrire("dernier_resume", now.date().isoformat())

    def _purger(self):
        jours = entier("JOURS_HISTORIQUE_TERMINES")
        limite = (datetime.now() - timedelta(days=jours)).isoformat(timespec="seconds")
        db.executer("DELETE FROM elements WHERE statut='fait' AND fait_le < ?", (limite,))
        db.executer("DELETE FROM mails WHERE traite_le < ?",
                    ((datetime.now() - timedelta(days=120)).isoformat(timespec="seconds"),))
        db.executer("DELETE FROM depenses WHERE date < ?",
                    ((datetime.now() - timedelta(days=395)).date().isoformat(),))


def resume_du_jour():
    """Texte du résumé : phrase de synthèse utilisée dans le tableau et les notifications."""
    actifs = db.elements("actif")
    aujourdhui = date.today()
    critiques = sum(1 for e in actifs if int(e["niveau"] or 0) == 3)
    importants = sum(1 for e in actifs if int(e["niveau"] or 0) == 2)
    rdv = sum(1 for e in actifs if e["type"] == "rendez_vous" and e["date_debut"]
              and parser_date(e["date_debut"]) and parser_date(e["date_debut"]).date() == aujourdhui)
    a_payer = sum(float(e["montant"] or 0) for e in actifs if e["type"] == "paiement" and e["echeance"]
                  and (date.fromisoformat(e["echeance"][:10]) - aujourdhui).days <= 7)
    a_repondre = sum(1 for e in actifs if e["type"] == "a_repondre")
    euros = f"{a_payer:.2f}".replace(".", ",") + " €"
    a_verifier = db.un("SELECT COUNT(*) AS n FROM propositions WHERE statut='attente'")["n"]
    suite = f" {a_verifier} élément{'s' if a_verifier > 1 else ''} à vérifier." if a_verifier else ""
    return (f"Vous avez {critiques} point{'s' if critiques > 1 else ''} critique{'s' if critiques > 1 else ''}, "
            f"{importants} important{'s' if importants > 1 else ''}, {rdv} rendez-vous aujourd'hui, "
            f"{euros} à payer sous 7 jours et {a_repondre} mail{'s' if a_repondre > 1 else ''} à répondre." + suite)


def passer_en_demo(activer):
    from .config import ecrire_reglage
    ecrire_reglage("MODE_DEMO", "oui" if activer else "non")
    if activer:
        demo.remplir()
    else:
        demo.effacer()
