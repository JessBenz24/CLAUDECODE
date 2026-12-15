import { useEffect, useMemo, useState } from "react";
import { Brain } from "../brain/Brain";
import { allSkills } from "../agent/skills";
import { calendarConnector, mailConnector } from "../connectors";
import type { CalEvent, MailItem } from "../connectors/types";
import type { Task } from "../agent/types";
import type { BrainInput } from "../brain/layout";

const labels: Record<string, string> = { automatisation: "Automatisation", creation: "Création", design: "Design", documents: "Documents",
  marketing: "Marketing", meta: "Méta", methode: "Méthode", productivite: "Productivité", recherche: "Recherche", evolution: "Évolution" };

export function BrainView({ tasks, go }: { tasks: Task[]; go: (tab: "today" | "tasks" | "skills") => void }) {
  const [mails, setMails] = useState<MailItem[]>([]);
  const [events, setEvents] = useState<CalEvent[]>([]);
  useEffect(() => { mailConnector.fetch().then(setMails); calendarConnector.fetch().then(setEvents); }, []);

  const input: BrainInput = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of allSkills) counts.set(s.category, (counts.get(s.category) ?? 0) + 1);
    return {
      skillCategories: [...counts].map(([id, count]) => ({ id, label: labels[id] ?? id, count })),
      tasks: tasks.filter((t) => !t.done).map((t) => ({ id: t.id, title: t.title, done: t.done })),
      mails: mails.map((m) => ({ id: m.id, title: `${m.from} — ${m.subject}`, unread: m.unread })),
      events: events.map((e) => ({ id: e.id, title: e.title, time: new Date(e.start).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) })),
    };
  }, [tasks, mails, events]);

  return (
    <>
      <header className="head"><p className="eyebrow" style={{ textTransform: "none" }}>Le cerveau de Jarvis</p><h1>Tout est connecté.</h1>
        <p className="sub">{allSkills.length} skills, {input.tasks.length} tâches, {mails.length} mails et {events.length} rendez-vous (données fictives).</p></header>
      <Brain input={input} onOpen={(g) => go(g === "skills" ? "skills" : g === "tasks" ? "tasks" : "today")} />
    </>
  );
}
