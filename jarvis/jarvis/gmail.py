"""Lecture de Gmail en LECTURE SEULE (IMAP + mot de passe d'application).
Jarvis ne peut rien modifier dans Gmail : la boîte est ouverte en lecture seule (readonly), les mails
ne sont pas marqués comme lus, rien n'est déplacé, supprimé, envoyé ni répondu.
Réglages (reglages.txt) : MAIL_FOURNISSEUR=gmail, GMAIL_ADRESSE, GMAIL_MOT_DE_PASSE_APPLI."""
import email
import imaplib
import re
from datetime import datetime, timedelta, timezone
from email.header import decode_header, make_header
from email.utils import parseaddr, parsedate_to_datetime

from .config import reglage

SERVEUR = "imap.gmail.com"
LECTURE_SEULE = "Gmail est branché en lecture seule : Jarvis ne peut rien y modifier ni envoyer."


class LectureSeule(RuntimeError):
    pass


def _decoder(valeur):
    try:
        return str(make_header(decode_header(valeur or "")))
    except Exception:
        return valeur or ""


def _texte(msg):
    """Corps en texte brut (HTML nettoyé en dernier recours), limité à 8000 caractères."""
    brut, html = "", ""
    for partie in msg.walk():
        if partie.get_content_disposition() == "attachment":
            continue
        type_ = partie.get_content_type()
        if type_ not in ("text/plain", "text/html"):
            continue
        try:
            contenu = partie.get_payload(decode=True).decode(partie.get_content_charset() or "utf-8", "replace")
        except Exception:
            continue
        if type_ == "text/plain":
            brut += contenu
        else:
            html += contenu
    if not brut and html:
        brut = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style).*?</\1>", " ", html)))
    return brut.strip()[:8000]


def _message(uid_gm, thrid, drapeaux, brut):
    msg = email.message_from_bytes(brut)
    nom, adresse = parseaddr(_decoder(msg.get("From", "")))
    try:
        recu = parsedate_to_datetime(msg.get("Date")).astimezone(timezone.utc)
    except Exception:
        recu = datetime.now(timezone.utc)
    pj = any(p.get_content_disposition() == "attachment" for p in msg.walk())
    return {
        "id": uid_gm, "subject": _decoder(msg.get("Subject", "")),
        "from": {"emailAddress": {"name": nom, "address": adresse}},
        "receivedDateTime": recu.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "webLink": f"https://mail.google.com/mail/u/0/#all/{thrid}",
        "importance": "normal", "hasAttachments": pj, "conversationId": thrid, "parentFolderId": "INBOX",
        "categories": [], "inferenceClassification": "focused", "isRead": "\\Seen" in drapeaux,
        "body": {"contentType": "text", "content": _texte(msg)}, "meetingMessageType": None,
    }


class Gmail:
    """Même interface que Outlook pour le moteur, mais uniquement en lecture."""
    erreur = ""

    def __init__(self):
        self.erreur = ""

    def connecte(self):
        return bool(reglage("GMAIL_ADRESSE") and reglage("GMAIL_MOT_DE_PASSE_APPLI"))

    def demarrer_connexion(self):
        return {"message": "Renseigne GMAIL_ADRESSE et GMAIL_MOT_DE_PASSE_APPLI dans reglages.txt."}

    def etat_connexion(self):
        return "connecte" if self.connecte() else "non_connecte"

    def _ouvrir(self):
        c = imaplib.IMAP4_SSL(SERVEUR)
        c.login(reglage("GMAIL_ADRESSE"), reglage("GMAIL_MOT_DE_PASSE_APPLI").replace(" ", ""))
        c.select("INBOX", readonly=True)   # lecture seule : aucun mail n'est marqué comme lu
        return c

    def nouveaux_mails(self, depuis, onglet_autres=False):
        """Mails de la boîte de réception reçus depuis la date donnée (UTC), les 50 plus récents, du plus ancien au plus récent."""
        try:
            c = self._ouvrir()
            try:
                jour = (depuis - timedelta(days=1)).strftime("%d-%b-%Y")
                typ, data = c.search(None, "SINCE", jour)
                numeros = data[0].split()[-80:] if typ == "OK" else []
                mails = []
                for n in numeros:
                    typ, d = c.fetch(n, "(X-GM-MSGID X-GM-THRID FLAGS BODY.PEEK[])")
                    if typ != "OK" or not d or not isinstance(d[0], tuple):
                        continue
                    entete = d[0][0].decode("utf-8", "replace")
                    msgid = re.search(r"X-GM-MSGID (\d+)", entete)
                    thrid = re.search(r"X-GM-THRID (\d+)", entete)
                    drap = re.search(r"FLAGS \(([^)]*)\)", entete)
                    m = _message(format(int(msgid.group(1)), "x") if msgid else n.decode(),
                                 format(int(thrid.group(1)), "x") if thrid else "",
                                 drap.group(1) if drap else "", d[0][1])
                    if m["receivedDateTime"] >= depuis.strftime("%Y-%m-%dT%H:%M:%SZ"):
                        mails.append(m)
            finally:
                try:
                    c.logout()
                except Exception:
                    pass
            self.erreur = ""
            mails.sort(key=lambda x: x["receivedDateTime"])
            return mails[-50:]
        except Exception as err:
            self.erreur = f"Gmail : {err}"
            raise

    # ----- Tout ce qui modifierait Gmail est refusé ou ignoré ----------------
    def pieces_jointes(self, mail_id): return []
    def categoriser(self, mail_id, categories): return None
    def marquer_lu(self, mail_id): return None
    def a_repondu(self, conversation_id): return False
    def evenement_existe(self, titre, debut, fin): return False
    def ajouter_agenda(self, titre, debut, fin, lieu): raise LectureSeule(LECTURE_SEULE)
    def supprimer_evenement(self, event_id): raise LectureSeule(LECTURE_SEULE)
    def deplacer(self, mail_id, nom_dossier): raise LectureSeule(LECTURE_SEULE)
    def remettre_en_boite(self, mail_id): raise LectureSeule(LECTURE_SEULE)
    def envoyer(self, destinataire, objet, corps): raise LectureSeule(LECTURE_SEULE)
    def creer_brouillon_neuf(self, destinataire, objet, corps): raise LectureSeule(LECTURE_SEULE)
    def creer_brouillon(self, mail_id, texte): raise LectureSeule(LECTURE_SEULE)
