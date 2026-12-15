"""Tri local des mails confidentiels (banque, impôts, France Travail, État).
Ces mails ne sont JAMAIS envoyés à l'IA : le tri se fait ici, par règles simples."""
import unicodedata

from .config import liste

URGENCE = [
    "mise en demeure", "impaye", "dernier rappel", "action requise", "date limite",
    "penalite", "fraude", "connexion inhabituelle", "suspect", "opposition", "saisie",
]
PUBLICITE = ["offre exclusive", "decouvrez", "newsletter", "promo", "soldes", "bon plan", "code promo"]


def normaliser(texte):
    """Minuscules, sans accents (pour comparer sans se tromper sur les accents)."""
    texte = unicodedata.normalize("NFKD", texte or "").encode("ascii", "ignore").decode()
    return texte.lower()


def est_confidentiel(adresse, nom):
    adresse = normaliser(adresse)
    nom = normaliser(nom)
    domaine = adresse.split("@")[-1]
    for regle in liste("confidentiels.txt"):
        regle = normaliser(regle)
        if "." in regle:
            # Un domaine : il doit être exactement ce domaine ou un sous-domaine de celui-ci
            # (ainsi booking.fr n'est pas pris pour ing.fr)
            if domaine == regle or domaine.endswith("." + regle):
                return True
        elif regle and (regle in adresse or regle in nom):
            return True
    return False


def tri(mail):
    """Retourne None si le mail n'est pas confidentiel.
    Sinon retourne {'ignore': True} (publicité) ou {'niveau': 2 ou 3}."""
    if not est_confidentiel(mail.get("adresse"), mail.get("expediteur")):
        return None
    sujet = normaliser(mail.get("sujet"))
    if any(p in sujet for p in PUBLICITE):
        return {"ignore": True}
    return {"niveau": 3 if any(u in sujet for u in URGENCE) else 2}
