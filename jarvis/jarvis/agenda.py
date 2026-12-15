"""Agenda automatique : les rendez-vous sont ajoutés à l'agenda Outlook (catégorie « Jarvis »),
sans doublon, avec un journal et un « Annuler ». Jarvis ne répond JAMAIS à une invitation Outlook :
répondre enverrait un mail."""
import logging

from . import stockage as db
from .confidentiel import normaliser
from .config import oui

journal = logging.getLogger("jarvis")


def _doublon_local(titre, debut):
    for ligne in db.lire("SELECT titre, debut FROM agenda_journal WHERE annule_le IS NULL"):
        if (ligne["debut"] or "")[:16] == (debut or "")[:16] and normaliser(ligne["titre"]) == normaliser(titre):
            return True
    return False


def ajouter(outlook, params, element_id=None, origine="reel"):
    """Ajoute un rendez-vous à l'agenda. params : titre, debut, fin, lieu. Retourne {ok, message, doublon}."""
    titre, debut = params.get("titre", ""), params.get("debut", "")
    if not titre or not debut:
        return {"ok": False, "message": "Il manque un titre ou une date.", "doublon": False}
    if _doublon_local(titre, debut):
        return {"ok": True, "message": "Ce rendez-vous est déjà dans l'agenda.", "doublon": True}
    existant = outlook.evenement_existe(titre, debut, params.get("fin") or debut)
    if existant:
        db.executer("INSERT INTO agenda_journal(element_id, event_id, titre, debut, origine, note, cree_le) "
                    "VALUES(?,?,?,?,?,?,?)", (element_id, None, titre, debut, origine, "déjà présent", db.maintenant()))
        return {"ok": True, "message": "Ce rendez-vous est déjà dans votre agenda.", "doublon": True}
    evenement = outlook.ajouter_agenda(titre, debut, params.get("fin"), params.get("lieu"))
    db.executer("INSERT INTO agenda_journal(element_id, event_id, titre, debut, origine, note, cree_le) "
                "VALUES(?,?,?,?,?,?,?)", (element_id, (evenement or {}).get("id"), titre, debut, origine, "",
                                          db.maintenant()))
    if element_id:
        db.maj_element(element_id, agenda_ajoute=1)
    return {"ok": True, "message": f"« {titre} » est ajouté à votre agenda.", "doublon": False}


def annuler(outlook, jid):
    """Annule un ajout fait par Jarvis (supprime SEULEMENT l'événement que Jarvis a créé)."""
    ligne = db.un("SELECT * FROM agenda_journal WHERE id=? AND annule_le IS NULL", (jid,))
    if not ligne:
        return {"ok": False, "message": "Cet ajout est déjà annulé."}
    if ligne["event_id"] and ligne["origine"] != "demo":
        outlook.supprimer_evenement(ligne["event_id"])
    db.executer("UPDATE agenda_journal SET annule_le=? WHERE id=?", (db.maintenant(), jid))
    if ligne["element_id"]:
        db.maj_element(ligne["element_id"], agenda_ajoute=0)
    return {"ok": True, "message": "J'ai retiré ce rendez-vous de l'agenda."}


def auto_actif():
    return oui("AGENDA_AUTO")
