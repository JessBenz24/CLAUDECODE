import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { allSkills } from "../agent/skills";
import { renderSkillFile } from "../agent/evolution";
import type { SkillProposal } from "../agent/types";

const labels: Record<string, string> = { automatisation: "Automatisation", creation: "Création", design: "Design", documents: "Documents",
  marketing: "Marketing", meta: "Méta", methode: "Méthode", productivite: "Productivité", recherche: "Recherche", evolution: "Créés par Jarvis" };

type P = { proposals: SkillProposal[]; setProposals: (f: (p: SkillProposal[]) => SkillProposal[]) => void; apiKey: string; setApiKey: (k: string) => void };

export function Skills({ proposals, setProposals, apiKey, setApiKey }: P) {
  const [cat, setCat] = useState("tous");
  const [q, setQ] = useState("");
  const cats = useMemo(() => ["tous", ...new Set(allSkills.map((s) => s.category))], []);
  const shown = allSkills.filter((s) => (cat === "tous" || s.category === cat) && (s.name + s.description).toLowerCase().includes(q.toLowerCase()));
  const pending = proposals.filter((p) => p.status === "en_attente");

  const accept = (p: SkillProposal) => {
    const f = renderSkillFile(p);
    const url = URL.createObjectURL(new Blob([f.content], { type: "text/markdown" }));
    Object.assign(document.createElement("a"), { href: url, download: "SKILL.md" }).click();
    setProposals((a) => a.map((x) => (x.id === p.id ? { ...x, status: "accepte" } : x)));
  };

  return (
    <>
      <header className="head"><h1>Skills</h1><p className="sub">{allSkills.length} compétences que Jarvis peut charger. Il en propose de nouvelles, tu valides.</p></header>
      <AnimatePresence>
        {pending.map((p) => (
          <motion.div key={p.id} className="card proposal" layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
            <h2>Proposition : {p.name} <small>{p.kind}</small></h2>
            <p className="muted">{p.reason}</p>
            <p>Si tu acceptes, le fichier <code>{renderSkillFile(p).path}</code> est téléchargé : à ajouter au dépôt.</p>
            <div className="actions">
              <button className="primary" onClick={() => accept(p)}>Accepter</button>
              <button className="ghost" onClick={() => setProposals((a) => a.map((x) => (x.id === p.id ? { ...x, status: "refuse" } : x)))}>Refuser</button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un skill…" aria-label="Chercher" />
        <div className="seg">
          {cats.map((c) => (
            <button key={c} className={c === cat ? "on" : ""} onClick={() => setCat(c)}>{c === "tous" ? "Tous" : labels[c] ?? c}</button>
          ))}
        </div>
      </div>
      <motion.div className="skillgrid" layout>
        <AnimatePresence mode="popLayout">
          {shown.map((s) => (
            <motion.article key={s.id} layout className="skill" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} whileHover={{ y: -3 }}>
              <span className="chip">{labels[s.category] ?? s.category}</span>
              <h3>{s.name}</h3>
              <p>{s.description.slice(0, 140)}{s.description.length > 140 ? "…" : ""}</p>
            </motion.article>
          ))}
        </AnimatePresence>
      </motion.div>
      <section className="card settings">
        <h2>Réglages</h2>
        <p className="muted">Clé API Claude (stockée uniquement dans ce navigateur). Sans clé, Jarvis reste en mode hors-ligne.</p>
        <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk-ant-…" aria-label="Clé API" />
      </section>
    </>
  );
}
