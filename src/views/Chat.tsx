import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Message } from "../agent/types";

export function Chat({ messages, busy, ask, apiKey }: { messages: Message[]; busy: boolean; ask: (t: string) => Promise<void>; apiKey: string }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);
  const send = (e: React.FormEvent) => { e.preventDefault(); const t = text.trim(); if (!t) return; setText(""); void ask(t); };

  return (
    <div className="chat">
      <header className="head"><h1>Jarvis</h1><p className="sub">{apiKey ? "Connecté à Claude." : "Mode hors-ligne : ajoute une clé dans Skills › Réglages."}</p></header>
      <div className="msgs" aria-live="polite">
        {messages.length === 0 && <p className="muted empty">Essaie : « ajoute appeler le dentiste » ou « quelles sont mes tâches ? »</p>}
        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div key={m.id} className={"msg " + m.role} initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
              <p>{m.text}</p>
              {m.skills && m.skills.length > 0 && <div className="chips">{m.skills.map((s) => <span key={s} className="chip">{s}</span>)}</div>}
            </motion.div>
          ))}
          {busy && <motion.div key="typing" className="msg agent typing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><i /><i /><i /></motion.div>}
        </AnimatePresence>
        <div ref={end} />
      </div>
      <form onSubmit={send} className="addbar">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Demande quelque chose à Jarvis…" aria-label="Message" />
        <motion.button whileTap={{ scale: 0.94 }} className="primary" type="submit" disabled={busy}>Envoyer</motion.button>
      </form>
    </div>
  );
}
