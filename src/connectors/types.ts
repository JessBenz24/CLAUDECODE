export type MailItem = { id: string; from: string; subject: string; preview: string; unread: boolean; at: string };
export type CalEvent = { id: string; title: string; start: string; end: string; place?: string };

/** Un connecteur = une source externe. Lecture seule d'abord ; l'écriture exige une validation explicite. */
export interface Connector<T> {
  id: string; label: string; status: "demo" | "connecte" | "deconnecte";
  fetch(): Promise<T[]>;
}
