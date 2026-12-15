"""Les régions (lobes) du cerveau : à quelle région appartient chaque type d'élément."""

ZONES = ["priorites", "paiements", "rdv", "infos", "colis", "verifier"]

ZONE_DU_TYPE = {
    "paiement": "paiements", "remboursement": "paiements", "abonnement": "paiements",
    "rendez_vous": "rdv",
    "information": "infos", "a_repondre": "infos",
    "colis": "colis", "commande": "colis", "retour": "colis", "demarche": "infos",
}


def zone_du_type(type_element):
    return ZONE_DU_TYPE.get(type_element, "infos")
