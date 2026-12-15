#!/bin/bash
# Lancement de Jarvis sur Mac : crée l'environnement au premier lancement, puis ouvre le tableau de bord.
cd "$(dirname "$0")" || exit 1
PYTHON=$(command -v python3)
if [ -z "$PYTHON" ]; then
  echo "Python 3 est introuvable. Installez-le depuis python.org, puis relancez."
  read -r -p "Appuyez sur Entrée pour fermer."
  exit 1
fi
if [ ! -x ".venv/bin/python" ]; then
  echo "Installation de Jarvis, un instant..."
  "$PYTHON" -m venv .venv && .venv/bin/python -m pip install -r requirements.txt --quiet
fi
.venv/bin/python app.py
