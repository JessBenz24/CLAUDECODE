"""Détection de la recherche d'emploi (zone sensible). Jarvis peut analyser ces mails avec l'IA,
mais ne fait jamais rien sans validation. Les mots-clés et expéditeurs sont dans emploi.txt."""
from .confidentiel import normaliser
from .config import liste

PAR_DEFAUT = ["candidature", "recruteur", "recrutement", "entretien d'embauche", "offre d'emploi",
              "processus de recrutement", "votre profil a retenu"]


def est_emploi(mail):
    """Vrai si le mail concerne la recherche d'emploi (mots-clés dans l'objet, ou expéditeur listé)."""
    regles = [normaliser(r) for r in (liste("emploi.txt") or PAR_DEFAUT)]
    sujet = normaliser(mail.get("sujet"))
    adresse = normaliser(mail.get("adresse"))
    nom = normaliser(mail.get("expediteur"))
    for r in regles:
        if "@" in r or ("." in r and " " not in r):
            if adresse.endswith(r) or adresse.split("@")[-1].endswith(r):
                return True
        elif r and (r in sujet or r in nom):
            return True
    return False
