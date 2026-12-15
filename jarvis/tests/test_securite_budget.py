"""Sécurité, budget et confidentialité."""
import json

from conftest import mail_graph
from jarvis import analyse, moteur as moteur_mod, voix
from jarvis import stockage as db
from jarvis.config import ecrire_reglage


def test_les_mails_confidentiels_ne_quittent_jamais_l_ordinateur(moteur, ia, monkeypatch):
    envoyes_a_l_ia = []
    monkeypatch.setattr(analyse.requests, "post", lambda *a, **k: envoyes_a_l_ia.append(k) or (_ for _ in ()).throw(AssertionError))
    for i, (nom, adr) in enumerate([("Impôts", "x@impots.gouv.fr"), ("France Travail", "x@francetravail.fr"),
                                    ("Crédit Agricole", "x@credit-agricole.fr"), ("CAF", "x@caf.fr"),
                                    ("Mairie", "x@mairie.gouv.fr")]):
        moteur._traiter(mail_graph(f"c{i}", nom, adr, "Votre dossier personnel", corps="données très privées"), False)
    assert ia.mails_vus == [] and envoyes_a_l_ia == []
    # et l'objet n'est pas dans la base des mails traités ni dans le contexte envoyé à l'IA vocale
    assert all(r["sujet"] == "(confidentiel)" for r in db.lire("SELECT sujet FROM mails"))
    assert "Votre dossier personnel" not in voix._contexte()


def test_budget_de_20_euros_les_mails_attendent_le_mois_suivant(moteur, ia):
    db.executer("INSERT INTO couts(mois, entree, sortie, cout, appels) VALUES(strftime('%Y-%m','now'),0,0,20.5,10)")
    assert not analyse.budget_disponible()
    moteur.outlook.nouveaux_mails = lambda depuis, autres: [mail_graph("b1", "Boutique", "b@exemple.fr", "Facture")]
    moteur._lire()
    assert ia.mails_vus == []                                   # mail non analysé…
    assert db.un("SELECT id FROM mails WHERE id='b1'") is None  # …et pas marqué traité : il attendra le mois suivant
    assert "Budget IA atteint" in moteur.statut["texte"]


def test_le_budget_est_respecte_au_centime_pres(monkeypatch):
    ecrire_reglage("CLAUDE_API_KEY", "cle-test")

    class R:
        def raise_for_status(self): pass
        def json(self): return {"content": [{"type": "text", "text": "{}"}], "usage": {"input_tokens": 1_000_000, "output_tokens": 0}}
    monkeypatch.setattr(analyse.requests, "post", lambda *a, **k: R())
    for _ in range(25):       # 1 € par appel (1 M de jetons d'entrée à 1 €)
        try:
            analyse.appeler("s", [{"type": "text", "text": "x"}])
        except analyse.BudgetAtteint:
            break
    assert 20 <= analyse.cout_du_mois()["cout"] < 21


def test_aucune_methode_de_reponse_aux_invitations_dans_outlook():
    from jarvis.outlook import Outlook
    interdits = [n for n in dir(Outlook) if any(m in n.lower() for m in ("accept", "repondre_invit", "decline", "tentative"))]
    assert interdits == []


def test_aucune_suppression_definitive_dans_outlook():
    """Jarvis déplace et archive. La seule suppression est celle d'un événement qu'il a créé lui-même."""
    import inspect
    from jarvis import outlook
    source = inspect.getsource(outlook)
    assert source.count('"DELETE"') == 1 and "supprimer_evenement" in source
    assert "permanentDelete" not in source and "/deleteditems" not in source.lower().replace("deleteditems\"", "")


def test_les_actions_de_validation_ne_sont_pas_accessibles_a_la_voix():
    for interdite in ("verifier_valider", "evolution", "envoi_confirmer", "annuler_classement", "envoyer"):
        assert interdite not in voix.AUTORISEES


def test_permissions_azure_attendues():
    from jarvis.outlook import SCOPES
    assert sorted(SCOPES) == ["Calendars.ReadWrite", "Mail.ReadWrite", "Mail.Send", "User.Read"]
