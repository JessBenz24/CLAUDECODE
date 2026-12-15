"""Suivi des colis, liens de suivi, liens d'itinéraire et estimation de trajet.
Toute erreur réseau est ignorée : ces fonctions ne doivent jamais bloquer Jarvis."""
from urllib.parse import quote

import requests

from .config import reglage

LIENS = {
    "colissimo": "https://www.laposte.fr/outils/suivre-vos-envois?code={n}",
    "la poste": "https://www.laposte.fr/outils/suivre-vos-envois?code={n}",
    "chronopost": "https://www.chronopost.fr/tracking-no-cms/suivi-page?liparam={n}",
    "mondial relay": "https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition={n}",
    "ups": "https://www.ups.com/track?tracknum={n}",
    "dhl": "https://www.dhl.com/fr-fr/home/tracking.html?tracking-id={n}",
    "dpd": "https://www.dpd.fr/trace/{n}",
    "gls": "https://gls-group.com/FR/fr/suivi-colis?match={n}",
}


def lien_suivi(transporteur, numero):
    if not numero:
        return ""
    modele = LIENS.get((transporteur or "").lower().strip(), "https://parcelsapp.com/fr/tracking/{n}")
    return modele.format(n=quote(numero))


def statut_depuis_libelle(libelle):
    """Déduit le statut d'un colis à partir du libellé d'un événement de suivi."""
    l = (libelle or "").lower()
    if "livré" in l or "livre" in l:
        return "livre"
    if "point de retrait" in l or "point relais" in l or "disponible en point" in l:
        return "point_relais"
    if "en cours de livraison" in l or "en livraison" in l:
        return "en_livraison"
    if "anomalie" in l or "problème" in l or "probleme" in l or "incident" in l:
        return "probleme"
    if "retour" in l:
        return "retour"
    return "expedie"


def suivi_laposte(numero):
    """Interroge l'API La Poste « Suivi v2 » (clé gratuite). Retourne (statut, libellé) ou None."""
    cle = reglage("LAPOSTE_CLE_API")
    if not cle or not numero:
        return None
    try:
        r = requests.get(
            f"https://api.laposte.fr/suivi/v2/idships/{quote(numero)}",
            params={"lang": "fr_FR"},
            headers={"X-Okapi-Key": cle},
            timeout=20,
        )
        r.raise_for_status()
        evenements = r.json().get("shipment", {}).get("event", [])
        if not evenements:
            return None
        dernier = evenements[0]
        libelle = dernier.get("label", "")
        return statut_depuis_libelle(libelle), libelle
    except Exception:
        return None


def lien_itineraire(lieu):
    """Lien Google Maps : l'itinéraire part de la position actuelle de l'utilisateur."""
    if not lieu or lieu.lower() in ("visio", "visio (teams)", "téléphone", "domicile"):
        return ""
    if "visio" in lieu.lower() or "zoom" in lieu.lower() or "teams" in lieu.lower():
        return ""
    return "https://www.google.com/maps/dir/?api=1&destination=" + quote(lieu)


def minutes_de_trajet(lieu):
    """Estimation en voiture (Nominatim + OSRM publics). Retourne None si impossible."""
    depart = reglage("ADRESSE_DEPART")
    if not depart or not lieu:
        return None
    entetes = {"User-Agent": "Jarvis-local/1.0"}
    try:
        def geocoder(adresse):
            r = requests.get("https://nominatim.openstreetmap.org/search",
                             params={"q": adresse, "format": "json", "limit": 1},
                             headers=entetes, timeout=15)
            r.raise_for_status()
            data = r.json()
            return (data[0]["lon"], data[0]["lat"]) if data else None

        a, b = geocoder(depart), geocoder(lieu)
        if not a or not b:
            return None
        r = requests.get(f"https://router.project-osrm.org/route/v1/driving/{a[0]},{a[1]};{b[0]},{b[1]}",
                         params={"overview": "false"}, headers=entetes, timeout=15)
        r.raise_for_status()
        return round(r.json()["routes"][0]["duration"] / 60)
    except Exception:
        return None
