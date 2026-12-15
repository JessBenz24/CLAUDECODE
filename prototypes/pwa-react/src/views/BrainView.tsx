import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Brain } from "../brain/Brain";
import { allSkills } from "../agent/skills";
import { calendarConnector, mailConnector } from "../connectors";
import type { CalEvent, MailItem } from "../connectors/types";
import type { SkillProposal, Task } from "../agent/types";
import type { BrainInput, BrainNode } from "../brain/layout";

const labels: Record<string, string> = { automatisation: "Automatisation", creation: "Création", design: "Design", documents: "Documents",
  marketing: "Marketing", meta: "Méta", methode: "Méthode", productivite: "Productivité", recherche: "Recherche", evolution: "Évolution" };
const hm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

type Props = { tasks: Task[]; setTasks: (f: (t: Task[]) => Task[]) => void; proposals: SkillProposal[]; busy: boolean; lit: string[]; go: (tab: "today" | "tasks" | "skills") => void; ask: (t: string) => Promise<void>; lastReply?: string };

export function BrainView({ tasks, setTasks, proposals, busy, lit, go, ask, lastReply }: Props) {
  const [text, setText] = useState("");
  const [mails, setMails] = useState<MailItem[]>([]);
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [sel, setSel] = useState<BrainNode | null>(null);
  useEffect(() => { mailConnector.fetch().then(setMails); calendarConnector.fetch().then(setEvents); }, []);

  const accepted = proposals.filter((p) => p.status === "accepte");
  const input: BrainInput = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of allSkills) counts.set(s.category, (counts.get(s.category) ?? 0) + 1);
    return {
      skillCategories: [
        ...[...counts].map(([id, count]) => ({ id, label: labels[id] ?? id, count })),
        ...accepted.map((p) => ({ id: `new-${p.name}`, label: p.name, count: 1, fresh: true })),
      ],
      tasks: tasks.filter((t) => !t.done).map((t) => ({ id: t.id, title: t.title, done: t.done })),
      mails: mails.map((m) => ({ id: m.id, title: `${m.from} — ${m.subject}`, unread: m.unread })),
      events: events.map((e) => ({ id: e.id, title: e.title, time: hm(e.start) })),
    };
  }, [tasks, mails, events, accepted.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <header className="head"><p className="eyebrow" style={{ textTransform: "none" }}>Le cerveau de Jarvis</p><h1>Tout est connecté.</h1>
        <p className="sub">{allSkills.length + accepted.length} skills, {input.tasks.length} tâches, {mails.length} mails et {events.length} rendez-vous (données fictives).</p></header>
      <Brain input={input} busy={busy} lit={lit} selected={sel?.id} onSelect={setSel} />
      <form className="addbar" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (t) { setText(""); void ask(t); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Demande à Jarvis… (« ajoute appeler le dentiste »)" aria-label="Demande à Jarvis" />
        <motion.button whileTap={{ scale: 0.94 }} className="primary" type="submit" disabled={busy}>{busy ? "Je réfléchis…" : "Envoyer"}</motion.button>
      </form>
      {lastReply && <p className="reply">{lastReply}</p>}
      <AnimatePresence mode="wait">
        {sel && (
          <motion.aside key={sel.id} className="card sheet" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
            <Sheet node={sel} tasks={tasks} setTasks={setTasks} mails={mails} events={events} go={go} close={() => setSel(null)} />
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}

function Sheet({ node, tasks, setTasks, mails, events, go, close }: { node: BrainNode; tasks: Task[]; setTasks: Props["setTasks"]; mails: MailItem[]; events: CalEvent[]; go: Props["go"]; close: () => void }) {
  const header = (title: string, sub?: string) => (
    <div className="sheet-head"><div><h2>{title}</h2>{sub && <p className="muted">{sub}</p>}</div><button className="x" aria-label="Fermer" onClick={close}>×</button></div>
  );
  if (node.kind === "core") return <>{header("Jarvis", "Le cœur : il choisit les skills, lit tes mails et ton agenda, et gère tes tâches.")}</>;
  if (node.kind === "hub") {
    const target = node.group === "skills" ? "skills" : node.group === "tasks" ? "tasks" : "today";
    return <>{header(node.label, `${node.count} élément(s) reliés`)}<button className="primary" onClick={() => go(target)}>Ouvrir {node.label}</button></>;
  }
  if (node.group === "skills") {
    const cat = node.ref?.replace(/^skill-/, "") ?? "";
    const list = allSkills.filter((s) => s.category === cat);
    return <>{header(node.label, node.detail)}
      {node.fresh ? <p>Skill créé par Jarvis et validé par toi.</p> : <ul className="mini">{list.slice(0, 8).map((s) => <li key={s.id}><b>{s.name}</b></li>)}</ul>}
      <button className="ghost" onClick={() => go("skills")}>Voir dans Skills →</button></>;
  }
  if (node.group === "tasks") {
    const t = tasks.find((x) => x.id === node.ref);
    return <>{header(node.label, `${t?.source ?? ""} · ${node.detail}`)}
      {t && <button className="primary" onClick={() => { setTasks((a) => a.map((x) => (x.id === t.id ? { ...x, done: true } : x))); close(); }}>Marquer comme faite</button>}</>;
  }
  if (node.group === "mails") {
    const m = mails.find((x) => x.id === node.ref);
    return <>{header(m?.subject ?? node.label, `${m?.from} · ${m ? hm(m.at) : ""}`)}<p>{m?.preview}</p><p className="muted">Aperçu fictif. Jarvis pourra proposer un brouillon de réponse une fois Gmail/Outlook connectés.</p></>;
  }
  const e = events.find((x) => x.id === node.ref);
  return <>{header(e?.title ?? node.label, e ? `${hm(e.start)} – ${hm(e.end)}${e.place ? " · " + e.place : ""}` : "")}</>;
}
