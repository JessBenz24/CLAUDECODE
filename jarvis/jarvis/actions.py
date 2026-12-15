"""Actions de Jarvis. Les boutons de l'interface et la voix passent par les MÊMES fonctions."""
import logging
from datetime import datetime

from . import agenda, analyse, classement, envoi, evolution, verifier
from . import stockage as db
from .config import RACINE, oui

journal = logging.getLogger("jarvis")
TYPES = ["paiement", "remboursement", "abonnement", "rendez_vous", "colis", "commande", "retour", "demarche",
         "a_repondre", "information"]


def _element(p):
    try:
        el = db.element(int(p.get("id")))
    except (TypeError, ValueError):
        el = None
    if not el:
        raise LookupError("Je ne trouve pas cet élément.")
    return el


def _apprendre(phrase):
    """Ajoute une règle apprise (regles_apprises.txt), lue à chaque analyse de mail."""
    fichier = RACINE / "regles_apprises.txt"
    if not fichier.exists():
        fichier.write_text("# Règles apprises par Jarvis à partir de vos corrections.\n", encoding="utf-8")
    with fichier.open("a", encoding="utf-8") as f:
        f.write(phrase.replace("\n", " ") + "\n")


def _https(lien):
    return lien if lien and lien.startswith("https://") else ""


def marquer_fait(m, p):
    _element(p)
    db.maj_element(int(p["id"]), statut="fait", fait_le=db.maintenant())
    return {"ok": True, "message": "C'est noté, c'est fait."}


def remettre(m, p):
    _element(p)
    db.maj_element(int(p["id"]), statut="actif", fait_le=None)
    return {"ok": True, "message": "Je le remets dans le tableau."}


def marquer_paye(m, p):
    el = _element(p)
    if el["type"] != "paiement":
        return {"ok": False, "message": "Ce n'est pas un paiement."}
    if el["montant"]:
        db.depense(datetime.now().date().isoformat(), el["montant"], el["expediteur"], el["titre"],
                   f"manuel:{el['id']}")
    db.maj_element(el["id"], statut="fait", fait_le=db.maintenant())
    return {"ok": True, "message": "Paiement noté. Il est ajouté à vos dépenses."}


def corriger(m, p):
    el = _element(p)
    nouveau = p.get("nouveau_type") or p.get("type")
    if nouveau == "ignorer":
        db.executer("INSERT INTO corrections(expediteur, titre, ancien_type, nouveau_type, cree_le) VALUES(?,?,?,?,?)",
                    (el["expediteur"], el["titre"], el["type"], "ignorer", db.maintenant()))
        db.maj_element(el["id"], statut="fait", fait_le=db.maintenant())
        _apprendre(f"Les mails de {el['expediteur']} « {el['titre']} » ne sont pas importants : les ignorer.")
        return {"ok": True, "message": "D'accord, je ne le compterai plus."}
    if nouveau not in TYPES:
        return {"ok": False, "message": "Je ne connais pas ce type."}
    db.executer("INSERT INTO corrections(expediteur, titre, ancien_type, nouveau_type, cree_le) VALUES(?,?,?,?,?)",
                (el["expediteur"], el["titre"], el["type"], nouveau, db.maintenant()))
    db.maj_element(el["id"], type=nouveau)
    _apprendre(f"Les mails de {el['expediteur']} « {el['titre']} » correspondent au type {nouveau}.")
    return {"ok": True, "message": "Le tri est corrigé. Je m'en souviendrai."}


def ajouter(m, p):
    typ = p.get("type", "information")
    if typ not in TYPES:
        return {"ok": False, "message": "Je ne connais pas ce type d'élément."}
    titre = (p.get("titre") or "").strip()[:80]
    if not titre:
        return {"ok": False, "message": "Il me manque un titre."}
    try:
        montant = float(str(p.get("montant") or "0").replace(",", ".")) or None
    except ValueError:
        montant = None
    db.ajouter_element(origine="manuel", type=typ, titre=titre, resume=p.get("note", "") or "",
                       date_debut=p.get("date_debut") or None, montant=montant,
                       lieu=p.get("lieu") or None, niveau=0, raison="Ajouté à la main")
    return {"ok": True, "message": "C'est ajouté."}


def ajouter_agenda(m, p):
    el = _element(p)
    if el["type"] != "rendez_vous" or not el["date_debut"]:
        return {"ok": False, "message": "Seul un rendez-vous peut aller dans l'agenda."}
    if oui("MODE_DEMO"):
        db.maj_element(el["id"], agenda_ajoute=1)
        return {"ok": True, "message": "Simulation : en mode réel, ce rendez-vous serait ajouté à votre agenda Outlook."}
    r = agenda.ajouter(m.outlook, {"titre": el["titre"], "debut": el["date_debut"], "fin": el["date_fin"],
                                   "lieu": el["lieu"]}, element_id=el["id"], origine="manuel")
    return {"ok": r["ok"], "message": r["message"]}


def brouillon(m, p):
    el = _element(p)
    if not el["mail_id"]:
        return {"ok": False, "message": "Je ne retrouve pas le mail d'origine."}
    mail = {"expediteur": el["expediteur"], "sujet": el["titre"], "corps": el["resume"]}
    texte = analyse.rediger_brouillon(mail, p.get("consigne", ""))
    if oui("MODE_DEMO"):
        return {"ok": True, "message": "Brouillon simulé (mode démonstration) : " + texte[:300]}
    lien = m.outlook.creer_brouillon(el["mail_id"], texte)
    db.maj_element(el["id"], brouillon_lien=lien)
    return {"ok": True, "message": "Brouillon prêt dans Outlook. Il n'est pas envoyé.",
            "ouvrir": _https(lien)}


def desabonner(m, p):
    adresse = p.get("adresse", "")
    news = db.un("SELECT * FROM newsletters WHERE adresse=?", (adresse,))
    if not news:
        return {"ok": False, "message": "Je ne trouve pas cette newsletter."}
    db.executer("UPDATE newsletters SET statut='desabonne' WHERE adresse=?", (adresse,))
    lien = _https(news.get("lien_desabo", ""))
    return {"ok": True, "message": "Ouverture du lien de désabonnement." if lien else "Marquée comme désabonnée.",
            "ouvrir": lien}


def garder(m, p):
    adresse = p.get("adresse", "")
    news = db.un("SELECT * FROM newsletters WHERE adresse=?", (adresse,))
    if not news:
        return {"ok": False, "message": "Je ne trouve pas cette newsletter."}
    db.executer("UPDATE newsletters SET statut='garde' WHERE adresse=?", (adresse,))
    _apprendre(f"Les mails de {news['nom']} ne sont pas de la publicité : ne pas les traiter comme des pubs.")
    return {"ok": True, "message": "Je garde cet expéditeur hors des pubs."}


def actualiser(m, p):
    m.actualiser()
    return {"ok": True, "message": "Je vérifie vos mails.", "actualiser": True}


def naviguer(m, p):
    return {"ok": True, "naviguer": p.get("vue", "tableau")}


def rechercher(m, p):
    return {"ok": True, "rechercher": (p.get("texte") or "")[:100]}


# ----- Actions réservées aux boutons (jamais à la voix ni à l'IA) ------------------
def verifier_valider(m, p):
    return verifier.valider(m, int(p.get("id", 0)))


def verifier_refuser(m, p):
    return verifier.refuser(int(p.get("id", 0)))


def annuler_classement(m, p):
    return classement.annuler(m.outlook, int(p.get("id", 0)))


def annuler_agenda(m, p):
    return agenda.annuler(m.outlook, int(p.get("id", 0)))


def envoi_preparer(m, p):
    r = envoi.preparer(m, p.get("destinataire"), p.get("message"), p.get("objet", ""))
    return {"ok": r["ok"], "message": r["reponse"], "envoi": r}


def envoi_confirmer(m, p):
    r = envoi.confirmer(m, int(p.get("id", 0)))
    return {"ok": r["ok"], "message": r["reponse"]}


def envoi_refuser(m, p):
    r = envoi.annuler(int(p.get("id", 0)))
    return {"ok": True, "message": r["reponse"]}


def evolution_action(m, p):
    return evolution.agir(m, p.get("action", ""), int(p.get("id", 0) or 0), p)


TABLE = {
    "verifier_valider": verifier_valider, "verifier_refuser": verifier_refuser,
    "annuler_classement": annuler_classement, "annuler_agenda": annuler_agenda,
    "envoi_preparer": envoi_preparer, "envoi_confirmer": envoi_confirmer, "envoi_refuser": envoi_refuser,
    "evolution": evolution_action,
    "marquer_fait": marquer_fait, "remettre": remettre, "marquer_paye": marquer_paye,
    "corriger": corriger, "ajouter": ajouter, "ajouter_agenda": ajouter_agenda,
    "brouillon": brouillon, "desabonner": desabonner, "garder": garder,
    "actualiser": actualiser, "naviguer": naviguer, "rechercher": rechercher,
}


def executer(m, nom, p):
    fonction = TABLE.get(nom)
    if not fonction:
        return {"ok": False, "message": "Je ne sais pas faire cette action."}
    try:
        return fonction(m, p or {})
    except LookupError as e:
        return {"ok": False, "message": str(e)}
    except analyse.CleAbsente:
        return {"ok": False, "message": "Il faut une clé Claude pour cette action."}
    except analyse.BudgetAtteint:
        return {"ok": False, "message": "Le budget IA du mois est atteint."}
    except Exception:
        journal.exception("Action %s en erreur", nom)
        return {"ok": False, "message": "Je n'ai pas pu terminer cette action."}
