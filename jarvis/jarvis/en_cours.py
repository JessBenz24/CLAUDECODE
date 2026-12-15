"""« Ce que j'ai en cours » : colis, commandes, retours, remboursements, démarches en attente
et dossiers à vérifier, en ordre chronologique, avec la prochaine étape et l'ancienneté."""
from datetime import datetime

from . import stockage as db
from .config import parser_date

ETAPES_COLIS = {
    "commande": "Attendre l'expédition", "expedie": "Attendre la livraison", "en_livraison": "Attendre le livreur",
    "point_relais": "Aller le retirer au point relais", "probleme": "Contacter le transporteur",
    "retour": "Suivre le retour",
}


def _depuis(valeur):
    d = parser_date(valeur)
    if not d:
        return None
    return max(0, (datetime.now() - d).days)


def _etape(el):
    t = el["type"]
    if t == "colis":
        base = ETAPES_COLIS.get(el.get("statut_colis") or "", "Suivre la livraison")
        if el.get("date_limite"):
            base += f" avant le {el['date_limite'][8:10]}/{el['date_limite'][5:7]}"
        return base
    if t == "commande":
        return "Attendre l'expédition"
    if t == "retour":
        return "Déposer ou suivre le colis de retour, puis attendre le remboursement"
    if t == "remboursement":
        return "Attendre le versement"
    if t == "demarche":
        return "Attendre la réponse de l'organisme"
    return "Suivre"


def en_cours():
    lignes = []
    for el in db.elements("actif"):
        if el["type"] in ("colis", "commande", "retour", "demarche") or (
                el["type"] == "remboursement" and el.get("statut_colis") != "recu"):
            lignes.append({"id": el["id"], "genre": "element", "type": el["type"], "titre": el["titre"],
                           "etape": _etape(el), "depuis_jours": _depuis(el["recu_le"] or el["cree_le"]),
                           "niveau": int(el["niveau"] or 0), "date": el["recu_le"] or el["cree_le"],
                           "lien": el["lien_suivi"] or el["lien_mail"] or ""})
    for p in db.lire("SELECT * FROM propositions WHERE statut='attente'"):
        lignes.append({"id": p["id"], "genre": "a_verifier", "type": "a_verifier", "titre": p["titre"],
                       "etape": "Attend votre validation", "depuis_jours": _depuis(p["cree_le"]),
                       "niveau": 1, "date": p["cree_le"], "lien": ""})
    lignes.sort(key=lambda x: x["date"] or "")
    return lignes
