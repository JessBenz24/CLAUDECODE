# Jarvis

Agent personnel autonome et auto-évolutif, sous forme d'application web installable (PWA) : tableau de bord du jour, chat, tâches, bibliothèque de skills.

## Démarrer

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests du noyau de l'agent
npm run build
```

## Architecture

| Dossier | Rôle |
|---|---|
| `src/agent/` | Noyau : choix des skills (`skills.ts`), boucle (`agent.ts`), fournisseurs hors-ligne/Claude (`providers.ts`), auto-évolution (`evolution.ts`) |
| `src/connectors/` | Branchements mails / agenda (données de démo aujourd'hui, Gmail/Outlook à brancher) |
| `src/brain/` | Visuel « cerveau » : layout du graphe (`layout.ts`, testé) et rendu animé (`Brain.tsx`) |
| `src/views/` | Écrans : Cerveau (carte animée des connexions), Aujourd'hui, Jarvis (chat), Tâches, Skills |
| `skills/<catégorie>/<nom>/SKILL.md` | Les compétences de l'agent, classées. `skills/INDEX.md` est généré |
| `scripts/build-skills-index.mjs` | Valide les skills et génère l'index (`INDEX.md` + `src/generated/skills.json`) |

## Skills

47 skills sont classés par catégorie : automatisation, création, design, documents, marketing, méta, méthode, productivité, recherche, plus `evolution/` pour ceux que Jarvis crée lui-même. Pour en ajouter un : créer `skills/<catégorie>/<nom>/SKILL.md` (frontmatter `name` + `description`) puis `npm run skills:index`.

## Auto-évolution

Jarvis détecte les demandes répétées et prépare un skill (`skills/evolution/<nom>/SKILL.md`). Rien n'est actif sans ta validation dans l'onglet Skills : tu acceptes, le fichier est généré, tu l'ajoutes au dépôt.

## Sécurité et limites actuelles

- La clé API Claude est saisie dans Réglages et reste dans le navigateur (localStorage). Pour un usage durable, prévoir un petit serveur qui la garde.
- Mails et agenda sont des **données de démonstration**. Les vrais connecteurs (Gmail, Outlook, agenda) sont à brancher en lecture seule d'abord ; toute action d'écriture devra être validée.
- Le mode hors-ligne ne comprend que « ajoute … » et la liste de tâches.
