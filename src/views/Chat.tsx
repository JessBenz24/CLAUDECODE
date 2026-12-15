import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { runAgent } from "../agent/agent";
import { claudeProvider, localProvider } from "../agent/providers";
import { detectRepetition, proposeSkill } from "../agent/evolution";
import type { Message, SkillProposal, Task } from "../agent/types";

type P = { messages: Message[]; setMessages: (f: (m: Message[]) => Message[]) => void; tasks: Task[]; addTask: (t: string) => void;
  apiKey: string; proposals: SkillProposal[]; setProposals: (f: (p: SkillProposal[]) => SkillProposal[]) => void };

export function Chat({ messages, setMessages, tasks, addTask, apiKey, proposals, setProposals }: P) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim(); if (!t || busy) return;
    setText(""); setBusy(true);
    const user: Message = { id: crypto.randomUUID(), role: "user", text: t, at: Date.now() };
    setMessages((m) => [...m, user]);
    const provider = apiKey ? claudeProvider(apiKey) : localProvider;
    const reply = await runAgent(provider, t, messages, { tasks, addTask });
    setMessages((m) => [...m, reply]); setBusy(false);

    // Auto-évolution : une demande récurrente devient une proposition de skill (à valider dans l'onglet Skills).
    const rep = detectRepetition([...messages, user].filter((m) => m.role === "user").map((m) => m.text));
    if (rep && !proposals.some((p) => p.reason.includes(rep))) {
      setProposals((p) => [proposeSkill(rep, `Routine pour : « ${rep} … »`, `# ${rep}\n\nDécris ici les étapes de cette routine.`, `Demande récurrente détectée : « ${rep} »`), ...p]);
      setMessages((m) => [...m, { id: crypto.randomUUID(), role: "agent", text: "Tu me demandes souvent ça : j'ai préparé un skill, à valider dans l'onglet Skills.", at: Date.now() }]);
    }
  };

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
