export type BrainNode = {
  id: string; label: string; kind: "core" | "hub" | "leaf"; group: "core" | "skills" | "tasks" | "mails" | "agenda";
  x: number; y: number; r: number; detail?: string; count?: number; fresh?: boolean; ref?: string;
};
export type BrainEdge = { id: string; from: string; to: string; kind: "main" | "leaf" | "cross" };
export type BrainInput = {
  skillCategories: { id: string; label: string; count: number; fresh?: boolean }[];
  tasks: { id: string; title: string; done: boolean }[];
  mails: { id: string; title: string; unread: boolean }[];
  events: { id: string; title: string; time: string }[];
};

export const W = 1000, H = 640, CX = W / 2, CY = H / 2;
const HUB_R = 172, LEAF_R = 112;
const HUBS = [
  { id: "hub-skills", group: "skills", label: "Skills", angle: -90 },
  { id: "hub-tasks", group: "tasks", label: "Tâches", angle: 0 },
  { id: "hub-mails", group: "mails", label: "Mails", angle: 90 },
  { id: "hub-agenda", group: "agenda", label: "Agenda", angle: 180 },
] as const;

const rad = (d: number) => (d * Math.PI) / 180;
const pol = (cx: number, cy: number, r: number, deg: number) => ({ x: cx + r * Math.cos(rad(deg)), y: cy + r * Math.sin(rad(deg)) });

/** Dispose les feuilles en éventail autour de leur pôle, vers l'extérieur du cerveau. */
function fan(n: number, centerAngle: number, hubX: number, hubY: number) {
  const spread = Math.min(150, 22 * Math.max(n - 1, 0));
  return Array.from({ length: n }, (_, i) => {
    const a = n === 1 ? centerAngle : centerAngle - spread / 2 + (spread * i) / (n - 1);
    return pol(hubX, hubY, LEAF_R + (i % 2) * 18, a);
  });
}

export function buildBrain(input: BrainInput): { nodes: BrainNode[]; edges: BrainEdge[] } {
  const nodes: BrainNode[] = [{ id: "core", label: "Jarvis", kind: "core", group: "core", x: CX, y: CY, r: 34 }];
  const edges: BrainEdge[] = [];
  const leaves: Record<string, { id: string; label: string; detail?: string; r: number; count?: number; fresh?: boolean; ref?: string }[]> = {
    skills: input.skillCategories.map((c) => ({ id: `skill-${c.id}`, label: c.label, detail: c.fresh ? "Nouveau skill créé par Jarvis" : `${c.count} skills`, r: c.fresh ? 9 : 6 + Math.min(7, c.count / 2), count: c.count, fresh: c.fresh, ref: c.id })),
    tasks: input.tasks.slice(0, 8).map((t) => ({ id: `task-${t.id}`, label: t.title, detail: t.done ? "Terminée" : "À faire", r: t.done ? 5 : 8, ref: t.id })),
    mails: input.mails.slice(0, 8).map((m) => ({ id: `mail-${m.id}`, label: m.title, detail: m.unread ? "Non lu" : "Lu", r: m.unread ? 8 : 5, ref: m.id })),
    agenda: input.events.slice(0, 8).map((e) => ({ id: `event-${e.id}`, label: e.title, detail: e.time, r: 8, ref: e.id })),
  };
  for (const h of HUBS) {
    const p = pol(CX, CY, HUB_R, h.angle);
    const list = leaves[h.group];
    nodes.push({ id: h.id, label: h.label, kind: "hub", group: h.group, x: p.x, y: p.y, r: 22, count: list.length });
    edges.push({ id: `e-core-${h.id}`, from: "core", to: h.id, kind: "main" });
    fan(list.length, h.angle, p.x, p.y).forEach((pt, i) => {
      const l = list[i];
      nodes.push({ id: l.id, label: l.label, kind: "leaf", group: h.group, x: pt.x, y: pt.y, r: l.r, detail: l.detail, count: l.count, fresh: l.fresh, ref: l.ref });
      edges.push({ id: `e-${h.id}-${l.id}`, from: h.id, to: l.id, kind: "leaf" });
    });
  }
  // Liens transversaux : un mail ou un rendez-vous peut être à l'origine d'une tâche.
  const t = nodes.filter((n) => n.group === "tasks" && n.kind === "leaf");
  const m = nodes.filter((n) => n.group === "mails" && n.kind === "leaf");
  const a = nodes.filter((n) => n.group === "agenda" && n.kind === "leaf");
  if (t[0] && m[0]) edges.push({ id: "x-mail-task", from: m[0].id, to: t[0].id, kind: "cross" });
  if (t[1] && a[0]) edges.push({ id: "x-agenda-task", from: a[0].id, to: t[1].id, kind: "cross" });
  return { nodes, edges };
}
