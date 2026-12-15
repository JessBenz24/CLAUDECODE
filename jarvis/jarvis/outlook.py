"""Connexion à Outlook / Hotmail via Microsoft Graph (device code flow).
Permissions : Mail.ReadWrite, Mail.Send, Calendars.ReadWrite, User.Read.
Mail.Send ne sert qu'à l'envoi demandé par l'utilisateur et confirmé par un « oui » explicite (envoi.py).
Jarvis ne répond JAMAIS à une invitation Outlook (répondre enverrait un mail)."""
import threading

import requests

from .config import DONNEES, reglage

GRAPH = "https://graph.microsoft.com/v1.0"
AUTORITE = "https://login.microsoftonline.com/common"
SCOPES = ["Mail.ReadWrite", "Mail.Send", "Calendars.ReadWrite", "User.Read"]
DOSSIER_RACINE = "Jarvis"
DOSSIERS_EXCLUS = ["junkemail", "deleteditems", "sentitems", "drafts", "outbox"]
CACHE = DONNEES / "jeton_microsoft.bin"


class Outlook:
    def __init__(self):
        self._en_cours = False
        self._app = None
        self._cache = None
        self._flow = None
        self.erreur = ""
        self._dossiers = {}

    # ----- Connexion -------------------------------------------------------
    def _msal(self):
        import msal  # importé ici : le mode démo fonctionne sans msal installé
        cache = msal.SerializableTokenCache()
        if CACHE.exists():
            cache.deserialize(CACHE.read_text(encoding="utf-8"))
        app = msal.PublicClientApplication(reglage("MICROSOFT_CLIENT_ID"), authority=AUTORITE,
                                           token_cache=cache)
        return app, cache

    def _sauver(self, cache):
        if cache.has_state_changed:
            DONNEES.mkdir(parents=True, exist_ok=True)
            CACHE.write_text(cache.serialize(), encoding="utf-8")

    def _jeton(self):
        if not reglage("MICROSOFT_CLIENT_ID"):
            return None
        try:
            app, cache = self._msal()
            comptes = app.get_accounts()
            if not comptes:
                return None
            r = app.acquire_token_silent(SCOPES, account=comptes[0])
            self._sauver(cache)
            return r.get("access_token") if r else None
        except Exception:
            return None

    def connecte(self):
        return self._jeton() is not None

    def demarrer_connexion(self):
        """Lance le device code flow. Retourne le code à taper sur microsoft.com/devicelogin."""
        if not reglage("MICROSOFT_CLIENT_ID"):
            raise RuntimeError("MICROSOFT_CLIENT_ID est vide dans reglages.txt")
        self._app, self._cache = self._msal()
        self._flow = self._app.initiate_device_flow(scopes=SCOPES)
        if "user_code" not in self._flow:
            raise RuntimeError(self._flow.get("error_description", "Connexion impossible"))
        self._en_cours = True
        self.erreur = ""
        threading.Thread(target=self._attendre, daemon=True).start()
        return {"code": self._flow["user_code"], "url": self._flow["verification_uri"]}

    def _attendre(self):
        try:
            r = self._app.acquire_token_by_device_flow(self._flow)
            if "access_token" in r:
                self._sauver(self._cache)
            else:
                self.erreur = r.get("error_description", "Connexion annulée")
        except Exception as e:
            self.erreur = str(e)
        finally:
            self._en_cours = False

    def etat_connexion(self):
        if self._en_cours:
            return "en_attente"
        if self.erreur:
            return "erreur"
        return "connecte" if self.connecte() else "non_connecte"

    # ----- Appels Graph ----------------------------------------------------
    def _req(self, methode, chemin, entetes=None, **kw):
        jeton = self._jeton()
        if not jeton:
            raise RuntimeError("Outlook n'est pas connecté")
        entetes = dict(entetes or {})
        entetes["Authorization"] = f"Bearer {jeton}"
        r = requests.request(methode, GRAPH + chemin, headers=entetes, timeout=60, **kw)
        r.raise_for_status()
        return r.json() if r.content else {}

    def _dossiers_exclus(self):
        ids = set()
        for nom in DOSSIERS_EXCLUS:
            try:
                ids.add(self._req("GET", f"/me/mailFolders/{nom}", params={"$select": "id"})["id"])
            except Exception:
                pass
        return ids

    def nouveaux_mails(self, depuis, onglet_autres=False):
        """Mails reçus depuis la date donnée (datetime en UTC), hors dossiers exclus."""
        params = {
            "$filter": f"receivedDateTime ge {depuis.strftime('%Y-%m-%dT%H:%M:%SZ')}",
            "$orderby": "receivedDateTime asc",
            "$top": "50",
            "$select": ("id,subject,from,receivedDateTime,webLink,importance,hasAttachments,"
                        "conversationId,parentFolderId,categories,inferenceClassification,isRead,body,meetingMessageType"),
        }
        data = self._req("GET", "/me/messages", params=params,
                         entetes={"Prefer": 'outlook.body-content-type="text"'})
        exclus = self._dossiers_exclus()
        mails = []
        for m in data.get("value", []):
            if m.get("parentFolderId") in exclus:
                continue
            if not onglet_autres and m.get("inferenceClassification") == "other":
                continue
            mails.append(m)
        return mails

    def pieces_jointes(self, mail_id):
        data = self._req("GET", f"/me/messages/{mail_id}/attachments",
                         params={"$select": "name,contentType,size,contentBytes"})
        return [a for a in data.get("value", []) if a.get("@odata.type", "").endswith("fileAttachment")]

    def categoriser(self, mail_id, categories):
        self._req("PATCH", f"/me/messages/{mail_id}", json={"categories": categories})

    def marquer_lu(self, mail_id):
        self._req("PATCH", f"/me/messages/{mail_id}", json={"isRead": True})

    def a_repondu(self, conversation_id):
        """Vrai si l'utilisateur a envoyé un message dans cette conversation."""
        data = self._req("GET", "/me/mailFolders/sentitems/messages",
                         params={"$filter": f"conversationId eq '{conversation_id}'", "$top": "1",
                                 "$select": "id"})
        return bool(data.get("value"))

    def ajouter_agenda(self, titre, debut, fin, lieu):
        """Crée l'événement (catégorie « Jarvis », rappel 30 minutes avant). Retourne l'événement créé."""
        corps = {
            "subject": titre,
            "start": {"dateTime": debut, "timeZone": reglage("FUSEAU_OUTLOOK")},
            "end": {"dateTime": fin or debut, "timeZone": reglage("FUSEAU_OUTLOOK")},
            "location": {"displayName": lieu or ""},
            "categories": ["Jarvis"],
            "isReminderOn": True, "reminderMinutesBeforeStart": 30,
        }
        return self._req("POST", "/me/events", json=corps)

    def evenement_existe(self, titre, debut, fin):
        """Id d'un événement déjà présent à la même heure avec le même titre, sinon None."""
        from datetime import datetime, timedelta
        d = datetime.fromisoformat(debut[:19])
        f = datetime.fromisoformat((fin or debut)[:19]) + timedelta(minutes=1)
        data = self._req("GET", "/me/calendarView", params={
            "startDateTime": (d - timedelta(minutes=1)).isoformat(), "endDateTime": f.isoformat(),
            "$select": "id,subject,start"}, entetes={"Prefer": f'outlook.timezone="{reglage("FUSEAU_OUTLOOK")}"'})
        cible = titre.strip().lower()
        for ev in data.get("value", []):
            if (ev.get("subject") or "").strip().lower() == cible:
                return ev["id"]
        return None

    def supprimer_evenement(self, event_id):
        """Annule un ajout fait par Jarvis (l'événement qu'il a créé lui-même)."""
        self._req("DELETE", f"/me/events/{event_id}")

    # ----- Dossiers : on déplace, on ne supprime jamais ----------------------
    def _dossier(self, nom):
        """Id du dossier Jarvis/<nom> (créé si besoin)."""
        if nom in self._dossiers:
            return self._dossiers[nom]
        racine = self._enfant_ou_creer("/me/mailFolders", DOSSIER_RACINE)
        dossier = self._enfant_ou_creer(f"/me/mailFolders/{racine}/childFolders", nom)
        self._dossiers[nom] = dossier
        return dossier

    def _enfant_ou_creer(self, chemin, nom):
        data = self._req("GET", chemin, params={"$filter": f"displayName eq '{nom}'", "$select": "id,displayName"})
        for d in data.get("value", []):
            if d.get("displayName") == nom:
                return d["id"]
        return self._req("POST", chemin, json={"displayName": nom})["id"]

    def deplacer(self, mail_id, nom_dossier):
        """Déplace un mail dans Jarvis/<nom_dossier>. Retourne le nouvel id du mail (il change au déplacement)."""
        r = self._req("POST", f"/me/messages/{mail_id}/move", json={"destinationId": self._dossier(nom_dossier)})
        return r.get("id", mail_id)

    def remettre_en_boite(self, mail_id):
        """Annule un classement : le mail retourne dans la boîte de réception."""
        r = self._req("POST", f"/me/messages/{mail_id}/move", json={"destinationId": "inbox"})
        return r.get("id", mail_id)

    # ----- Envoi : uniquement après un « oui » explicite (voir envoi.py) ----------
    def envoyer(self, destinataire, objet, corps):
        self._req("POST", "/me/sendMail", json={"message": {
            "subject": objet, "body": {"contentType": "Text", "content": corps},
            "toRecipients": [{"emailAddress": {"address": destinataire}}]}, "saveToSentItems": True})

    def creer_brouillon_neuf(self, destinataire, objet, corps):
        """Brouillon d'un nouveau mail (jamais envoyé). Retourne (id, lien)."""
        r = self._req("POST", "/me/messages", json={
            "subject": objet, "body": {"contentType": "Text", "content": corps},
            "toRecipients": [{"emailAddress": {"address": destinataire}}]})
        return r.get("id", ""), r.get("webLink", "")

    def creer_brouillon(self, mail_id, texte):
        """Crée un brouillon de réponse (jamais envoyé). Retourne le lien vers le brouillon."""
        data = self._req("POST", f"/me/messages/{mail_id}/createReply", json={"comment": texte})
        return data.get("webLink", "")
