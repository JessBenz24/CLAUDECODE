import type { CalEvent, Connector, MailItem } from "./types";

const at = (h: number, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };

/** Données de démonstration. Remplacer par les vrais connecteurs Gmail / Outlook (OAuth) quand les accès sont donnés. */
export const mailConnector: Connector<MailItem> = {
  id: "mail", label: "Mails (démo)", status: "demo",
  async fetch() {
    return [
      { id: "1", from: "Camille", subject: "Devis à valider avant vendredi", preview: "Peux-tu confirmer le montant ?", unread: true, at: at(8, 42) },
      { id: "2", from: "Banque", subject: "Votre relevé est disponible", preview: "Consultez votre espace client.", unread: false, at: at(7, 15) },
      { id: "3", from: "Studio", subject: "Rendu du réel terminé", preview: "Le fichier est prêt à l'export.", unread: true, at: at(9, 5) },
    ];
  },
};
export const calendarConnector: Connector<CalEvent> = {
  id: "calendar", label: "Agenda (démo)", status: "demo",
  async fetch() {
    return [
      { id: "a", title: "Point d'équipe", start: at(10), end: at(10, 30), place: "Visio" },
      { id: "b", title: "Déjeuner", start: at(12, 30), end: at(13, 30) },
      { id: "c", title: "Travail sur Jarvis", start: at(15), end: at(17) },
    ];
  },
};
