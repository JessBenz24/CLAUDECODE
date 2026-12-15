"""Classement automatique : factures, achats, colis et pubs vont dans les dossiers Outlook Jarvis/...
Chaque déplacement est journalisé et annulable (le mail retourne dans la boîte de réception).
Jamais de suppression : on déplace seulement."""
import logging

from . import stockage as db

journal = logging.getLogger("jarvis")
DOSSIERS = ("Factures", "Achats", "Colis", "Pubs")


def dossier_pour(resultat):
    """Dossier cible d'un mail analysé, ou None s'il ne doit pas être déplacé."""
    types = {e.get("type") for e in resultat.get("elements", [])}
    if resultat.get("est_newsletter") or resultat.get("categorie") == "promotion":
        return "Pubs"
    if "colis" in types:
        return "Colis"
    if types & {"commande", "retour"}:
        return "Achats"
    if "paiement" in types or resultat.get("categorie") == "facture":
        return "Factures"
    return None


def classer(outlook, mail, dossier, origine="reel"):
    """Déplace le mail dans Jarvis/<dossier> et l'écrit dans le journal."""
    nouvel = outlook.deplacer(mail["id"], dossier)
    cid = db.executer(
        "INSERT INTO classements(mail_id, nouvel_id, sujet, expediteur, dossier, origine, cree_le) "
        "VALUES(?,?,?,?,?,?,?)",
        (mail["id"], nouvel, (mail.get("sujet") or "")[:120], mail.get("expediteur", ""), dossier, origine,
         db.maintenant()))
    return cid


def annuler(outlook, cid):
    ligne = db.un("SELECT * FROM classements WHERE id=? AND annule_le IS NULL", (cid,))
    if not ligne:
        return {"ok": False, "message": "Ce classement est déjà annulé."}
    if ligne["origine"] != "demo":
        outlook.remettre_en_boite(ligne["nouvel_id"] or ligne["mail_id"])
    db.executer("UPDATE classements SET annule_le=? WHERE id=?", (db.maintenant(), cid))
    return {"ok": True, "message": "Le mail est revenu dans votre boîte de réception."}


def journal_recent(limite=30):
    return db.lire("SELECT * FROM classements ORDER BY id DESC LIMIT ?", (limite,))
