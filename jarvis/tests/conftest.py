"""Outils de test : un faux Outlook et une fausse IA. Aucun test n'appelle Microsoft ni Anthropic."""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

SOURCE = Path(__file__).resolve().parent.parent
_RACINE = Path(tempfile.mkdtemp(prefix="jarvis-test-"))
_DEPOT = Path(tempfile.mkdtemp(prefix="jarvis-depot-"))
os.environ["JARVIS_RACINE"] = str(_RACINE)
os.environ["JARVIS_DEPOT"] = str(_DEPOT)
sys.path.insert(0, str(SOURCE))

from jarvis import analyse, config  # noqa: E402
from jarvis import stockage as db  # noqa: E402
from jarvis.moteur import Moteur  # noqa: E402

REGLAGES = "MODE_DEMO=non\nCLAUDE_API_KEY=\nBUDGET_MENSUEL=20\nSILENCE_DEBUT=25\nSILENCE_FIN=0\n"


class FauxOutlook:
    """Enregistre tout ce que Jarvis demande à Outlook. Il n'a volontairement AUCUNE méthode pour
    répondre à une invitation : si le code essayait d'en appeler une, le test échouerait."""

    def __init__(self):
        self.appels = []
        self.agenda = []          # événements déjà présents dans l'agenda
        self.envoyes = []
        self.brouillons = []
        self.suivant = 0

    def noter(self, nom, *args):
        self.appels.append((nom,) + args)

    def appeles(self, nom):
        return [a for a in self.appels if a[0] == nom]

    def connecte(self):
        return True

    def pieces_jointes(self, mail_id):
        return []

    def categoriser(self, mail_id, cats):
        self.noter("categoriser", mail_id, cats)

    def marquer_lu(self, mail_id):
        self.noter("marquer_lu", mail_id)

    def a_repondu(self, conv):
        return False

    def deplacer(self, mail_id, dossier):
        self.noter("deplacer", mail_id, dossier)
        self.suivant += 1
        return f"{mail_id}-dans-{dossier}-{self.suivant}"

    def remettre_en_boite(self, mail_id):
        self.noter("remettre_en_boite", mail_id)
        return mail_id

    def evenement_existe(self, titre, debut, fin):
        for ev in self.agenda:
            if ev["titre"].lower() == titre.lower() and ev["debut"][:16] == debut[:16]:
                return ev["id"]
        return None

    def ajouter_agenda(self, titre, debut, fin, lieu):
        self.noter("ajouter_agenda", titre, debut)
        ev = {"id": f"ev{len(self.agenda) + 1}", "titre": titre, "debut": debut}
        self.agenda.append(ev)
        return ev

    def supprimer_evenement(self, event_id):
        self.noter("supprimer_evenement", event_id)
        self.agenda = [e for e in self.agenda if e["id"] != event_id]

    def envoyer(self, dest, objet, corps):
        self.noter("envoyer", dest)
        self.envoyes.append((dest, objet, corps))

    def creer_brouillon_neuf(self, dest, objet, corps):
        self.noter("creer_brouillon_neuf", dest)
        self.brouillons.append((dest, objet, corps))
        return f"brouillon{len(self.brouillons)}", "https://outlook.example/brouillon"

    def creer_brouillon(self, mail_id, texte):
        return ""


class FausseIA:
    """Réponses préparées par numéro de mail. Compte les appels, pour vérifier ce qui part vers l'IA."""

    def __init__(self):
        self.reponses = {}
        self.mails_vus = []

    def analyser_mail(self, mail, pieces=None):
        self.mails_vus.append(mail["id"])
        r = dict(self.reponses.get(mail["id"], {"categorie": "autre", "elements": []}))
        r.setdefault("elements", [])
        r.setdefault("est_newsletter", False)
        return r


@pytest.fixture(autouse=True)
def propre(monkeypatch):
    """Chaque test repart d'une base vide et de réglages simples."""
    if db.CHEMIN.exists():
        db.CHEMIN.unlink()
    (config.RACINE / "reglages.txt").write_text(REGLAGES, encoding="utf-8")
    shutil.copy(SOURCE / "confidentiels.txt", config.RACINE / "confidentiels.txt")
    shutil.copy(SOURCE / "mes_regles.txt", config.RACINE / "mes_regles.txt")
    for f in ("regles_apprises.txt", "emploi.txt"):
        (config.RACINE / f).unlink(missing_ok=True)
    shutil.rmtree(_DEPOT / ".claude", ignore_errors=True)
    db.initialiser()
    yield


@pytest.fixture
def ia(monkeypatch):
    fausse = FausseIA()
    monkeypatch.setattr(analyse, "analyser_mail", fausse.analyser_mail)
    return fausse


@pytest.fixture
def moteur():
    m = Moteur()
    m.outlook = FauxOutlook()
    return m


@pytest.fixture
def depot():
    """Un dépôt git vide et isolé, pour tester l'installation d'un skill et le retour en arrière."""
    subprocess.run(["git", "init", "-q"], cwd=_DEPOT, check=True)
    subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-qm", "départ"],
                   cwd=_DEPOT, check=True)
    return _DEPOT


def mail_graph(id_, de, adresse, sujet, corps="", **extra):
    """Un mail au format Microsoft Graph."""
    m = {"id": id_, "subject": sujet, "from": {"emailAddress": {"name": de, "address": adresse}},
         "receivedDateTime": "2026-12-15T08:00:00Z", "webLink": "https://outlook.example/" + id_,
         "conversationId": "conv-" + id_, "body": {"content": corps}, "categories": []}
    m.update(extra)
    return m
