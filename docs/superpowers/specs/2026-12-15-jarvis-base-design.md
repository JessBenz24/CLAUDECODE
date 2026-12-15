# Jarvis : base de l'agent (design)

**Intention.** Un agent personnel qui gère les tâches du quotidien (mails, agenda, liste de tâches d'abord), dans une application soignée, et qui s'améliore avec le temps et les besoins.

**Buts.** PWA React + TypeScript + Motion ; style bleu nuit et magenta (comme la démo Motion), animations fluides mais sobres ; skills organisés et chargeables ; auto-évolution validée par l'utilisateur.
**Hors-buts (pour cette base).** Vrais connecteurs OAuth, serveur, synchronisation multi-appareils.
**Contre-buts.** Une interface chargée ; un agent qui modifie ses skills sans accord.

**Approches.** (1) PWA 100 % navigateur, (2) appli de bureau Electron, (3) PWA + serveur. Choix : (1) pour démarrer vite, utilisable sur PC et téléphone ; le serveur viendra avec les connecteurs.

**Choix de l'agent (non validés individuellement).** Vite + React 19 + Motion ; stockage localStorage ; fournisseur Claude appelé directement depuis le navigateur ; sélection de skills par mots-clés (à remplacer par embeddings ou choix par le modèle) ; catégories de skills en français.
