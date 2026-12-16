"""Jarvis : serveur local (tableau de bord, API et voix). Lancement : python app.py"""
import hashlib
import hmac
import logging
import os
import secrets
import threading
import time
import webbrowser
from collections import Counter
from datetime import date, datetime

from flask import Flask, abort, jsonify, make_response, redirect, request, send_from_directory

from jarvis import actions, analyse, apprentissage, classement, demo, en_cours, envoi, evolution, suivi, veille, verifier
from jarvis import stockage as db
from jarvis import voix
from jarvis.config import DONNEES, INTERFACE, ecrire_reglage, entier, oui, reglage
from jarvis.moteur import Moteur, passer_en_demo, resume_du_jour
from jarvis.analyse import MOIS, cout_du_mois

app = Flask(__name__, static_folder=None)
MOTEUR = Moteur()
JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
JETON_ACCES = DONNEES / "jeton_acces.txt"


# ----- Accès ------------------------------------------------------------------
# En ligne (JARVIS_EN_LIGNE=1) : tout est protégé par un mot de passe (JARVIS_MOT_DE_PASSE, réglage secret de
# l'hébergeur). En local : réservé à cet ordinateur, et au téléphone seulement avec le jeton.
EN_LIGNE = os.environ.get("JARVIS_EN_LIGNE") == "1"
PAGE_CONNEXION = """<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Jarvis</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f7ff;font-family:system-ui,sans-serif">
<form method="post" action="/connexion" style="background:#fff;padding:28px;border-radius:22px;box-shadow:0 20px 60px rgba(40,70,120,.18);width:min(320px,86vw);display:grid;gap:14px">
<strong style="font-size:22px;color:#14233a">Jarvis</strong>__ERREUR__
<input type="password" name="mot_de_passe" placeholder="Mot de passe" autofocus required style="padding:12px 14px;border:1px solid #cfd8ea;border-radius:12px;font-size:16px">
<button style="padding:12px;border:0;border-radius:12px;background:#2f7fd8;color:#fff;font-size:16px;font-weight:600">Entrer</button></form></body></html>"""
_ECHECS = {}   # adresse -> (nombre d'échecs, heure du dernier)


def _secret_session():
    return (os.environ.get("JARVIS_SECRET_SESSION") or "").encode("utf-8")


def _jeton_session():
    """Valeur du cookie : dérivée du mot de passe et du secret de session, jamais le mot de passe lui-même."""
    return hmac.new(_secret_session(), (os.environ.get("JARVIS_MOT_DE_PASSE") or "").encode("utf-8"), hashlib.sha256).hexdigest()


def _bloque(adresse):
    n, t = _ECHECS.get(adresse, (0, 0))
    return n >= 5 and time.time() - t < 600      # 5 erreurs : 10 minutes de pause


@app.route("/connexion", methods=["GET", "POST"])
def connexion():
    if not EN_LIGNE:
        abort(404)
    adresse = request.headers.get("X-Forwarded-For", request.remote_addr or "").split(",")[0].strip()
    erreur = ""
    if request.method == "POST":
        attendu = os.environ.get("JARVIS_MOT_DE_PASSE") or ""
        if _bloque(adresse):
            erreur = "Trop d'essais. Réessaie dans quelques minutes."
        elif attendu and _secret_session() and hmac.compare_digest(request.form.get("mot_de_passe", ""), attendu):
            _ECHECS.pop(adresse, None)
            rep = make_response(redirect("/"))
            rep.set_cookie("jarvis_session", _jeton_session(), httponly=True, samesite="Strict",
                           secure=request.headers.get("X-Forwarded-Proto", request.scheme) == "https", max_age=60 * 60 * 24 * 30)
            return rep
        else:
            n, _ = _ECHECS.get(adresse, (0, 0))
            _ECHECS[adresse] = (n + 1, time.time())
            erreur = erreur or "Mot de passe incorrect."
    html = PAGE_CONNEXION.replace("__ERREUR__", f'<span style="color:#e5253a;font-size:14px">{erreur}</span>' if erreur else "")
    return make_response(html, 403 if erreur else 200)


@app.before_request
def controler_acces():
    if EN_LIGNE:
        if request.path in ("/connexion", "/sante"):
            return
        if not (os.environ.get("JARVIS_MOT_DE_PASSE") and _secret_session()):
            abort(503)                            # pas de mot de passe configuré : on ne sert rien
        cookie = request.cookies.get("jarvis_session", "")
        if cookie and hmac.compare_digest(cookie, _jeton_session()):
            return
        if request.path.startswith("/api/"):
            abort(401)
        return redirect("/connexion")
    if request.remote_addr in ("127.0.0.1", "::1", None):
        return
    if not oui("ACCES_TELEPHONE") or not JETON_ACCES.exists():
        abort(403)
    jeton = JETON_ACCES.read_text(encoding="utf-8").strip()
    if request.cookies.get("jarvis_acces") == jeton or request.args.get("cle") == jeton:
        return
    abort(403)


@app.get("/sante")
def sante():
    return "ok"


@app.after_request
def ajouter_cookie_acces(reponse):
    if request.args.get("cle") and JETON_ACCES.exists() and request.remote_addr not in ("127.0.0.1", "::1"):
        reponse.set_cookie("jarvis_acces", JETON_ACCES.read_text(encoding="utf-8").strip(),
                           httponly=True, samesite="Strict", max_age=60 * 60 * 24 * 365)
    reponse.headers["X-Content-Type-Options"] = "nosniff"
    return reponse


# ----- Fichiers de l'interface ---------------------------------------------
@app.get("/")
def accueil():
    return send_from_directory(INTERFACE, "index.html")


@app.get("/<path:chemin>")
def fichier(chemin):
    if chemin.startswith("api/"):
        abort(404)
    return send_from_directory(INTERFACE, chemin)


# ----- API -------------------------------------------------------------------
@app.get("/api/donnees")
def api_donnees():
    return jsonify(tableau())


@app.post("/api/action")
def api_action():
    corps = request.get_json(silent=True) or {}
    return jsonify(actions.executer(MOTEUR, str(corps.get("action", "")), corps))


@app.post("/api/jarvis")
def api_jarvis():
    corps = request.get_json(silent=True) or {}
    texte = str(corps.get("texte", ""))[:1000]
    historique = corps.get("historique", [])
    if not isinstance(historique, list):
        historique = []
    return jsonify(voix.repondre(MOTEUR, texte, historique))


@app.post("/api/connexion")
def api_connexion_demarrer():
    try:
        return jsonify(MOTEUR.outlook.demarrer_connexion())
    except Exception as e:
        return jsonify({"erreur": str(e)}), 400


@app.get("/api/connexion")
def api_connexion_etat():
    return jsonify({"etat": MOTEUR.outlook.etat_connexion(), "erreur": MOTEUR.outlook.erreur})


@app.post("/api/demo/mail")
def api_demo_mail():
    """Mode démonstration : simule l'arrivée d'un mail (une impulsion part dans le cerveau)."""
    if not oui("MODE_DEMO"):
        abort(404)
    corps = request.get_json(silent=True) or {}
    demo.simuler_mail(critique=bool(corps.get("critique")))
    return jsonify({"ok": True})


@app.post("/api/mode")
def api_mode():
    corps = request.get_json(silent=True) or {}
    passer_en_demo(bool(corps.get("demo")))
    MOTEUR.actualiser()
    return jsonify({"ok": True})


# ----- Données du tableau de bord -------------------------------------------
def tableau():
    now = datetime.now()
    mode = "demo" if oui("MODE_DEMO") else ("reel" if MOTEUR.outlook.connecte() else "non_connecte")
    prenom = db.etat_lire("prenom", "")
    salut = ("Bonjour" if now.hour < 18 else "Bonsoir") + (f" {prenom}" if prenom else "")
    elements = []
    for e in db.elements():
        if e["statut"] == "fait" and e["fait_le"] and e["fait_le"] < _il_y_a(30):
            continue
        e["demo"] = e["origine"] == "demo"
        e["lien_itineraire"] = suivi.lien_itineraire(e["lieu"]) if e["type"] == "rendez_vous" else ""
        elements.append(e)
    return {
        "mode": mode,
        "salut": salut,
        "date": f"{JOURS[now.weekday()]} {now.day} {MOIS[now.month - 1]} {now.year}",
        "synthese": resume_du_jour(),
        "statut": {"texte": MOTEUR.statut["texte"], "erreur": MOTEUR.statut["erreur"],
                   "dernier_cycle": MOTEUR.dernier_cycle},
        "config": {"client_id": bool(reglage("MICROSOFT_CLIENT_ID")), "cle_claude": bool(reglage("CLAUDE_API_KEY")),
                   "connecte": mode == "reel"},
        "elements": elements,
        "en_cours": en_cours.en_cours(),
        "a_verifier": {
            "propositions": verifier.en_attente(),
            "classements": classement.journal_recent(20),
            "agenda": db.lire("SELECT * FROM agenda_journal ORDER BY id DESC LIMIT 20"),
            "envois": envoi.recents(10),
            "envoi_en_attente": envoi.en_attente(),
        },
        "evolution": {
            "propositions": [dict(e, etapes=evolution.ETAPES, resume3=evolution.resume_trois_lignes(e))
                             for e in evolution.evolutions()],
            "journal": apprentissage.journal(),
            "fiches": veille.fiches(),
            "derniere_veille": db.etat_lire("derniere_veille_ok", ""),
        },
        "evenements": db.lire("SELECT id, genre, zone, niveau FROM evenements ORDER BY id DESC LIMIT 30"),
        "newsletters": db.lire("SELECT * FROM newsletters WHERE statut != 'desabonne' ORDER BY nombre DESC"),
        "stats": statistiques(now),
        "budget": {"utilise": round(cout_du_mois()["cout"], 2), "maximum": reglage("BUDGET_MENSUEL")},
    }


def _il_y_a(jours):
    from datetime import timedelta
    return (datetime.now() - timedelta(days=jours)).isoformat(timespec="seconds")


def statistiques(now):
    mois = now.strftime("%Y-%m")
    traites = db.lire("SELECT categorie, origine FROM mails WHERE traite_le LIKE ?", (mois + "%",))
    confidentiels = sum(1 for m in traites if m["origine"] == "local")
    analyses = len(traites) - confidentiels
    categories = Counter(m["categorie"] for m in traites if m["origine"] == "ia")
    actifs_abo = [e for e in db.elements("actif") if e["type"] == "abonnement" and e["montant"]]
    par_mois = sum(e["montant"] for e in actifs_abo if e["periodicite"] != "annuel")
    par_an = sum(e["montant"] for e in actifs_abo if e["periodicite"] == "annuel")
    mensuel_total = round(par_mois + par_an / 12, 2)

    historique = []
    for i in range(5, -1, -1):
        annee, numero = now.year, now.month - i
        while numero <= 0:
            numero += 12
            annee -= 1
        cle = f"{annee}-{numero:02d}"
        total = db.un("SELECT COALESCE(SUM(montant),0) AS t FROM depenses WHERE date LIKE ?", (cle + "%",))
        historique.append({"mois": cle, "libelle": MOIS[numero - 1][:4].capitalize(), "total": round(total["t"], 2)})

    top = db.lire("SELECT libelle, expediteur, montant FROM depenses WHERE date LIKE ? "
                  "ORDER BY montant DESC LIMIT 5", (mois + "%",))
    depenses_mois = round(sum(h["total"] for h in historique[-1:]), 2)
    return {
        "analyses": analyses,
        "confidentiels": confidentiels,
        "temps_gagne_min": round(analyses * 0.5),
        "abonnements_mois": mensuel_total,
        "abonnements_an": round(mensuel_total * 12, 2),
        "categories": categories.most_common(),
        "historique": historique,
        "depenses_mois": depenses_mois,
        "top": top,
    }


# ----- Démarrage -----------------------------------------------------------
def preparer():
    """Prépare les données et lance la surveillance des mails (une seule fois)."""
    DONNEES.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=DONNEES / "jarvis.log", level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(message)s", encoding="utf-8")
    db.initialiser()
    if oui("MODE_DEMO"):
        demo.remplir()
    if not EN_LIGNE and not JETON_ACCES.exists():
        JETON_ACCES.write_text(secrets.token_urlsafe(24), encoding="utf-8")
    MOTEUR.demarrer()


def principal():
    preparer()
    port = entier("PORT")
    hote = "0.0.0.0" if oui("ACCES_TELEPHONE") else "127.0.0.1"
    url = f"http://127.0.0.1:{port}"
    if os.environ.get("JARVIS_NAVIGATEUR", "oui") != "non":
        threading.Timer(1.5, webbrowser.open, [url]).start()
    print(f"Jarvis est lancé sur {url}")
    app.run(host=hote, port=port, threaded=True, debug=False, use_reloader=False)


if __name__ == "__main__":
    principal()
