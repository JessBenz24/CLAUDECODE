# Jarvis : guide pas à pas

Jarvis surveille votre boîte Outlook / Hotmail. Il repère ce qui compte (paiements, rendez-vous, colis, mails qui attendent une réponse, remboursements, abonnements) et vous prévient. Il ne vous envoie rien et ne supprime jamais de mail.

## 1. Installer Jarvis (Windows)

1. Installez **Python 3.10 ou plus** depuis python.org. Pendant l'installation, cochez **« Add python.exe to PATH »**.
2. Double-cliquez sur **`Installer Jarvis.bat`**. Il crée l'environnement, installe ce qu'il faut et crée un raccourci **« Jarvis »** sur le Bureau et dans le menu Démarrer.
3. Ouvrez Jarvis avec ce raccourci. Il s'ouvre dans sa propre fenêtre, comme une application.

Windows peut afficher un avertissement « Windows a protégé votre ordinateur » : cliquez sur **Informations complémentaires**, puis **Exécuter quand même**.

## 2. Découvrir Jarvis avec des données fictives

Par défaut, `reglages.txt` contient `MODE_DEMO=oui`. Vous voyez donc un tableau rempli de faux mails, sans rien configurer. Le bandeau jaune en haut le rappelle. Le bouton **Passer en mode réel** efface ces données fictives.

## 3. Connecter votre boîte Outlook

### 3.1 Déclarer Jarvis chez Microsoft (une seule fois)

1. Ouvrez **portal.azure.com** et connectez-vous avec votre compte Microsoft.
2. Cherchez **« Inscriptions d'applications »**, puis cliquez sur **Nouvelle inscription**.
3. Nom : `Jarvis`. Types de comptes : choisissez celui qui **inclut les comptes Microsoft personnels** (Hotmail, Outlook.com).
4. Validez. Copiez l'**ID d'application (client)** affiché sur la page.
5. Dans le menu de gauche, ouvrez **Authentification**, puis activez **Autoriser les flux de clients publics** et enregistrez.
6. Dans **Autorisations d'API**, ajoutez les autorisations déléguées **Mail.ReadWrite** et **Calendars.ReadWrite**. N'ajoutez jamais `Mail.Send` : Jarvis n'en a pas besoin.

### 3.2 Créer votre clé Claude (facultatif mais recommandé)

Sans clé, Jarvis fonctionne en **mode simple** (questions par mots-clés). Avec la clé, il comprend des phrases libres et analyse les mails.

1. Ouvrez **console.anthropic.com**, ajoutez du crédit.
2. Dans les paramètres, réglez une **limite de dépense mensuelle** (20 € au maximum, comme prévu).
3. Créez une clé API et copiez-la.

### 3.3 Renseigner `reglages.txt`

Ouvrez `reglages.txt` avec le Bloc-notes et remplissez :

```
MICROSOFT_CLIENT_ID=coller_ici_l_identifiant_copie
CLAUDE_API_KEY=coller_ici_la_cle
MODE_DEMO=non
```

Enregistrez, puis relancez Jarvis.

### 3.4 Se connecter

Cliquez sur **Se connecter à Outlook**. Jarvis affiche un **code** : ouvrez **microsoft.com/devicelogin**, tapez le code, puis connectez-vous. Les étapes de la page se cochent toutes seules.

## 4. Alertes sur le téléphone (facultatif)

1. Installez l'application **ntfy** sur votre téléphone (gratuite).
2. Choisissez un nom de sujet **difficile à deviner**, par exemple `jarvis-7f3k9q2x`, et abonnez-vous à ce sujet dans l'application.
3. Mettez ce même nom dans `reglages.txt` : `NTFY_SUJET=jarvis-7f3k9q2x`.

Les alertes confidentielles n'affichent jamais l'objet du mail.

## 5. Suivi de colis en direct (facultatif)

Gratuit : créez une clé « Suivi v2 » sur **developer.laposte.fr**, puis mettez-la dans `LAPOSTE_CLE_API=`. Colissimo et Chronopost se mettent alors à jour tout seuls. Les autres transporteurs ont un lien de suivi.

## 6. Accès depuis le téléphone (facultatif)

1. Mettez `ACCES_TELEPHONE=oui` dans `reglages.txt`, puis relancez Jarvis.
2. Le fichier `donnees/jeton_acces.txt` contient un jeton secret. Ouvrez sur le téléphone l'adresse `http://ADRESSE-DE-VOTRE-PC:8765/?cle=LE_JETON` (l'adresse IP du PC apparaît dans les paramètres Wi-Fi). Le téléphone garde ensuite l'accès.
3. Ne partagez jamais ce jeton.

## 7. Parler à Jarvis

- Cliquez sur le bouton **J** en bas à droite, ou appuyez sur la touche **J**.
- Exemples : « Qu'est-ce que je dois payer cette semaine ? », « Fais-moi le résumé de ma journée », « Où en est mon colis ? », « J'ai payé la facture d'électricité ».
- Mode **Mains libres** : dites « Jarvis », puis votre demande.
- Edge et Chrome sont recommandés. Votre voix est transcrite par le navigateur (Chrome passe par Google, Edge par Microsoft), puis le texte part vers Claude. Le contenu des mails confidentiels n'est jamais envoyé.

Jarvis n'envoie jamais de mail. Il prépare seulement des brouillons, que vous relisez dans Outlook avant de les envoyer vous-même.

## 8. Ordinateur en veille

Jarvis rattrape ce qu'il a manqué au réveil. Pour qu'il tourne en permanence, lancez-le au démarrage : tapez `shell:startup` dans Win+R, puis copiez-y le raccourci Jarvis.

## 9. Personnaliser

| Fichier | Ce qu'il contient |
|---|---|
| `reglages.txt` | Vos réglages (fréquence, heure du résumé, silence, budget…) |
| `mes_regles.txt` | Vos règles en français courant, relues à chaque cycle |
| `confidentiels.txt` | Expéditeurs jamais envoyés à l'IA (banque, impôts, France Travail, État) |
| `regles_apprises.txt` | Créé automatiquement quand vous corrigez le tri |

Pour ajouter un expéditeur confidentiel : une ligne avec le domaine (`mabanque.fr`) ou un mot (`assurance`).

## 10. En cas de problème

| Symptôme | Solution |
|---|---|
| La page ne s'ouvre pas | Relancez le raccourci Jarvis. Si rien ne change, ouvrez `donnees/jarvis.log`. |
| « Outlook n'est pas connecté » | Vérifiez `MICROSOFT_CLIENT_ID` dans `reglages.txt`, puis reconnectez-vous. |
| « Budget IA atteint » | Jarvis passe en mode simple jusqu'au mois suivant. Les mails confidentiels restent triés. |
| Pas de voix | Utilisez Edge ou Chrome, et autorisez le micro. |
| Vous voulez retirer l'accès | Ouvrez account.live.com/consent/Manage et retirez Jarvis. |

## 11. Mettre à jour ou désinstaller

- Mettre à jour les dépendances : relancez `Installer Jarvis.bat`.
- Désinstaller : supprimez les raccourcis « Jarvis » (Bureau et menu Démarrer), puis le dossier `jarvis`.
- Vos données restent dans `donnees/` (base `jarvis.db`).
