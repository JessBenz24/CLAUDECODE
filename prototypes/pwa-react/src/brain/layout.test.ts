import { describe, expect, it } from "vitest";
import { buildBrain, H, W } from "./layout";

const input = {
  skillCategories: Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, label: `C${i}`, count: i + 1 })),
  tasks: [{ id: "1", title: "a", done: false }, { id: "2", title: "b", done: true }],
  mails: [{ id: "1", title: "m", unread: true }],
  events: [{ id: "1", title: "e", time: "10:00" }],
};

describe("buildBrain", () => {
  const { nodes, edges } = buildBrain(input);
  it("garde tous les nœuds dans le cadre", () => {
    for (const n of nodes) { expect(n.x).toBeGreaterThan(0); expect(n.x).toBeLessThan(W); expect(n.y).toBeGreaterThan(0); expect(n.y).toBeLessThan(H); }
  });
  it("relie chaque nœud (hors cœur) au reste du graphe", () => {
    const ids = new Set(nodes.map((n) => n.id));
    for (const e of edges) { expect(ids.has(e.from)).toBe(true); expect(ids.has(e.to)).toBe(true); }
    for (const n of nodes.filter((n) => n.id !== "core")) expect(edges.some((e) => e.to === n.id)).toBe(true);
  });
  it("crée des liens transversaux", () => expect(edges.some((e) => e.kind === "cross")).toBe(true));
});
