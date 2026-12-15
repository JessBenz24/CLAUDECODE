import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Task } from "../agent/types";

export function Tasks({ tasks, setTasks, addTask }: { tasks: Task[]; setTasks: (f: (t: Task[]) => Task[]) => void; addTask: (t: string) => void }) {
  const [text, setText] = useState("");
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (text.trim()) { addTask(text.trim()); setText(""); } };
  const sorted = [...tasks].sort((a, b) => Number(a.done) - Number(b.done));
  return (
    <>
      <header className="head"><h1>Tâches</h1><p className="sub">Ajoute, coche, supprime. Jarvis voit la même liste.</p></header>
      <form onSubmit={submit} className="addbar">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Nouvelle tâche…" aria-label="Nouvelle tâche" />
        <motion.button whileTap={{ scale: 0.94 }} className="primary" type="submit">Ajouter</motion.button>
      </form>
      <ul className="list">
        <AnimatePresence initial={false}>
          {sorted.map((t) => (
            <motion.li key={t.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, x: 40 }} className={t.done ? "done" : ""}>
              <label><input type="checkbox" checked={t.done} onChange={() => setTasks((a) => a.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} /><span>{t.title}</span></label>
              <span className="tag">{t.source}</span>
              <button className="x" aria-label="Supprimer" onClick={() => setTasks((a) => a.filter((x) => x.id !== t.id))}>×</button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </>
  );
}
