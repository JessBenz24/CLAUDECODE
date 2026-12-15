"""« À vérifier » : la zone sensible. Jarvis PROPOSE, l'utilisateur VALIDE ou REFUSE.
Rien n'est exécuté tant que l'utilisateur n'a pas validé."""
import json
import logging

from . import agenda
from . import stockage as db

journal = logging.getLogger("jarvis")


def proposer(genre, titre, detail="", mail_id=None, element_id=None, params=None, sensible="", origine="reel"):
    """Crée une proposition en attente (sans doublon). Retourne son id."""
    params = params or {}
    existante = db.un("SELECT id FROM propositions WHERE genre=? AND mail_id IS ? AND params=? AND statut='attente'",
                      (genre, mail_id, json.dumps(params, sort_keys=True)))
    if existante:
        return existante["id"]
    pid = db.executer(
        "INSERT INTO propositions(genre, titre, detail, mail_id, element_id, params, sensible, origine, cree_le) "
        "VALUES(?,?,?,?,?,?,?,?,?)",
        (genre, titre, detail, mail_id, element_id, json.dumps(params, sort_keys=True), sensible, origine,
         db.maintenant()))
    db.evenement("a_verifier", "verifier", 1)
    return pid


def en_attente():
    lignes = db.lire("SELECT * FROM propositions WHERE statut='attente' ORDER BY id DESC")
    for p in lignes:
        p["params"] = json.loads(p["params"] or "{}")
    return lignes


def valider(m, pid):
    """Exécute la proposition validée par l'utilisateur."""
    p = db.un("SELECT * FROM propositions WHERE id=? AND statut='attente'", (pid,))
    if not p:
        return {"ok": False, "message": "Cette proposition n'est plus en attente."}
    params = json.loads(p["params"] or "{}")
    if p["origine"] == "demo":
        message = "Simulation (mode démonstration) : en mode réel, " + p["titre"][0].lower() + p["titre"][1:] + "."
    elif p["genre"] == "classer":
        nouvel = m.outlook.deplacer(p["mail_id"], params["dossier"])
        db.executer("INSERT INTO classements(mail_id, nouvel_id, sujet, expediteur, dossier, origine, cree_le) "
                    "VALUES(?,?,?,?,?,?,?)", (p["mail_id"], nouvel, params.get("sujet", ""),
                                              params.get("expediteur", ""), params["dossier"], "valide", db.maintenant()))
        message = f"C'est classé dans Jarvis/{params['dossier']}."
    elif p["genre"] == "agenda":
        r = agenda.ajouter(m.outlook, params, element_id=p["element_id"], origine="valide")
        message = r["message"]
    else:
        return {"ok": False, "message": "Je ne sais pas exécuter cette proposition."}
    db.executer("UPDATE propositions SET statut='valide', traite_le=? WHERE id=?", (db.maintenant(), pid))
    return {"ok": True, "message": message}


def refuser(pid):
    p = db.un("SELECT id FROM propositions WHERE id=? AND statut='attente'", (pid,))
    if not p:
        return {"ok": False, "message": "Cette proposition n'est plus en attente."}
    db.executer("UPDATE propositions SET statut='refuse', traite_le=? WHERE id=?", (db.maintenant(), pid))
    return {"ok": True, "message": "D'accord, je ne fais rien."}
