# Décisions de réalisation

Choix pris pendant la construction de Jarvis à partir du cahier des charges (`JARVIS_cahier_des_charges.md`). Les points marqués **À VÉRIFIER** demandent une confirmation de votre part.

## Architecture

- **Modules regroupés** : `suivi.py` remplace `suivi_colis.py` et `trajet.py` (liens de suivi, La Poste, itinéraire et estimation de trajet réunis).
- **`actions.py`** ajouté : les boutons de l'interface et la voix passent par les mêmes fonctions, comme demandé au § 10.2.
- **`interface/sw.js`** ajouté : service worker minimal, nécessaire pour l'installation comme application depuis un navigateur. Il ne met rien en cache.
- **Pas de `.zip` final** : Jarvis est livré comme dossier installable.

## Installation comme application (Windows)

- `Installer Jarvis.bat` crée un environnement `.venv`, installe les dépendances et crée des raccourcis « Jarvis » sur le Bureau et dans le menu Démarrer.
- Le raccourci lance `jarvis_app.pyw` avec `pythonw.exe` : pas de fenêtre noire. Le serveur tourne en arrière-plan, et Jarvis s'ouvre dans une fenêtre dédiée (Edge ou Chrome en mode application).
- L'icône du raccourci est celle de Python. **À VÉRIFIER** : vous pouvez la changer dans les propriétés du raccourci.
- Lancement avec Windows : non automatisé, la marche à suivre est dans `LISEZMOI.md`. **À VÉRIFIER** : voulez-vous que l'installeur le fasse ?

## Sécurité et confidentialité

- **Mails confidentiels** : le tri est local. L'objet n'est jamais affiché dans les alertes ntfy ni transmis à l'IA.
- **Correspondance des domaines** : une entrée avec un point doit correspondre au domaine ou à un sous-domaine (`booking.fr` n'est pas pris pour `ing.fr`).
- **Accès téléphone** : le jeton est exigé hors `127.0.0.1`, stocké en cookie `httponly`. Le serveur n'écoute sur `0.0.0.0` que si `ACCES_TELEPHONE=oui`.
- **Pas d'envoi** : `Mail.Send` n'est demandé nulle part. Les brouillons passent par `createReply`.
- **Voix** : les actions autorisées sont en liste blanche. Une demande d'envoi reçoit une réponse explicative, sans action.
- **Échappement HTML** : toutes les données affichées passent par une fonction d'échappement (`e()` dans `app.js`).

## Choix fonctionnels

- **Confidentiel** : le titre affiché est « Confidentiel · objet » (sans emoji, pour respecter la charte sans icônes emoji). Le badge « Confidentiel » est affiché sur la carte.
- **Pubs** : marquées comme lues dans Outlook (`MARQUER_PUBS_LUES=oui`). **Le déplacement vers « Jarvis – Pubs » n'est pas implémenté** (`DEPLACER_PUBS` reste sans effet). **À VÉRIFIER** : voulez-vous que je l'ajoute ?
- **Dossiers Outlook** : seuls les dossiers par défaut exclus sont filtrés (indésirables, supprimés, envoyés, brouillons, boîte d'envoi). Les sous-dossiers personnels sont lus.
- **Pagination Graph** : 50 mails par cycle. Au-delà, le reste est lu au cycle suivant (rattrapage par date).
- **Prix de l'IA** : `PRIX_ENTREE_PAR_MILLION=1` et `PRIX_SORTIE_PAR_MILLION=5` sont des valeurs de départ. **À VÉRIFIER** sur la page des tarifs d'Anthropic avant de compter sur l'estimation.
- **Modèle** : `claude-haiku-5-5` (identifiant Haiku le plus récent connu à la date de construction). Modifiable dans `MODELE_IA`.
- **Relance « sans réponse »** : détectée à partir de la date de réception. Une réponse envoyée dans Outlook (dossier Envoyés) passe le mail en « fait ».
- **Alertes après silence** : les alertes non envoyées pendant la plage de silence ne sont pas perdues : elles partent à la fin de la plage, car le niveau notifié n'est mis à jour qu'à l'envoi.
- **Démo** : les données fictives ne sont pas comptées dans le budget IA ni dans les statistiques réelles. Quitter la démo les efface.

## Non réalisé dans cette version

- Déplacement des pubs (voir ci-dessus).
- Accès depuis l'extérieur de la maison (le cahier le prévoit plus tard).
- Tests automatisés complets du § 13 (tests unitaires avec faux Outlook et fausse IA). Seule une vérification de base a été faite : tri confidentiel, réponses vocales en mode simple, API du tableau de bord en mode démo.
