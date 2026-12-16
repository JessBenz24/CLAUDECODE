"""Version en ligne : tout est protégé par un seul mot de passe, rien n'est servi sans lui."""
import importlib

import pytest


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("JARVIS_EN_LIGNE", "1")
    monkeypatch.setenv("JARVIS_MOT_DE_PASSE", "bon-mot-de-passe")
    monkeypatch.setenv("JARVIS_SECRET_SESSION", "secret-de-test")
    monkeypatch.setenv("JARVIS_DONNEES", str(tmp_path))
    import app as a
    importlib.reload(a)
    return a.app.test_client()


def test_sans_mot_de_passe_rien_n_est_servi(client):
    assert client.get("/", environ_overrides={"REMOTE_ADDR": "127.0.0.1"}).status_code == 302   # même « en local » : redirigé
    assert client.get("/api/etat").status_code == 401
    assert client.get("/sante").data == b"ok"


def test_mauvais_puis_bon_mot_de_passe(client):
    assert client.post("/connexion", data={"mot_de_passe": "faux"}).status_code == 403
    r = client.post("/connexion", data={"mot_de_passe": "bon-mot-de-passe"})
    assert r.status_code == 302 and "jarvis_session" in r.headers["Set-Cookie"] and "HttpOnly" in r.headers["Set-Cookie"]
    assert "bon-mot-de-passe" not in r.headers["Set-Cookie"]            # le cookie ne contient jamais le mot de passe
    assert client.get("/").status_code == 200


def test_cinq_erreurs_bloquent_meme_le_bon_mot_de_passe(client):
    for _ in range(5):
        client.post("/connexion", data={"mot_de_passe": "faux"})
    assert client.post("/connexion", data={"mot_de_passe": "bon-mot-de-passe"}).status_code == 403


def test_refuse_de_servir_sans_reglages_secrets(monkeypatch, tmp_path):
    monkeypatch.setenv("JARVIS_EN_LIGNE", "1")
    monkeypatch.delenv("JARVIS_MOT_DE_PASSE", raising=False)
    monkeypatch.setenv("JARVIS_DONNEES", str(tmp_path))
    import app as a
    importlib.reload(a)
    assert a.app.test_client().get("/").status_code == 503
