import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { buildBrain, CX, CY, H, W, type BrainInput, type BrainNode } from "./layout";

const COLORS: Record<BrainNode["group"], string> = {
  core: "#e6399b", skills: "#7c5cff", tasks: "#e6399b", mails: "#4cc3ff", agenda: "#3ddc97",
};

export function Brain({ input, onSelect, selected, busy, lit = [] }: { input: BrainInput; onSelect: (n: BrainNode | null) => void; selected?: string | null; busy?: boolean; lit?: string[] }) {
  const { nodes, edges } = useMemo(() => buildBrain(input), [input]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const [hover, setHover] = useState<string | null>(null);
  const reduce = useReducedMotion();

  const linked = useMemo(() => {
    if (!hover) return null;
    const s = new Set([hover]);
    for (const e of edges) { if (e.from === hover) s.add(e.to); if (e.to === hover) s.add(e.from); }
    // un survol de feuille éclaire aussi son pôle et le cœur
    const n = byId.get(hover);
    if (n?.kind === "leaf") { s.add(`hub-${n.group}`); s.add("core"); }
    return s;
  }, [hover, edges, byId]);
  const litSet = useMemo(() => new Set(lit.map((c) => `skill-${c}`)), [lit]);
  const dim = (id: string) => (linked && !linked.has(id) ? 0.14 : 1);
  const active = hover ? byId.get(hover) : selected ? byId.get(selected) : null;

  return (
    <div className="brain">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Carte du cerveau de Jarvis : skills, tâches, mails et agenda reliés">
        <defs>
          <radialGradient id="coreGlow"><stop offset="0" stopColor="#e6399b" stopOpacity=".55" /><stop offset="1" stopColor="#e6399b" stopOpacity="0" /></radialGradient>
          <filter id="soft"><feGaussianBlur stdDeviation="2.2" /></filter>
        </defs>

        <motion.circle cx={CX} cy={CY} r={150} fill="url(#coreGlow)" animate={reduce ? undefined : { scale: busy ? [1, 1.25, 1] : [1, 1.08, 1] }} transition={{ duration: busy ? 1.1 : 4.5, repeat: Infinity, ease: "easeInOut" }} style={{ transformOrigin: `${CX}px ${CY}px` }} />

        {edges.map((e) => {
          const a = byId.get(e.from)!, b = byId.get(e.to)!;
          const on = !linked || (linked.has(e.from) && linked.has(e.to));
          return (
            <motion.line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={COLORS[b.group === "core" ? a.group : b.group]}
              strokeWidth={e.kind === "main" ? 1.6 : 1} strokeDasharray={e.kind === "cross" ? "3 5" : undefined}
              initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: on ? (e.kind === "main" ? 0.55 : 0.32) : 0.05 }} transition={{ duration: 0.9, delay: 0.15 }} />
          );
        })}

        {!reduce && edges.filter((e) => e.kind !== "leaf").map((e, i) => {
          const a = byId.get(e.from)!, b = byId.get(e.to)!;
          const d = `M${a.x},${a.y} L${b.x},${b.y}`;
          return (
            <circle key={"p" + e.id} r={3} fill={COLORS[b.group === "core" ? a.group : b.group]} opacity={linked && !(linked.has(e.from) && linked.has(e.to)) ? 0.1 : 0.95} filter="url(#soft)">
              <animateMotion dur={`${(busy ? 1.4 : 3.2) + (i % 3) * 0.6}s`} begin={`${i * 0.45}s`} repeatCount="indefinite" path={d} />
            </circle>
          );
        })}

        <AnimatePresence>
          {nodes.map((n, i) => {
            const c = COLORS[n.group];
            const float = reduce || n.kind === "core" ? undefined : { y: [0, i % 2 ? -4 : 4, 0] };
            return (
              <motion.g key={n.id} style={{ originX: `${n.x}px`, originY: `${n.y}px`, cursor: "pointer" }}
                initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: dim(n.id) }} exit={{ scale: 0, opacity: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 20, delay: 0.1 + i * 0.012 }}
                onHoverStart={() => setHover(n.id)} onHoverEnd={() => setHover(null)}
                onClick={() => onSelect(n.id === selected ? null : n)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(n.id === selected ? null : n)} tabIndex={0} role="button" aria-label={`${n.label}${n.detail ? " : " + n.detail : ""}`}
                onFocus={() => setHover(n.id)} onBlur={() => setHover(null)}>
                <motion.g animate={float} transition={{ duration: 3 + (i % 4) * 0.7, repeat: Infinity, ease: "easeInOut" }}>
                  <circle cx={n.x} cy={n.y} r={n.r + 9} fill={c} opacity={n.kind === "leaf" ? 0.1 : 0.18} />
                  {(litSet.has(n.id) || n.fresh) && (
                    <motion.circle cx={n.x} cy={n.y} r={n.r + 6} fill="none" stroke={n.fresh ? "#ffd166" : "#fff"} strokeWidth={2}
                      animate={{ r: [n.r + 4, n.r + 22], opacity: [0.9, 0] }} transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }} />
                  )}
                  {n.id === selected && <circle cx={n.x} cy={n.y} r={n.r + 6} fill="none" stroke="var(--text)" strokeWidth={1.5} strokeDasharray="3 3" />}
                  <circle cx={n.x} cy={n.y} r={n.r} fill={n.kind === "core" ? c : "var(--bg)"} stroke={c} strokeWidth={n.kind === "leaf" ? 1.8 : 2.4} />
                  {n.kind === "core" && <circle cx={n.x} cy={n.y} r={n.r - 12} fill="var(--bg)" opacity=".85" />}
                  {n.kind !== "leaf" && (
                    <text x={n.x} y={n.kind === "core" ? n.y + 5 : n.y + n.r + 18} textAnchor="middle" className="blabel">{n.label}</text>
                  )}
                  {n.kind === "hub" && <text x={n.x} y={n.y + 4} textAnchor="middle" className="bcount">{n.count}</text>}
                </motion.g>
              </motion.g>
            );
          })}
        </AnimatePresence>
      </svg>

      <div className="brain-info" aria-live="polite">
        <AnimatePresence mode="wait">
          {active ? (
            <motion.div key={active.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <span className="dotc" style={{ background: COLORS[active.group] }} />
              <b>{active.label}</b>{active.detail && <span className="muted"> · {active.detail}</span>}
              
            </motion.div>
          ) : (
            <motion.span key="idle" className="muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>Survole un point pour voir ses connexions, clique pour ouvrir sa fiche.</motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
