"""Évolution sous contrôle : installer ou modifier un skill passe TOUJOURS par 8 étapes,
dont la validation de l'utilisateur. Rien n'est installé par un mail, une page web ou un skill téléchargé.

  1. proposition   2. audit automatique   3. essai dans une copie isolée   4. tests
  5. validation par l'utilisateur (résumé en 3 lignes + niveau de risque)
  6. installation dans .claude/skills/   7. commit git   8. retour en arrière (git revert)
"""
import ast
import json
import logging
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from . import audit
from . import stockage as db
from .config import DEPOT

journal = logging.getLogger("jarvis")
ETAPES = ["proposition", "audit", "essai isolé", "tests", "validation", "installation", "commit", "retour arrière"]
LIMITE_FICHIERS, LIMITE_OCTETS = 40, 300_000
NOM_VALIDE = re.compile(r"^[a-z0-9][a-z0-9-]{1,62}$")


def dossier_skills():
    return DEPOT / ".claude" / "skills"


def _maj(eid, **champs):
    champs["maj_le"] = db.maintenant()
    sets = ",".join(f"{k}=?" for k in champs)
    db.executer(f"UPDATE evolutions SET {sets} WHERE id=?", [*champs.values(), eid])


def lire(eid):
    e = db.un("SELECT * FROM evolutions WHERE id=?", (eid,))
    if e:
        e["audit"] = json.loads(e["audit"] or "{}")
        e["contenu"] = json.loads(e["contenu"] or "{}")
    return e


def evolutions():
    lignes = db.lire("SELECT id FROM evolutions ORDER BY id DESC")
    return [lire(l["id"]) for l in lignes]


def en_attente():
    return db.lire("SELECT id, nom, risque, statut FROM evolutions WHERE statut IN ('a_valider','proposee','bloquee')")


# ----- Étape 1 : proposition ----------------------------------------------------
def proposer_skill(nom, fichiers, resume, source="", url="", origine="reel"):
    """Enregistre une proposition. `fichiers` : {chemin_relatif: texte}. Rien n'est écrit sur le disque."""
    eid = db.executer(
        "INSERT INTO evolutions(genre, nom, resume, source, url, statut, etape, contenu, origine, cree_le, maj_le) "
        "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        ("skill", nom, resume, source, url, "proposee", 1, json.dumps(fichiers), origine, db.maintenant(),
         db.maintenant()))
    db.evenement("evolution", "evolution", 1)
    return eid


# ----- Étapes 2 à 4 : audit, essai isolé, tests (automatiques) --------------------
def preparer(eid):
    """Audite, essaie dans une copie isolée, teste. Passe à « à valider » ou « bloquée »."""
    e = lire(eid)
    if not e or e["statut"] not in ("proposee",):
        return e
    fichiers = e["contenu"]
    rapport = audit.auditer(fichiers)
    _maj(eid, audit=json.dumps(rapport), risque=rapport["risque"], etape=2)
    if rapport["risque"] == "bloquant":
        _maj(eid, statut="bloquee", note="Audit : risque bloquant. Rien ne sera installé.")
        return lire(eid)
    ok, message = essai_isole(e["nom"], fichiers)
    _maj(eid, etape=3)
    if not ok:
        _maj(eid, statut="echec_essai", note=message)
        return lire(eid)
    ok, message = tests(e["nom"], fichiers)
    _maj(eid, etape=4)
    if not ok:
        _maj(eid, statut="echec_tests", note=message)
        return lire(eid)
    _maj(eid, statut="a_valider", etape=5, note="")
    return lire(eid)


def _chemins_sains(fichiers):
    if not fichiers or len(fichiers) > LIMITE_FICHIERS:
        return "Trop de fichiers (ou aucun)."
    if sum(len(t.encode("utf-8")) for t in fichiers.values()) > LIMITE_OCTETS:
        return "Skill trop volumineux."
    for c in fichiers:
        p = Path(c)
        if p.is_absolute() or ".." in p.parts or c.startswith(("/", "\\")) or ":" in c:
            return f"Chemin refusé : {c}"
    return ""


def _frontmatter(texte):
    m = re.match(r"^---\r?\n(.*?)\r?\n---", texte, re.S)
    champs = {}
    if m:
        for ligne in m.group(1).splitlines():
            if ":" in ligne:
                k, _, v = ligne.partition(":")
                champs[k.strip()] = v.strip()
    return champs


def essai_isole(nom, fichiers):
    """Écrit le skill dans un dossier temporaire et vérifie sa structure. Rien n'est exécuté."""
    if not NOM_VALIDE.match(nom or ""):
        return False, "Nom de skill invalide (lettres minuscules, chiffres et tirets)."
    probleme = _chemins_sains(fichiers)
    if probleme:
        return False, probleme
    tmp = Path(tempfile.mkdtemp(prefix="jarvis-essai-"))
    try:
        for chemin, texte in fichiers.items():
            cible = tmp / nom / chemin
            cible.parent.mkdir(parents=True, exist_ok=True)
            cible.write_text(texte, encoding="utf-8")
        if not (tmp / nom / "SKILL.md").exists():
            return False, "Il manque le fichier SKILL.md."
        return True, ""
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def tests(nom, fichiers):
    """Tests de structure : SKILL.md valide, syntaxe des scripts Python (sans les exécuter)."""
    fm = _frontmatter(fichiers.get("SKILL.md", ""))
    if not fm.get("name") or not fm.get("description"):
        return False, "SKILL.md : « name » et « description » sont obligatoires."
    if fm["name"] != nom:
        return False, f"SKILL.md : le nom « {fm['name']} » ne correspond pas à « {nom} »."
    for chemin, texte in fichiers.items():
        if chemin.endswith(".py"):
            try:
                ast.parse(texte)
            except SyntaxError as err:
                return False, f"{chemin} : erreur de syntaxe ligne {err.lineno}."
    return True, ""


# ----- Étape 5 : résumé pour l'utilisateur -----------------------------------------
def resume_trois_lignes(e):
    risque = (e.get("risque") or "faible").replace("eleve", "élevé")
    return [f"Ce que c'est : {e['resume'] or e['nom']}",
            f"D'où ça vient : {e['source'] or 'source inconnue'} {e['url'] or ''}".strip(),
            f"Risque {risque}. {(e.get('audit') or {}).get('resume', '')}".strip()]


# ----- Étapes 6 et 7 : installation et commit (SEULEMENT après validation) ----------
def _git(*args):
    r = subprocess.run(["git", "-c", "user.name=Jarvis", "-c", "user.email=jarvis@localhost", *args],
                       cwd=DEPOT, capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip()[:300])
    return r.stdout.strip()


def _assurer_depot():
    if subprocess.run(["git", "rev-parse", "--git-dir"], cwd=DEPOT, capture_output=True).returncode != 0:
        _git("init")


def valider(eid):
    """L'utilisateur a validé : installation puis commit git (réversible)."""
    e = lire(eid)
    if not e or e["statut"] != "a_valider":
        return {"ok": False, "message": "Cette proposition n'est pas prête à être validée."}
    if e["origine"] == "demo":
        _maj(eid, statut="installee", etape=7, commit_sha="demo0000")
        return {"ok": True, "message": "Simulation : en mode réel, le skill serait installé et enregistré dans git."}
    _assurer_depot()
    racine = dossier_skills() / e["nom"]
    existait = racine.exists()
    racine.mkdir(parents=True, exist_ok=True)
    for chemin, texte in e["contenu"].items():
        cible = racine / chemin
        cible.parent.mkdir(parents=True, exist_ok=True)
        cible.write_text(texte, encoding="utf-8")
    _maj(eid, etape=6)
    rel = str(racine.relative_to(DEPOT))
    _git("add", "--", rel)
    _git("commit", "-m", f"Jarvis : {'mise à jour' if existait else 'installation'} du skill {e['nom']}", "--", rel)
    sha = _git("rev-parse", "HEAD")
    _maj(eid, statut="installee", etape=7, commit_sha=sha)
    return {"ok": True, "message": f"Le skill « {e['nom']} » est installé. Vous pouvez revenir en arrière en un clic."}


def refuser(eid):
    e = lire(eid)
    if not e or e["statut"] in ("installee", "annulee"):
        return {"ok": False, "message": "Cette proposition ne peut plus être refusée."}
    _maj(eid, statut="refusee", note="Refusée par l'utilisateur.")
    return {"ok": True, "message": "D'accord, je ne l'installe pas."}


# ----- Étape 8 : retour en arrière ---------------------------------------------------
def annuler(eid):
    e = lire(eid)
    if not e or e["statut"] != "installee":
        return {"ok": False, "message": "Ce skill n'est pas installé."}
    if e["origine"] != "demo":
        _git("revert", "--no-edit", e["commit_sha"])
    _maj(eid, statut="annulee", etape=8, note="Retour en arrière effectué.")
    return {"ok": True, "message": f"Retour en arrière effectué : « {e['nom']} » est retiré."}


# ----- Point d'entrée des boutons -------------------------------------------------------
def agir(m, action, eid, p=None):
    p = p or {}
    try:
        if action == "preparer":
            lire_e = preparer(eid)
            return {"ok": True, "message": "Audit et essai terminés.", "evolution": lire_e}
        if action == "valider":
            return valider(eid)
        if action == "refuser":
            return refuser(eid)
        if action == "annuler":
            return annuler(eid)
        if action == "veille":
            from . import veille
            return veille.lancer(manuel=True)
        if action == "proposer_fiche":
            from . import veille
            return veille.proposer_depuis_fiche(int(p.get("fiche", 0)))
    except RuntimeError as err:
        journal.exception("Évolution en erreur")
        return {"ok": False, "message": f"Je n'ai pas pu terminer : {err}"}
    return {"ok": False, "message": "Action inconnue."}
