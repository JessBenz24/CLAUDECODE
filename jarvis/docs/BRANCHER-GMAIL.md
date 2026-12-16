# Brancher ton Gmail à Jarvis (lecture seule)

Jarvis lit ta boîte de réception **sans rien modifier** : aucun mail n'est marqué comme lu, déplacé, supprimé, envoyé ni répondu.
Les mails de banque, d'impôts, de France Travail et de l'État ne sont jamais envoyés à l'IA : ils sont triés en local (`confidentiels.txt`).

## Ce qu'il te faut (à faire toi-même, ça ne se délègue pas)
1. **Un mot de passe d'application Gmail** : Compte Google → Sécurité → Validation en deux étapes (à activer) → Mots de passe d'application → crée-en un nommé « Jarvis ». Google affiche 16 lettres : copie-les.
2. **Une clé Claude** (console.anthropic.com → API keys), avec un budget limité à 20 €/mois.

## Réglages (fichier `reglages.txt`)
```
MODE_DEMO=non
MAIL_FOURNISSEUR=gmail
GMAIL_ADRESSE=ton.adresse@gmail.com
GMAIL_MOT_DE_PASSE_APPLI=les16lettres
CLAUDE_API_KEY=ta_cle
```
Ne partage jamais ce fichier. Puis lance Jarvis (double-clic sur « Lancer Jarvis ») et clique sur **Passer en mode réel** : les données fictives sont effacées et tes vrais mails apparaissent.

## Ce qui est volontairement bloqué en Gmail
Envoi, brouillons, déplacement, ajout au calendrier : refusés avec le message « Gmail est branché en lecture seule ».
