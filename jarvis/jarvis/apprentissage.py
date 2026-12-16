"""Apprendre (automatique) : chaque correction de tri devient une règle (voir actions.corriger).
Chaque semaine, Jarvis relit ses erreurs, fusionne les règles redondantes et rédige un
journal d'apprentissage lisible : « Cette semaine, j'ai appris que… »."""
from datetime import datetime, timedelta

from . import stockage as db
from .config import DONNEES, RACINE

ENTETE = "# Règles apprises par Jarvis à partir de vos corrections.\n"


def _cle(regle):
    """Deux règles qui parlent du même expéditeur et du même titre sont redondantes : on garde la dernière."""
    return regle.split(" correspondent")[0].split(" ne sont pas")[0].strip().lower()


def fusionner_regles():
    """Retire les règles redondantes de regles_apprises.txt. Retourne le nombre de règles fusionnées."""
    fichier = DONNEES / "regles_apprises.txt"
    if not fichier.exists():
        return 0
    lignes = [l.strip() for l in fichier.read_text(encoding="utf-8").splitlines()
              if l.strip() and not l.strip().startswith("#")]
    gardees = {}
    for l in lignes:
        gardees[_cle(l)] = l
    fichier.write_text(ENTETE + "\n".join(gardees.values()) + ("\n" if gardees else ""), encoding="utf-8")
    return len(lignes) - len(gardees)


def relire_semaine(maintenant=None, origine="reel"):
    """Rédige le journal de la semaine (une entrée par semaine ISO). Retourne le texte."""
    maintenant = maintenant or datetime.now()
    an, semaine, _ = maintenant.isocalendar()
    cle = f"{an}-S{semaine:02d}"
    existant = db.un("SELECT texte FROM journal_apprentissage WHERE semaine=?", (cle,))
    if existant:
        return existant["texte"]
    fusionnees = fusionner_regles()
    depuis = (maintenant - timedelta(days=7)).isoformat(timespec="seconds")
    corrections = db.lire("SELECT * FROM corrections WHERE cree_le >= ? ORDER BY id", (depuis,))
    lignes = ["Cette semaine, j'ai appris que :"]
    for c in corrections:
        if c["nouveau_type"] == "ignorer":
            lignes.append(f"• les mails de {c['expediteur']} (« {c['titre']} ») ne sont pas importants : je les ignore.")
        else:
            lignes.append(f"• les mails de {c['expediteur']} (« {c['titre']} ») sont de type « {c['nouveau_type']} », "
                          f"et non « {c['ancien_type']} ».")
    if not corrections:
        lignes.append("• je n'ai eu aucune correction à faire : mon tri semble bon.")
    if fusionnees:
        lignes.append(f"J'ai aussi fusionné {fusionnees} règle{'s' if fusionnees > 1 else ''} redondante"
                      f"{'s' if fusionnees > 1 else ''}.")
    texte = "\n".join(lignes)
    db.executer("INSERT INTO journal_apprentissage(semaine, texte, origine, cree_le) VALUES(?,?,?,?)",
                (cle, texte, origine, db.maintenant()))
    return texte


def journal(limite=8):
    return db.lire("SELECT * FROM journal_apprentissage ORDER BY id DESC LIMIT ?", (limite,))
