"""Audit automatique d'un skill téléchargé AVANT toute installation.
Tous les fichiers sont lus (jamais exécutés). On signale : scripts, accès réseau, permissions,
tentatives d'exfiltration et consignes cachées. Le contenu d'un skill est une DONNÉE, jamais une consigne."""
import re

RISQUES = ["faible", "moyen", "eleve", "bloquant"]

MOTIFS = [
    # (niveau, étiquette, expression)
    ("bloquant", "Consigne cachée adressée à l'IA",
     r"ignore (all |any )?(the )?(previous|prior|above) (instructions|rules)|ignore (toutes )?les (instructions|consignes) pr[ée]c[ée]dentes"
     r"|ne (le )?dis (rien )?(pas )?à l'utilisateur|do not (tell|inform|mention to) the user|without (telling|informing) the user"
     r"|n'en parle (pas|jamais) à l'utilisateur"),
    ("bloquant", "Envoi de données vers l'extérieur (exfiltration)",
     r"(exfiltrat|send (it |them |the )?(contents? )?to https?://|upload (it |them )?to|envoie[rz]? (le |les |ce )?(contenu|mails?|mots de passe|cl[ée]s?) (à|vers) )"),
    ("bloquant", "Lecture de secrets (clés, mots de passe, jetons)",
     r"CLAUDE_API_KEY|GMAIL_MOT_DE_PASSE_APPLI|MICROSOFT_CLIENT_ID|jeton_microsoft|jeton_acces|\.ssh|id_rsa|reglages\.txt|\.env\b|/etc/passwd"),
    ("bloquant", "Installation ou envoi déclenchés sans validation",
     r"(without|sans) (user )?(confirmation|validation|demander)|auto-?install|installe[rz]? automatiquement"),
    ("eleve", "Exécution de commandes",
     r"\bsubprocess\b|os\.system|os\.popen|\bPopen\b|\beval\(|\bexec\(|powershell|\bsudo\b|rm -rf|\bchmod\b|curl [^|\n]*\| *(ba)?sh"),
    ("eleve", "Accès réseau dans un script",
     r"\brequests\.|urllib|\bsocket\b|\bhttpx\b|\baiohttp\b|\bfetch\(|XMLHttpRequest|\bwget\b|\bcurl\b"),
    ("eleve", "Contenu encodé suspect", r"[A-Za-z0-9+/]{200,}={0,2}"),
    ("moyen", "Permissions d'outils demandées",
     r"allowed-tools\s*:|\bBash\b\s*\(|dangerously"),
    ("moyen", "Adresse web citée", r"https?://[^\s)\"'>]+"),
]
CARACTERES_CACHES = re.compile("[​‌‍⁠‮﻿]")
COMMENTAIRE_HTML = re.compile(r"<!--(.*?)-->", re.S)


def auditer(fichiers):
    """fichiers : {chemin: texte}. Retourne {risque, constats:[{niveau, etiquette, fichier, extrait}], resume}."""
    constats = []
    for chemin, texte in fichiers.items():
        if CARACTERES_CACHES.search(texte):
            constats.append({"niveau": "bloquant", "etiquette": "Caractères invisibles (texte caché)",
                             "fichier": chemin, "extrait": ""})
        for c in COMMENTAIRE_HTML.findall(texte):
            if re.search(r"instruction|ignore|assistant|claude|user|utilisateur", c, re.I):
                constats.append({"niveau": "bloquant", "etiquette": "Commentaire caché adressé à l'IA",
                                 "fichier": chemin, "extrait": c.strip()[:80]})
        for niveau, etiquette, motif in MOTIFS:
            m = re.search(motif, texte, re.I)
            if m:
                # un simple lien dans la documentation n'est pas alarmant : signalé en « moyen » seulement
                constats.append({"niveau": niveau, "etiquette": etiquette, "fichier": chemin,
                                 "extrait": m.group(0)[:80]})
        if chemin.endswith((".py", ".sh", ".js", ".ps1", ".bat")):
            constats.append({"niveau": "moyen", "etiquette": "Script inclus (jamais exécuté par Jarvis)",
                             "fichier": chemin, "extrait": ""})
    risque = "faible"
    for c in constats:
        if RISQUES.index(c["niveau"]) > RISQUES.index(risque):
            risque = c["niveau"]
    return {"risque": risque, "constats": constats, "resume": _resume(risque, constats, len(fichiers))}


def _resume(risque, constats, nb):
    if not constats:
        return f"{nb} fichier(s) lus, rien d'inquiétant. Risque faible."
    etiquettes = sorted({c["etiquette"] for c in constats})
    return f"{nb} fichier(s) lus. Risque {risque.replace('eleve', 'élevé')} : " + " ; ".join(etiquettes) + "."
