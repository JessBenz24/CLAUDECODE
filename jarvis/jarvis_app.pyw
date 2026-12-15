"""Ouvre Jarvis comme une application : démarre le serveur en arrière-plan (sans fenêtre noire),
puis ouvre une fenêtre dédiée (Edge ou Chrome en mode application)."""
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

RACINE = Path(__file__).resolve().parent
sys.path.insert(0, str(RACINE))

from jarvis.config import entier  # noqa: E402

URL = f"http://127.0.0.1:{entier('PORT')}"


def serveur_actif():
    try:
        urllib.request.urlopen(URL + "/api/connexion", timeout=2)
        return True
    except Exception:
        return False


def demarrer_serveur():
    if serveur_actif():
        return
    env = dict(os.environ, JARVIS_NAVIGATEUR="non")
    subprocess.Popen([sys.executable, str(RACINE / "app.py")], cwd=str(RACINE), env=env,
                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    for _ in range(60):
        if serveur_actif():
            return
        time.sleep(0.5)


def ouvrir_fenetre():
    candidats = [
        Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe",
    ]
    navigateur = next((str(c) for c in candidats if c.exists()), None) or shutil.which("msedge")
    if navigateur:
        subprocess.Popen([navigateur, f"--app={URL}", "--window-size=1280,860"])
    else:
        webbrowser.open(URL)


if __name__ == "__main__":
    demarrer_serveur()
    ouvrir_fenetre()
