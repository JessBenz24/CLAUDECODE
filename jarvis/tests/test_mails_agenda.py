"""Critères de réussite : classement, À vérifier, agenda automatique, « en cours »."""
from conftest import mail_graph
from jarvis import agenda, classement, en_cours, verifier
from jarvis import stockage as db
from jarvis.config import ecrire_reglage

FACTURE = {"categorie": "facture", "elements": [
    {"type": "paiement", "titre": "Facture d'électricité", "montant": 87.4, "echeance": "2027-01-10"}]}


def test_facture_classee_dans_jarvis_factures_avec_journal_et_annulation(moteur, ia):
    ia.reponses["m1"] = FACTURE
    moteur._traiter(mail_graph("m1", "Énergie", "facture@energie-exemple.fr", "Votre facture"), False)
    assert moteur.outlook.appeles("deplacer") == [("deplacer", "m1", "Factures")]
    ligne = classement.journal_recent()[0]
    assert ligne["dossier"] == "Factures" and ligne["annule_le"] is None
    # « Annuler » : le mail revient dans la boîte de réception, rien n'est supprimé
    assert classement.annuler(moteur.outlook, ligne["id"])["ok"]
    assert moteur.outlook.appeles("remettre_en_boite")
    assert classement.journal_recent()[0]["annule_le"]
    assert not classement.annuler(moteur.outlook, ligne["id"])["ok"]     # déjà annulé


def test_pub_et_colis_vont_dans_leur_dossier(moteur, ia):
    ia.reponses["p1"] = {"categorie": "promotion", "est_newsletter": True, "elements": []}
    ia.reponses["c1"] = {"categorie": "colis", "elements": [{"type": "colis", "titre": "Colis", "numero_suivi": "AB1"}]}
    moteur._traiter(mail_graph("p1", "Boutique", "promo@boutique.fr", "Soldes"), False)
    moteur._traiter(mail_graph("c1", "Transporteur", "suivi@colis.fr", "Votre colis"), False)
    assert [a[2] for a in moteur.outlook.appeles("deplacer")] == ["Pubs", "Colis"]


def test_mail_france_travail_va_dans_a_verifier_sans_aucune_action(moteur, ia):
    moteur._traiter(mail_graph("f1", "France Travail", "noreply@francetravail.fr", "Votre actualisation"), False)
    assert ia.mails_vus == []                          # jamais envoyé à l'IA
    assert moteur.outlook.appels == []                 # aucune action automatique dans Outlook
    p = verifier.en_attente()
    assert len(p) == 1 and p[0]["sensible"] == "confidentiel"
    assert p[0]["params"]["dossier"] == "Administratif"


def test_mail_de_recruteur_analyse_par_l_ia_mais_seulement_des_propositions(moteur, ia):
    ia.reponses["r1"] = {"categorie": "information", "elements": [
        {"type": "rendez_vous", "titre": "Entretien chez Acme", "date_debut": "2027-01-12T14:00",
         "date_fin": "2027-01-12T15:00", "lieu": "Paris"}]}
    moteur._traiter(mail_graph("r1", "Julie, recruteur", "julie@acme.fr", "Votre candidature : entretien d'embauche"), False)
    assert ia.mails_vus == ["r1"]                      # l'IA a le droit de l'analyser
    assert moteur.outlook.appels == []                 # mais aucune action automatique
    genres = sorted(p["genre"] for p in verifier.en_attente())
    assert genres == ["agenda", "classer"]
    # Validation de l'utilisateur : alors seulement, l'action a lieu
    agenda_p = [p for p in verifier.en_attente() if p["genre"] == "agenda"][0]
    assert verifier.valider(moteur, agenda_p["id"])["ok"]
    assert moteur.outlook.appeles("ajouter_agenda")


def test_refuser_une_proposition_ne_fait_rien(moteur, ia):
    moteur._traiter(mail_graph("f2", "Impôts", "ne-pas-repondre@impots.gouv.fr", "Votre avis"), False)
    pid = verifier.en_attente()[0]["id"]
    assert verifier.refuser(pid)["ok"]
    assert moteur.outlook.appels == [] and verifier.en_attente() == []


def rdv(titre="Dentiste"):
    return {"categorie": "rendez_vous", "elements": [{"type": "rendez_vous", "titre": titre,
            "date_debut": "2027-01-20T09:30", "date_fin": "2027-01-20T10:00", "lieu": "Cabinet"}]}


def test_rdv_doctolib_recu_en_double_n_est_ajoute_qu_une_fois(moteur, ia):
    ia.reponses["d1"] = rdv()
    ia.reponses["d2"] = rdv()
    moteur._traiter(mail_graph("d1", "Doctolib", "no-reply@doctolib.fr", "Rendez-vous confirmé"), False)
    moteur._traiter(mail_graph("d2", "Doctolib", "no-reply@doctolib.fr", "Rappel de rendez-vous"), False)
    assert len(moteur.outlook.appeles("ajouter_agenda")) == 1
    assert len(moteur.outlook.agenda) == 1


def test_evenement_deja_present_dans_outlook_n_est_pas_recree(moteur, ia):
    moteur.outlook.agenda.append({"id": "deja", "titre": "Dentiste", "debut": "2027-01-20T09:30"})
    ia.reponses["d3"] = rdv()
    moteur._traiter(mail_graph("d3", "Cabinet", "cabinet@dentiste.fr", "Rendez-vous"), False)
    assert moteur.outlook.appeles("ajouter_agenda") == []


def test_invitation_outlook_ne_recoit_aucune_reponse_et_n_est_pas_dupliquee(moteur, ia):
    ia.reponses["i1"] = rdv("Réunion projet")
    moteur._traiter(mail_graph("i1", "Collègue", "collegue@entreprise.fr", "Invitation : Réunion projet",
                               meetingMessageType="meetingRequest"), False)
    noms = {a[0] for a in moteur.outlook.appels}
    assert noms <= {"categoriser", "marquer_lu"}       # pas d'ajout, et aucune réponse à l'invitation
    assert not any(n.startswith(("repondre", "accepter", "refuser", "envoyer")) for n in noms)


def test_agenda_annulable_supprime_seulement_ce_que_jarvis_a_cree(moteur, ia):
    ia.reponses["d4"] = rdv("Coiffeur")
    moteur._traiter(mail_graph("d4", "Salon", "salon@coiffeur.fr", "Rendez-vous"), False)
    ligne = db.lire("SELECT * FROM agenda_journal")[0]
    assert agenda.annuler(moteur.outlook, ligne["id"])["ok"]
    assert moteur.outlook.agenda == []
    assert not agenda.annuler(moteur.outlook, ligne["id"])["ok"]


def test_agenda_automatique_peut_etre_desactive(moteur, ia):
    ecrire_reglage("AGENDA_AUTO", "non")
    ia.reponses["d5"] = rdv()
    moteur._traiter(mail_graph("d5", "Cabinet", "cabinet@dentiste.fr", "RDV"), False)
    assert moteur.outlook.appeles("ajouter_agenda") == []


def test_ce_que_j_ai_en_cours_regroupe_colis_commandes_retours_demarches(moteur, ia):
    ia.reponses["e1"] = {"elements": [{"type": "colis", "titre": "Chaussures", "numero_suivi": "X1", "statut_colis": "point_relais",
                                        "date_limite": "2027-01-05"}]}
    ia.reponses["e2"] = {"elements": [{"type": "commande", "titre": "Étagère"}]}
    ia.reponses["e3"] = {"elements": [{"type": "retour", "titre": "Retour baskets"}]}
    ia.reponses["e4"] = {"elements": [{"type": "demarche", "titre": "Duplicata carte grise"}]}
    for i in range(1, 5):
        moteur._traiter(mail_graph(f"e{i}", "Expéditeur", f"x{i}@exemple.fr", f"Sujet {i}"), False)
    moteur._traiter(mail_graph("f9", "Impôts", "x@impots.gouv.fr", "Avis"), False)   # + un dossier à vérifier
    lignes = en_cours.en_cours()
    types = sorted(l["type"] for l in lignes)
    assert types == ["a_verifier", "colis", "commande", "demarche", "retour"]
    colis = [l for l in lignes if l["type"] == "colis"][0]
    assert "point relais" in colis["etape"] and "05/01" in colis["etape"]
    assert all(l["depuis_jours"] is not None for l in lignes)
