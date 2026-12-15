import { useCallback, useState } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "motion/react";
import { runAgent } from "./agent/agent";
import { claudeProvider, localProvider } from "./agent/providers";
import { detectRepetition, proposeSkill } from "./agent/evolution";
import { usePersisted } from "./agent/store";
import type { Message, SkillProposal, Task } from "./agent/types";
import { BrainView } from "./views/BrainView";
import { Today } from "./views/Today";
import { Chat } from "./views/Chat";
import { Tasks } from "./views/Tasks";
import { Skills } from "./views/Skills";

const tabs = [
  { id: "brain", label: "Cerveau", icon: "✺" },
  { id: "today", label: "Aujourd'hui", icon: "◉" },
  { id: "chat", label: "Jarvis", icon: "✦" },
  { id: "tasks", label: "Tâches", icon: "☑" },
  { id: "skills", label: "Skills", icon: "◈" },
] as const;
type Tab = (typeof tabs)[number]["id"];

export default function App() {
  const [tab, setTab] = useState<Tab>("brain");
  const [tasks, setTasks] = usePersisted<Task[]>("tasks", [
    { id: "seed1", title: "Valider le devis de Camille", done: false, source: "mail", createdAt: Date.now() },
    { id: "seed2", title: "Préparer le point d'équipe", done: false, source: "agenda", createdAt: Date.now() },
  ]);
  const [messages, setMessages] = usePersisted<Message[]>("messages", []);
  const [proposals, setProposals] = usePersisted<SkillProposal[]>("proposals", []);
  const [activity, setActivity] = useState<{ busy: boolean; lit: string[] }>({ busy: false, lit: [] });
  const [apiKey, setApiKey] = usePersisted<string>("apiKey", "");

  const addTask = useCallback((title: string, due?: string) =>
    setTasks((t) => [{ id: crypto.randomUUID(), title, done: false, due, source: "manuel", createdAt: Date.now() }, ...t]), [setTasks]);


  const [busy, setBusy] = useState(false);
  const askJarvis = useCallback(async (t: string) => {
    if (!t.trim() || busy) return;
    setBusy(true); setActivity({ busy: true, lit: [] });
    const user: Message = { id: crypto.randomUUID(), role: "user", text: t, at: Date.now() };
    setMessages((m) => [...m, user]);
    const provider = apiKey ? claudeProvider(apiKey) : localProvider;
    const reply = await runAgent(provider, t, messages, { tasks, addTask });
    setMessages((m) => [...m, reply]); setBusy(false);
    setActivity({ busy: false, lit: reply.skillCategories ?? [] });
    setTimeout(() => setActivity({ busy: false, lit: [] }), 6000);
    // Auto-évolution : une demande récurrente devient une proposition de skill (à valider dans l'onglet Skills).
    const rep = detectRepetition([...messages, user].filter((m) => m.role === "user").map((m) => m.text));
    if (rep && !proposals.some((p) => p.reason.includes(rep))) {
      setProposals((p) => [proposeSkill(rep, `Routine pour : « ${rep} … »`, `# ${rep}\n\nDécris ici les étapes de cette routine.`, `Demande récurrente détectée : « ${rep} »`), ...p]);
      setMessages((m) => [...m, { id: crypto.randomUUID(), role: "agent", text: "Tu me demandes souvent ça : j'ai préparé un skill, à valider dans l'onglet Skills.", at: Date.now() }]);
    }
  }, [busy, apiKey, messages, tasks, addTask, proposals, setMessages, setProposals]);

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 32 }}>
      <div className="shell">
        <aside className="nav">
          <div className="brand"><span className="orb" />Jarvis</div>
          <LayoutGroup>
            <nav>
              {tabs.map((t) => (
                <button key={t.id} className={"tab" + (tab === t.id ? " active" : "")} onClick={() => setTab(t.id)} aria-current={tab === t.id}>
                  {tab === t.id && <motion.span layoutId="pill" className="pill" />}
                  <span className="ico">{t.icon}</span><span className="lbl">{t.label}</span>
                </button>
              ))}
            </nav>
          </LayoutGroup>
        </aside>
        <main>
          <AnimatePresence mode="wait">
            <motion.section key={tab} className="view" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
              {tab === "brain" && <BrainView tasks={tasks} setTasks={setTasks} proposals={proposals} busy={activity.busy} lit={activity.lit} go={setTab} ask={askJarvis} lastReply={[...messages].reverse().find((m) => m.role === "agent")?.text} />}
              {tab === "today" && <Today tasks={tasks} setTasks={setTasks} goChat={() => setTab("chat")} />}
              {tab === "chat" && <Chat messages={messages} busy={busy} ask={askJarvis} apiKey={apiKey} />}
              {tab === "tasks" && <Tasks tasks={tasks} setTasks={setTasks} addTask={addTask} />}
              {tab === "skills" && <Skills proposals={proposals} setProposals={setProposals} apiKey={apiKey} setApiKey={setApiKey} />}
            </motion.section>
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
}
