# Jarvis en ligne (un seul accès, tous tes appareils)

Jarvis tourne sur Render, 24 h sur 24. Tu l'ouvres avec la même adresse sur ordinateur, téléphone et tablette, en même temps.
Chaque mise à jour poussée sur GitHub s'installe toute seule : tous tes appareils voient la nouvelle version.

## Ce que toi seul peux faire (une fois)
1. Créer un compte sur render.com avec ton compte GitHub, et l'autoriser à lire le dépôt `CLAUDECODE`.
2. Render > New > Blueprint > choisir le dépôt > la branche indiquée. Render lit `render.yaml`.
3. Saisir 4 valeurs secrètes quand Render les demande (elles restent chez Render, jamais dans le code) :
   - `JARVIS_MOT_DE_PASSE` : le seul mot de passe de Jarvis. Chaque appareil s'en souvient 30 jours.
   - `GMAIL_ADRESSE` et `GMAIL_MOT_DE_PASSE_APPLI` (mot de passe d'application Google, lecture seule).
   - `CLAUDE_API_KEY` : ta clé Claude.
4. Ouvrir l'adresse donnée par Render, entrer le mot de passe. Fini.

## Sécurité
- Sans mot de passe, rien n'est servi. 5 erreurs de suite = 10 minutes de pause.
- Gmail en lecture seule. Mails de banque, impôts, France Travail, Assurance Maladie, Doctolib et État jamais envoyés à l'IA.
- Coût : environ 7 $/mois (Render Starter + disque), plus ton budget IA (20 €/mois maximum).
