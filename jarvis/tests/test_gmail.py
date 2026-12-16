"""Gmail en lecture seule : conversion des mails et refus de toute modification (sans réseau)."""
import imaplib
from datetime import datetime, timedelta, timezone

import pytest

from jarvis import gmail

BRUT = (b"From: =?utf-8?q?Caf=C3=A9_Ohm?= <service@ohm-energie.com>\r\nSubject: Facture de decembre\r\n"
        b"Date: Tue, 15 Dec 2026 14:36:23 +0000\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nMontant 87,40 EUR\r\n")


class FauxIMAP:
    selectionne = None
    def __init__(self, *a): pass
    def login(self, *a): pass
    def select(self, boite, readonly=False): FauxIMAP.selectionne = (boite, readonly)
    def search(self, *a): return "OK", [b"1"]
    def fetch(self, n, quoi):
        assert "BODY.PEEK" in quoi          # PEEK : ne marque pas le mail comme lu
        return "OK", [(b"1 (X-GM-MSGID 1851234567890 X-GM-THRID 1851234567000 FLAGS (\\Seen) BODY[] {10}", BRUT), b")"]
    def logout(self): pass


def test_lecture_seule(monkeypatch):
    monkeypatch.setattr(imaplib, "IMAP4_SSL", FauxIMAP)
    monkeypatch.setattr(gmail, "reglage", lambda k: {"GMAIL_ADRESSE": "a@b.c", "GMAIL_MOT_DE_PASSE_APPLI": "x y"}.get(k, ""))
    mails = gmail.Gmail().nouveaux_mails(datetime(2026, 12, 1, tzinfo=timezone.utc))
    assert FauxIMAP.selectionne == ("INBOX", True)
    m = mails[0]
    assert m["subject"] == "Facture de decembre" and m["from"]["emailAddress"]["address"] == "service@ohm-energie.com"
    assert "87,40" in m["body"]["content"] and m["isRead"] is True and m["receivedDateTime"].startswith("2026-12-15")


@pytest.mark.parametrize("appel", [lambda g: g.envoyer("a@b.c", "o", "c"), lambda g: g.deplacer("1", "X"),
                                   lambda g: g.creer_brouillon("1", "t"), lambda g: g.ajouter_agenda("t", "d", "f", "l")])
def test_ecritures_refusees(appel):
    with pytest.raises(gmail.LectureSeule):
        appel(gmail.Gmail())
