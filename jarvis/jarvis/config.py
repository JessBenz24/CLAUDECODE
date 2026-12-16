"""Lecture des réglages (reglages.txt) et des fichiers de règles."""
import os
import re
from datetime import datetime
from pathlib import Path

RACINE = Path(os.environ.get("JARVIS_RACINE") or Path(__file__).resolve().parent.parent)
# Dossier du dépôt git (là où vit .claude/skills). Par défaut : le dossier parent de jarvis/.
DEPOT = Path(os.environ.get("JARVIS_DEPOT") or RACINE.parent)
DONNEES = Path(os.environ.get("JARVIS_DONNEES") or RACINE / "donnees")   # en ligne : le disque persistant de l'hébergeur
INTERFACE = Path(__file__).resolve().parent.parent / "interface"

DEFAUTS = {
    "MAIL_FOURNISSEUR": "outlook",   # outlook ou gmail (gmail = lecture seule)
    "GMAIL_ADRESSE": "",
    "GMAIL_MOT_DE_PASSE_APPLI": "",
    "MICROSOFT_CLIENT_ID": "",
    "CLAUDE_API_KEY": "",
    "MODE_DEMO": "oui",
    "FREQUENCE_MINUTES": "30",
    "JOURS_HISTORIQUE": "14",
    "LIRE_ONGLET_AUTRES": "non",
    "ANALYSER_PIECES_JOINTES": "oui",
    "CATEGORIES_OUTLOOK": "oui",
    "MARQUER_PUBS_LUES": "oui",
    "DEPLACER_PUBS": "non",
    "NTFY_SUJET": "",
    "SILENCE_DEBUT": "22",
    "SILENCE_FIN": "7",
    "HEURE_RESUME": "07:30",
    "JOURS_ALERTE_FACTURE": "7",
    "JOURS_SANS_REPONSE": "3",
    "JOURS_HISTORIQUE_TERMINES": "30",
    "MODELE_IA": "claude-haiku-5-5",
    "BUDGET_MENSUEL": "20",
    "PRIX_ENTREE_PAR_MILLION": "1",
    "PRIX_SORTIE_PAR_MILLION": "5",
    "LAPOSTE_CLE_API": "",
    "ADRESSE_DEPART": "",
    "ACCES_TELEPHONE": "non",
    "FUSEAU_OUTLOOK": "Romance Standard Time",
    "PORT": "8765",
    "CLASSEMENT_AUTO": "oui",
    "AGENDA_AUTO": "oui",
    "VEILLE_ACTIVE": "oui",
    "JOUR_VEILLE": "dimanche",
    "HEURE_VEILLE": "10:00",
}


def reglages():
    """Retourne tous les réglages (CLE=valeur, les lignes # sont ignorées)."""
    valeurs = dict(DEFAUTS)
    fichier = RACINE / "reglages.txt"
    if fichier.exists():
        for ligne in fichier.read_text(encoding="utf-8").splitlines():
            ligne = ligne.strip()
            if not ligne or ligne.startswith("#") or "=" not in ligne:
                continue
            cle, _, reste = ligne.partition("=")
            # Le commentaire commence après un espace suivi de #
            valeurs[cle.strip()] = reste.split(" #", 1)[0].strip()
    # Les réglages secrets de l'hébergeur (variables d'environnement) l'emportent sur le fichier :
    # les clés et mots de passe n'ont donc jamais besoin d'être écrits dans le code ni dans reglages.txt.
    for cle in valeurs:
        if os.environ.get(cle):
            valeurs[cle] = os.environ[cle]
    return valeurs


def reglage(cle):
    return reglages().get(cle, DEFAUTS.get(cle, ""))


def entier(cle):
    try:
        return int(float(reglage(cle)))
    except ValueError:
        return int(float(DEFAUTS[cle]))


def decimal(cle):
    try:
        return float(reglage(cle).replace(",", "."))
    except ValueError:
        return float(DEFAUTS[cle])


def oui(cle):
    return reglage(cle).lower() in ("oui", "yes", "true", "1")


def ecrire_reglage(cle, valeur):
    """Modifie une valeur dans reglages.txt en gardant le commentaire de la ligne."""
    fichier = RACINE / "reglages.txt"
    lignes = fichier.read_text(encoding="utf-8").splitlines() if fichier.exists() else []
    trouve = False
    for i, ligne in enumerate(lignes):
        if ligne.strip().startswith(cle + "="):
            commentaire = (" #" + ligne.split(" #", 1)[1]) if " #" in ligne else ""
            lignes[i] = f"{cle}={valeur}{commentaire}"
            trouve = True
    if not trouve:
        lignes.append(f"{cle}={valeur}")
    fichier.write_text("\n".join(lignes) + "\n", encoding="utf-8")


def liste(nom):
    """Lignes non vides et non commentées d'un fichier de règles (en minuscules)."""
    fichier = (DONNEES if nom == "regles_apprises.txt" else RACINE) / nom
    if not fichier.exists():
        return []
    lignes = fichier.read_text(encoding="utf-8").splitlines()
    return [l.strip().lower() for l in lignes if l.strip() and not l.strip().startswith("#")]


def texte(nom):
    """Lignes non vides et non commentées, gardées telles quelles."""
    fichier = RACINE / nom
    if not fichier.exists():
        return []
    lignes = fichier.read_text(encoding="utf-8").splitlines()
    return [l.strip() for l in lignes if l.strip() and not l.strip().startswith("#")]


def parser_date(valeur):
    """Convertit une date ISO (avec ou sans fuseau) en datetime. Retourne None si impossible.
    Les dates avec fuseau sont converties en heure locale, sans fuseau."""
    if not valeur:
        return None
    t = str(valeur).strip().replace("Z", "+00:00")
    m = re.match(r"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?(.*)", t)
    if m:
        t = m.group(1) + (m.group(3) or "")
    try:
        d = datetime.fromisoformat(t)
    except ValueError:
        try:
            return datetime.fromisoformat(t[:10])
        except ValueError:
            return None
    if d.tzinfo is not None:
        d = d.astimezone().replace(tzinfo=None)
    return d
