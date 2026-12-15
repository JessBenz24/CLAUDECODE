"""Stockage SQLite de Jarvis (fichier donnees/jarvis.db)."""
import sqlite3
import threading
from datetime import datetime

from .config import DONNEES

_verrou = threading.RLock()
CHEMIN = DONNEES / "jarvis.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS mails(
    id TEXT PRIMARY KEY, recu_le TEXT, expediteur TEXT, adresse TEXT, sujet TEXT,
    categorie TEXT, origine TEXT, traite_le TEXT, conversation_id TEXT);
CREATE TABLE IF NOT EXISTS elements(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mail_id TEXT, conversation_id TEXT, origine TEXT, type TEXT, titre TEXT, resume TEXT,
    expediteur TEXT, adresse TEXT, recu_le TEXT, lien_mail TEXT,
    montant REAL, devise TEXT, echeance TEXT, periodicite TEXT,
    date_debut TEXT, date_fin TEXT, lieu TEXT, trajet_minutes INTEGER,
    transporteur TEXT, numero_suivi TEXT, lien_suivi TEXT, statut_colis TEXT,
    date_limite TEXT, dernier_suivi TEXT,
    niveau INTEGER DEFAULT 0, raison TEXT, statut TEXT DEFAULT 'actif',
    notifie_niveau INTEGER DEFAULT -1, agenda_ajoute INTEGER DEFAULT 0,
    brouillon_lien TEXT, confidentiel INTEGER DEFAULT 0,
    cree_le TEXT, maj_le TEXT, fait_le TEXT);
CREATE TABLE IF NOT EXISTS depenses(
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, montant REAL,
    expediteur TEXT, libelle TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS newsletters(
    adresse TEXT PRIMARY KEY, nom TEXT, nombre INTEGER DEFAULT 0, dernier TEXT,
    lien_desabo TEXT, statut TEXT DEFAULT 'actif');
CREATE TABLE IF NOT EXISTS couts(
    mois TEXT PRIMARY KEY, entree INTEGER DEFAULT 0, sortie INTEGER DEFAULT 0,
    cout REAL DEFAULT 0, appels INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS etat(cle TEXT PRIMARY KEY, valeur TEXT);
CREATE TABLE IF NOT EXISTS classements(
    id INTEGER PRIMARY KEY AUTOINCREMENT, mail_id TEXT, nouvel_id TEXT, sujet TEXT, expediteur TEXT,
    dossier TEXT, origine TEXT, cree_le TEXT, annule_le TEXT);
CREATE TABLE IF NOT EXISTS propositions(
    id INTEGER PRIMARY KEY AUTOINCREMENT, genre TEXT, titre TEXT, detail TEXT, mail_id TEXT,
    element_id INTEGER, params TEXT, sensible TEXT, origine TEXT, statut TEXT DEFAULT 'attente',
    cree_le TEXT, traite_le TEXT);
CREATE TABLE IF NOT EXISTS agenda_journal(
    id INTEGER PRIMARY KEY AUTOINCREMENT, element_id INTEGER, event_id TEXT, titre TEXT, debut TEXT,
    origine TEXT, note TEXT, cree_le TEXT, annule_le TEXT);
CREATE TABLE IF NOT EXISTS envois(
    id INTEGER PRIMARY KEY AUTOINCREMENT, destinataire TEXT, nom TEXT, objet TEXT, corps TEXT,
    sensible INTEGER DEFAULT 0, statut TEXT, brouillon_id TEXT, brouillon_lien TEXT,
    cree_le TEXT, maj_le TEXT, expire_le TEXT);
CREATE TABLE IF NOT EXISTS evolutions(
    id INTEGER PRIMARY KEY AUTOINCREMENT, genre TEXT, nom TEXT, resume TEXT, source TEXT, url TEXT,
    risque TEXT, statut TEXT, etape INTEGER DEFAULT 1, audit TEXT, contenu TEXT, commit_sha TEXT,
    origine TEXT, note TEXT, cree_le TEXT, maj_le TEXT);
CREATE TABLE IF NOT EXISTS fiches_veille(
    id INTEGER PRIMARY KEY AUTOINCREMENT, titre TEXT, source TEXT, rang INTEGER, url TEXT UNIQUE,
    popularite INTEGER, maj TEXT, interet TEXT, risques TEXT, api_url TEXT, origine TEXT, cree_le TEXT);
CREATE TABLE IF NOT EXISTS journal_apprentissage(
    id INTEGER PRIMARY KEY AUTOINCREMENT, semaine TEXT UNIQUE, texte TEXT, origine TEXT, cree_le TEXT);
CREATE TABLE IF NOT EXISTS corrections(
    id INTEGER PRIMARY KEY AUTOINCREMENT, expediteur TEXT, titre TEXT, ancien_type TEXT,
    nouveau_type TEXT, cree_le TEXT);
CREATE TABLE IF NOT EXISTS evenements(
    id INTEGER PRIMARY KEY AUTOINCREMENT, genre TEXT, zone TEXT, niveau INTEGER DEFAULT 0, cree_le TEXT);
"""

# Colonnes de la table elements que le reste du code a le droit de modifier
COLONNES = [
    "mail_id", "conversation_id", "origine", "type", "titre", "resume",
    "expediteur", "adresse", "recu_le", "lien_mail", "montant", "devise",
    "echeance", "periodicite", "date_debut", "date_fin", "lieu", "trajet_minutes",
    "transporteur", "numero_suivi", "lien_suivi", "statut_colis", "date_limite",
    "dernier_suivi", "niveau", "raison", "statut", "notifie_niveau",
    "agenda_ajoute", "brouillon_lien", "confidentiel", "cree_le", "maj_le", "fait_le",
]


def maintenant():
    return datetime.now().isoformat(timespec="seconds")


def _connexion():
    DONNEES.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(CHEMIN, timeout=30, check_same_thread=False)
    c.row_factory = sqlite3.Row
    return c


def initialiser():
    with _verrou:
        c = _connexion()
        try:
            c.executescript(SCHEMA)
            c.commit()
        finally:
            c.close()


def executer(sql, params=()):
    with _verrou:
        c = _connexion()
        try:
            cur = c.execute(sql, params)
            c.commit()
            return cur.lastrowid
        finally:
            c.close()


def lire(sql, params=()):
    with _verrou:
        c = _connexion()
        try:
            return [dict(r) for r in c.execute(sql, params).fetchall()]
        finally:
            c.close()


def un(sql, params=()):
    lignes = lire(sql, params)
    return lignes[0] if lignes else None


def etat_lire(cle, defaut=""):
    r = un("SELECT valeur FROM etat WHERE cle=?", (cle,))
    return r["valeur"] if r else defaut


def etat_ecrire(cle, valeur):
    executer(
        "INSERT INTO etat(cle, valeur) VALUES(?, ?) "
        "ON CONFLICT(cle) DO UPDATE SET valeur=excluded.valeur",
        (cle, str(valeur)),
    )


def ajouter_element(**champs):
    champs = {k: v for k, v in champs.items() if k in COLONNES}
    champs.setdefault("statut", "actif")
    champs["cree_le"] = champs.get("cree_le") or maintenant()
    champs["maj_le"] = maintenant()
    cols = list(champs)
    sql = f"INSERT INTO elements({','.join(cols)}) VALUES({','.join('?' * len(cols))})"
    nouvel_id = executer(sql, [champs[c] for c in cols])
    if champs.get("origine") != "demo":     # une impulsion part du centre vers la région du nouvel élément
        from .zones import zone_du_type
        evenement("mail", zone_du_type(champs.get("type")), champs.get("niveau") or 0)
    return nouvel_id


def maj_element(id_, **champs):
    champs = {k: v for k, v in champs.items() if k in COLONNES}
    champs["maj_le"] = maintenant()
    sets = ",".join(f"{k}=?" for k in champs)
    executer(f"UPDATE elements SET {sets} WHERE id=?", [*champs.values(), id_])


def element(id_):
    return un("SELECT * FROM elements WHERE id=?", (id_,))


def elements(statut=None):
    if statut:
        return lire("SELECT * FROM elements WHERE statut=?", (statut,))
    return lire("SELECT * FROM elements")


def evenement(genre, zone, niveau=0):
    """Événement visible dans le cerveau (une impulsion part du centre vers la zone)."""
    executer("INSERT INTO evenements(genre, zone, niveau, cree_le) VALUES(?,?,?,?)",
             (genre, zone, int(niveau or 0), maintenant()))


def depense(date, montant, expediteur, libelle, source):
    """Ajoute une dépense une seule fois par source (évite les doublons)."""
    if un("SELECT id FROM depenses WHERE source=?", (source,)):
        return
    executer(
        "INSERT INTO depenses(date, montant, expediteur, libelle, source) VALUES(?,?,?,?,?)",
        (date, montant, expediteur, libelle, source),
    )
