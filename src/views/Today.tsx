import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { calendarConnector, mailConnector } from "../connectors";
import type { CalEvent, MailItem } from "../connectors/types";
import type { Task } from "../agent/types";

const hm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const item = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } };

export function Today({ tasks, setTasks, goChat }: { tasks: Task[]; setTasks: (f: (t: Task[]) => Task[]) => void; goChat: () => void }) {
  const [mails, setMails] = useState<MailItem[]>([]);
  const [events, setEvents] = useState<CalEvent[]>([]);
  useEffect(() => { mailConnector.fetch().then(setMails); calendarConnector.fetch().then(setEvents); }, []);
  const open = tasks.filter((t) => !t.done);
  const hour = new Date().getHours();
  const greet = hour < 6 ? "Bonne nuit" : hour < 18 ? "Bonjour" : "Bonsoir";

  return (
    <>
      <header className="head">
        <p className="eyebrow">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1>{greet}.</h1>
        <p className="sub">{open.length} tâche(s) à faire, {mails.filter((m) => m.unread).length} mail(s) non lu(s), {events.length} rendez-vous.</p>
      </header>
      <motion.div className="grid" initial="hidden" animate="show" transition={{ staggerChildren: 0.07 }}>
        <motion.article className="card" variants={item}>
          <h2>Agenda <small>{calendarConnector.label}</small></h2>
          {events.map((e) => (
            <div className="row" key={e.id}><span className="time">{hm(e.start)}</span><span>{e.title}{e.place && <em> · {e.place}</em>}</span></div>
          ))}
        </motion.article>
        <motion.article className="card" variants={item}>
          <h2>Mails <small>{mailConnector.label}</small></h2>
          {mails.map((m) => (
            <div className="row" key={m.id}><span className={"dot" + (m.unread ? " on" : "")} /><span><b>{m.from}</b> — {m.subject}</span></div>
          ))}
        </motion.article>
        <motion.article className="card wide" variants={item}>
          <h2>À faire</h2>
          {open.length === 0 && <p className="muted">Tout est fait. Profites-en.</p>}
          {open.slice(0, 5).map((t) => (
            <motion.label className="row check" key={t.id} whileHover={{ x: 3 }}>
              <input type="checkbox" onChange={() => setTasks((a) => a.map((x) => (x.id === t.id ? { ...x, done: true } : x)))} />
              <span>{t.title}</span>
            </motion.label>
          ))}
          <button className="ghost" onClick={goChat}>Demander à Jarvis →</button>
        </motion.article>
      </motion.div>
    </>
  );
}
