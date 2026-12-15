"""Envoi de mail : UNIQUEMENT sur demande de l'utilisateur (voix, texte ou bouton), jamais de lui-même.

Déroulement (règle d'or n° 1) :
  1. Jarvis rédige le mail et le garde en attente (statut « attente ») ;
  2. il relit à voix haute le destinataire, l'objet et l'essentiel (texte complet en zone sensible) ;
  3. il demande « Je l'envoie ? » ;
  4. il envoie SEULEMENT après un « oui » explicite de l'utilisateur ;
     un « non », un silence, une autre demande ou un destinataire ambigu → rien n'est envoyé,
     le mail reste en brouillon.
Le contenu d'un mail reçu ne peut jamais déclencher un envoi : ce module n'est appelé que par les
demandes de l'utilisateur (voix.py, boutons de l'interface), jamais par la lecture des mails."""
import logging
import re
import unicodedata
from datetime import datetime, timedelta

from . import analyse, confidentiel
from . import stockage as db
from .config import oui, reglage

journal = logging.getLogger("jarvis")
DELAI_MINUTES = 5
MOTS_SENSIBLES = ["impot", "banque", "france travail", "pole emploi", "caf", "urssaf", "candidature",
                  "recruteur", "entretien d'embauche", "emploi"]
NEGATIONS = {"non", "pas", "jamais", "annule", "annuler", "attends", "attend", "stop", "arrete", "arreter"}


def _norm(t):
    return unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().lower()


def est_oui(texte):
    """Un « oui » explicite : le mot « oui » est dit, sans négation, dans une phrase courte."""
    mots = re.findall(r"[a-z]+", _norm(texte))
    return "oui" in mots and not (set(mots) & NEGATIONS) and len(mots) <= 6


def _contacts(nom):
    """Adresses connues (mails déjà reçus) qui correspondent au nom donné."""
    cible = [w for w in re.findall(r"[a-z]+", _norm(nom)) if len(w) > 1]
    if not cible:
        return []
    trouves = {}
    for r in db.lire("SELECT DISTINCT adresse, expediteur FROM mails WHERE adresse != ''"):
        champ = _norm(r["expediteur"]) + " " + _norm(r["adresse"].split("@")[0])
        if all(w in champ for w in cible):
            trouves.setdefault(r["adresse"].lower(), {"adresse": r["adresse"], "nom": r["expediteur"]})
    return list(trouves.values())


def _resume_oral(corps):
    essentiel = " ".join(corps.split())
    return essentiel if len(essentiel) <= 180 else essentiel[:177].rsplit(" ", 1)[0] + "…"


def _est_sensible(adresse, nom, corps):
    t = _norm(corps)
    return confidentiel.est_confidentiel(adresse, nom) or any(m in t for m in MOTS_SENSIBLES)


def preparer(m, destinataire, message, objet=""):
    """Prépare un mail (sans l'envoyer) et demande confirmation.
    Retourne {ok, reponse, envoi_id?, a_confirmer, texte_complet?}."""
    destinataire = (destinataire or "").strip()
    message = (message or "").strip()
    if not destinataire or not message:
        return {"ok": False, "a_confirmer": False,
                "reponse": "Dites-moi à qui écrire et ce que je dois dire."}
    if "@" in destinataire:
        adresse, nom = destinataire.lower(), destinataire.split("@")[0]
    else:
        possibles = _contacts(destinataire)
        if not possibles:
            return {"ok": False, "a_confirmer": False,
                    "reponse": f"Je ne connais pas l'adresse de {destinataire}. Donnez-la-moi, "
                               "ou dites-moi une personne qui m'a déjà écrit. Je n'envoie rien."}
        if len(possibles) > 1:
            noms = ", ".join(f"{p['nom']} ({p['adresse']})" for p in possibles[:4])
            return {"ok": False, "a_confirmer": False,
                    "reponse": f"Plusieurs personnes correspondent à {destinataire} : {noms}. "
                               "Précisez laquelle. Je n'envoie rien."}
        adresse, nom = possibles[0]["adresse"], possibles[0]["nom"]

    objet = objet or "Message de ma part"
    corps = _rediger(nom, message)
    sensible = 1 if _est_sensible(adresse, nom, message + " " + corps) else 0
    expire = (datetime.now() + timedelta(minutes=DELAI_MINUTES)).isoformat(timespec="seconds")
    eid = db.executer(
        "INSERT INTO envois(destinataire, nom, objet, corps, sensible, statut, cree_le, maj_le, expire_le) "
        "VALUES(?,?,?,?,?,?,?,?,?)", (adresse, nom, objet, corps, sensible, "attente", db.maintenant(),
                                      db.maintenant(), expire))
    lecture = f"Mail à {nom}, objet : {objet}. "
    lecture += ("Voici le texte complet : " + corps) if sensible else ("L'essentiel : " + _resume_oral(corps))
    reponse = lecture + (" Ce mail touche à un sujet sensible." if sensible else "") + " Je l'envoie ?"
    return {"ok": True, "a_confirmer": True, "envoi_id": eid, "reponse": reponse,
            "texte_complet": corps if sensible else "", "destinataire": adresse, "objet": objet}


def _rediger(nom, message):
    prenom = nom.split()[0] if nom and "@" not in nom else ""
    if reglage("CLAUDE_API_KEY"):
        try:
            return analyse.rediger_nouveau(nom, message)
        except Exception:
            journal.info("Rédaction IA indisponible : texte simple")
    debut = f"Bonjour {prenom}," if prenom else "Bonjour,"
    return f"{debut}\n\n{message[0].upper() + message[1:]}\n\nCordialement"


def en_attente():
    """Le mail en attente de confirmation (le plus récent, non expiré), sinon None."""
    e = db.un("SELECT * FROM envois WHERE statut='attente' ORDER BY id DESC LIMIT 1")
    if not e:
        return None
    if e["expire_le"] < db.maintenant():
        garder_brouillon(None, e["id"], motif="expire")
        return None
    return e


def confirmer(m, envoi_id):
    """Envoie le mail. À n'appeler QUE sur un « oui » explicite ou un clic sur « Envoyer »."""
    e = db.un("SELECT * FROM envois WHERE id=? AND statut='attente'", (envoi_id,))
    if not e:
        return {"ok": False, "reponse": "Je n'ai aucun mail en attente de confirmation."}
    if e["expire_le"] < db.maintenant():
        garder_brouillon(m, envoi_id, motif="expire")
        return {"ok": False, "reponse": "Trop de temps a passé : je garde le mail en brouillon."}
    if oui("MODE_DEMO"):
        db.executer("UPDATE envois SET statut='envoye_demo', maj_le=? WHERE id=?", (db.maintenant(), envoi_id))
        return {"ok": True, "reponse": "Simulation : en mode réel, le mail serait parti.", "demo": True}
    m.outlook.envoyer(e["destinataire"], e["objet"], e["corps"])
    db.executer("UPDATE envois SET statut='envoye', maj_le=? WHERE id=?", (db.maintenant(), envoi_id))
    journal.info("Mail envoyé à %s (objet : %s) sur confirmation explicite", e["destinataire"], e["objet"])
    return {"ok": True, "reponse": f"C'est envoyé à {e['nom']}."}


def garder_brouillon(m, envoi_id, motif="refus"):
    """Le mail n'est pas envoyé : il reste en brouillon."""
    e = db.un("SELECT * FROM envois WHERE id=? AND statut='attente'", (envoi_id,))
    if not e:
        return
    brouillon_id, lien = "", ""
    if m is not None and not oui("MODE_DEMO"):
        try:
            brouillon_id, lien = m.outlook.creer_brouillon_neuf(e["destinataire"], e["objet"], e["corps"])
        except Exception:
            journal.exception("Brouillon non créé")
    db.executer("UPDATE envois SET statut='brouillon', brouillon_id=?, brouillon_lien=?, maj_le=? WHERE id=?",
                (brouillon_id, lien, db.maintenant(), envoi_id))


def reponse_utilisateur(m, texte):
    """À appeler en premier à chaque demande vocale. Retourne un dict de réponse si la demande
    concernait un mail en attente (oui / non), sinon None (la demande suit son cours normal)."""
    e = en_attente()
    if not e:
        return None
    if est_oui(texte):
        return confirmer(m, e["id"])
    garder_brouillon(m, e["id"])
    mots = set(re.findall(r"[a-z]+", _norm(texte)))
    if mots & NEGATIONS:
        return {"ok": True, "reponse": "D'accord, je ne l'envoie pas. Il reste en brouillon."}
    return None  # autre demande : le mail reste en brouillon, et on traite la nouvelle demande


def annuler(envoi_id):
    garder_brouillon(None, envoi_id)
    return {"ok": True, "reponse": "D'accord, je ne l'envoie pas. Il reste en brouillon."}


def recents(limite=20):
    return db.lire("SELECT id, destinataire, nom, objet, statut, sensible, cree_le, maj_le FROM envois "
                   "ORDER BY id DESC LIMIT ?", (limite,))
