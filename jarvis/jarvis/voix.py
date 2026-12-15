"""Jarvis vocal : comprend la demande. Avec la clé Claude et du budget, c'est l'IA ;
sinon, un analyseur simple par mots-clés (mode simple, sans IA)."""
import logging
import re
import unicodedata

from . import actions, envoi
from . import stockage as db
from .analyse import MOIS, BudgetAtteint, CleAbsente, budget_disponible, comprendre_demande
from .config import parser_date, reglage
from .moteur import NIVEAUX, resume_du_jour

journal = logging.getLogger("jarvis")
AUTORISEES = {"marquer_fait", "remettre", "marquer_paye", "corriger", "ajouter", "ajouter_agenda",
              "brouillon", "actualiser", "naviguer", "rechercher", "preparer_envoi"}
# Jamais autorisé à l'IA ni à la voix directe : envoyer. L'envoi n'a lieu qu'après un « oui » de l'utilisateur (envoi.py).
VUES = {"tableau", "calendrier", "statistiques", "newsletters", "termine", "en_cours", "a_verifier", "evolution"}


def _norm(t):
    return unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().lower()


def _oral_euros(v):
    entier, cent = divmod(round(float(v or 0) * 100), 100)
    return f"{entier} euros {cent:02d}" if cent else f"{entier} euros"


def _oral_date(valeur):
    d = parser_date(valeur)
    if not d:
        return ""
    return f"le {d.day} {MOIS[d.month - 1]} à {d.hour} heures {d.minute:02d}" if d.hour or d.minute else \
        f"le {d.day} {MOIS[d.month - 1]}"


def _contexte():
    """Liste des éléments pour l'IA. Les confidentiels ne donnent jamais leur objet."""
    lignes = []
    for e in db.elements():
        if e["statut"] == "actif" or e["fait_le"]:
            if e["confidentiel"]:
                lignes.append(f"[id {e['id']}] {e['type']} | confidentiel | niveau {NIVEAUX[int(e['niveau'] or 0)]}"
                              f" | expéditeur : {e['expediteur']} | statut {e['statut']}")
            else:
                lignes.append(f"[id {e['id']}] {e['type']} | {e['titre']} | niveau {NIVEAUX[int(e['niveau'] or 0)]}"
                              f" | montant {e['montant'] or '-'} | échéance {e['echeance'] or '-'}"
                              f" | début {e['date_debut'] or '-'} | lieu {e['lieu'] or '-'}"
                              f" | colis {e['statut_colis'] or '-'} | statut {e['statut']}")
    return "\n".join(lignes) or "(aucun élément)"


def repondre(m, texte, historique=None):
    texte = (texte or "").strip()
    if not texte:
        return {"reponse": "Je vous écoute.", "actions": []}
    # Un mail attend peut-être un « oui » : cette phrase vient de l'utilisateur lui-même, jamais d'un mail.
    attente = envoi.reponse_utilisateur(m, texte)
    if attente is not None:
        return {"reponse": attente["reponse"], "actions": [{"ok": attente.get("ok", False), "envoi_termine": True}]}
    if reglage("CLAUDE_API_KEY") and budget_disponible():
        try:
            return _repondre_ia(m, texte, historique or [])
        except (CleAbsente, BudgetAtteint):
            pass
        except Exception:
            journal.exception("Assistant IA indisponible : mode simple")
    return _repondre_simple(m, texte)


def _repondre_ia(m, texte, historique):
    res = comprendre_demande(texte, historique, _contexte())
    effets = []
    for a in res.get("actions", []):
        nom = a.get("action")
        if nom not in AUTORISEES:
            continue  # toute autre action (envoi de mail, etc.) est ignorée
        if nom == "preparer_envoi":
            r = envoi.preparer(m, a.get("destinataire"), a.get("message"), a.get("objet", ""))
            return {"reponse": r["reponse"], "actions": [{"ok": r["ok"], "envoi": r}]}
        resultat = actions.executer(m, nom, a)
        if not resultat.get("ok", False):
            journal.info("Action vocale refusée ou en échec : %s", nom)
        effets.append(resultat)
    return {"reponse": res.get("reponse", "C'est fait."), "actions": effets}


def _demande_envoi(texte):
    """Comprend « réponds à Sophie que je viens samedi (et envoie-le) ». Retourne (nom, message) ou None."""
    t = (texte or "").strip().rstrip(".!")
    t = re.sub(r"\s+et (envoie|envoi|expédie|expedie)[\w\- ]*$", "", t, flags=re.I)
    m = re.match(r"^(?:jarvis[, ]+)?(?:r[ée]ponds?|[ée]cris|envoie|envoi)(?: un (?:mail|message))? [àa] "
                 r"(?P<nom>[\w@.' -]+?) (?:que|qu'|pour dire que|pour lui dire que|:) ?(?P<msg>.+)$", t, flags=re.I)
    if not m:
        return None
    return m.group("nom").strip(), m.group("msg").strip()


def _lister(titre, elements, vide):
    if not elements:
        return vide
    morceaux = []
    for e in elements[:6]:
        morceaux.append(f"{e['titre']}{' ' + _oral_euros(e['montant']) if e['montant'] else ''}")
    return f"{titre} : " + ", ".join(morceaux) + "."


def _repondre_simple(m, texte):
    t = _norm(texte)
    actifs = db.elements("actif")

    def rep(reponse, effets=None):
        return {"reponse": reponse, "actions": effets or []}

    demande = _demande_envoi(texte)
    if demande:
        r = envoi.preparer(m, demande[0], demande[1])
        return rep(r["reponse"], [{"ok": r["ok"], "envoi": r}])
    if ("envoi" in t or "envoy" in t) and ("mail" in t or "message" in t or "reponse" in t):
        return rep("Dites-moi à qui écrire et ce que je dois dire, par exemple : "
                   "« Jarvis, réponds à Sophie que je viens samedi ». Je relirai le mail avant de l'envoyer.")
    if ("ai paye" in t or "ai regle" in t or "marque" in t) and ("paye" in t or "fait" in t):
        mots = [w for w in t.split() if len(w) > 3 and w not in ("paye", "marque", "comme", "facture")]
        cibles = [e for e in actifs if e["type"] == "paiement"
                  and any(w in _norm(e["titre"] + " " + e["expediteur"]) for w in mots)]
        if len(cibles) == 1:
            r = actions.marquer_paye(m, {"id": cibles[0]["id"]})
            return rep(r["message"] if r.get("ok") else "Je n'ai pas pu le noter.", [r])
        if cibles:
            return rep("Lequel voulez-vous marquer comme payé ? " +
                       ", ".join(e["titre"] for e in cibles[:4]) + ".")
        return rep("Je ne trouve pas ce paiement dans votre tableau.")
    if "calendrier" in t or "statistique" in t or "newsletter" in t or "termine" in t or "tableau" in t:
        vue = "calendrier" if "calendrier" in t else "statistiques" if "statistique" in t else \
            "newsletters" if "newsletter" in t else "termine" if "termine" in t else "tableau"
        return rep("J'ouvre cela pour vous.", [{"ok": True, "naviguer": vue}])
    if t.startswith("cherche") or "cherche " in t:
        terme = t.split("cherche", 1)[1].strip() if "cherche" in t else ""
        return rep(f"Je cherche {terme}.", [{"ok": True, "rechercher": terme}])
    if "actualis" in t or "verifie" in t:
        r = actions.actualiser(m, {})
        return rep("Je vérifie vos mails.", [r])
    if "resume" in t or "journee" in t:
        return rep(resume_du_jour())
    if "urgent" in t or "urgence" in t or "important" in t:
        urgents = [e for e in actifs if int(e["niveau"] or 0) >= 2]
        if not urgents:
            return rep("Rien d'urgent pour le moment.")
        return rep(_lister("Ce qui demande attention", sorted(urgents, key=lambda e: -int(e["niveau"] or 0)),
                           "Rien d'urgent."))
    if "rendez" in t or "rdv" in t:
        rdv = sorted([e for e in actifs if e["type"] == "rendez_vous"], key=lambda e: e["date_debut"] or "")
        if not rdv:
            return rep("Vous n'avez aucun rendez-vous prévu.")
        return rep("Vos rendez-vous : " + "; ".join(f"{e['titre']} {_oral_date(e['date_debut'])}"
                                                   for e in rdv[:5]) + ".")
    if "colis" in t or "livraison" in t:
        colis = [e for e in actifs if e["type"] == "colis"]
        if not colis:
            return rep("Vous n'avez aucun colis en cours.")
        return rep(_lister("Vos colis", colis, "Aucun colis."))
    if "pay" in t or "factur" in t or "dois" in t:
        aPayer = sorted([e for e in actifs if e["type"] == "paiement"], key=lambda e: e["echeance"] or "")
        if not aPayer:
            return rep("Vous n'avez rien à payer pour le moment.")
        total = sum(float(e["montant"] or 0) for e in aPayer)
        return rep(f"Vous avez {len(aPayer)} paiement{'s' if len(aPayer) > 1 else ''} à faire, pour un total de "
                   f"{_oral_euros(total)}. " + _lister("Le plus proche", aPayer[:1], ""))
    return rep("Je peux vous dire ce qu'il y a à payer, vos rendez-vous, vos colis, les urgences, "
               "ou vous faire le résumé de votre journée.")
