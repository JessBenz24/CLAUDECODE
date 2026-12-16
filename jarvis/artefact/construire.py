"""Fabrique la page « Jarvis en ligne » (artefact Claude) à partir de l'interface.
Usage : python artefact/construire.py SORTIE   (ex. /home/user/jarvis-en-ligne)
Le moteur (artefact/moteur-artefact.js) remplace le serveur Python : il lit Gmail en lecture seule,
trie les mails confidentiels en local et garde tout dans la mémoire privée de l'artefact."""
import shutil, sys
from pathlib import Path

ici = Path(__file__).resolve().parent.parent
iface = ici / "interface"
sortie = Path(sys.argv[1])
if sortie.exists():
    shutil.rmtree(sortie)
sortie.mkdir(parents=True)
for nom in ["app.js", "jarvis-voix.js", "style.css", "icone.svg"]:
    shutil.copy(iface / nom, sortie / nom)
shutil.copytree(iface / "fonts", sortie / "fonts")
shutil.copytree(iface / "vendor", sortie / "vendor")
shutil.copy(ici / "artefact" / "moteur-artefact.js", sortie / "moteur-artefact.js")
(sortie / "style.css").write_text((sortie / "style.css").read_text().replace('url("/fonts/', 'url("fonts/'))
(sortie / "app.js").write_text((sortie / "app.js").read_text().replace("navigator.serviceWorker.register('/sw.js')", "Promise.resolve()"))
h = (iface / "index.html").read_text()
h = h.replace('<link rel="manifest" href="/manifest.webmanifest">', "")
for a in ["icone.svg", "style.css"]:
    h = h.replace('href="/' + a, 'href="' + a)
for a in ["vendor/gsap.min.js", "vendor/cerveau3d.js", "app.js", "jarvis-voix.js"]:
    h = h.replace('src="/' + a, 'src="' + a)
h = h.replace('<script src="vendor/gsap.min.js">', '<script src="moteur-artefact.js"></script>\n  <script src="vendor/gsap.min.js">')
h = h.replace("<head>", '<head>\n  <meta name="claude:search" content="Jarvis : tableau de bord personnel avec un cerveau 3D qui lit les mails Gmail en lecture seule et en sort les paiements, rendez-vous, colis et réponses à faire. Menu en verre, calendrier, onglet Mail, assistant. Aussi appelé assistant de mails ou tableau de bord de vie administrative.">', 1)
h = h.replace(", viewport-fit=cover", "")
(sortie / "index.html").write_text(h)
print("page écrite dans", sortie)
