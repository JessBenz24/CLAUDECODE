"""Alertes sur l'ordinateur (plyer, avec repli natif) et sur le téléphone (ntfy)."""
import subprocess
import sys

import requests

from .config import reglage


def ordinateur(titre, message):
    try:
        from plyer import notification
        notification.notify(title=titre, message=message[:250], app_name="Jarvis", timeout=10)
        return
    except Exception:
        pass
    try:
        propre = message.replace('"', "'")[:250]
        if sys.platform == "darwin":
            subprocess.run(["osascript", "-e", f'display notification "{propre}" with title "{titre}"'])
        elif sys.platform.startswith("linux"):
            subprocess.run(["notify-send", titre, propre])
    except Exception:
        pass


def telephone(titre, message, priorite=4, lien=None):
    sujet = reglage("NTFY_SUJET")
    if not sujet:
        return
    corps = {"topic": sujet, "title": titre, "message": message, "priority": priorite}
    if lien and lien.startswith("https://"):
        corps["click"] = lien
    try:
        requests.post("https://ntfy.sh", json=corps, timeout=15)
    except Exception:
        pass


def alerter(titre, message, niveau=2, lien=None):
    ordinateur(titre, message)
    telephone(titre, message, 5 if niveau >= 3 else 4, lien)
