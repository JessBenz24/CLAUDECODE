"""Point d'entrée en ligne : gunicorn wsgi:app (un seul processus, car la surveillance des mails tourne dedans)."""
import app as jarvis_app

jarvis_app.preparer()
app = jarvis_app.app
