import type { SkillProposal } from "./types";

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Fabrique la proposition d'un nouveau skill à partir d'une demande répétée. */
export function proposeSkill(name: string, description: string, body: string, reason: string): SkillProposal {
  return { id: crypto.randomUUID(), kind: "nouveau", name: slug(name), category: "evolution",
    description, body, reason, status: "en_attente", at: Date.now() };
}

/** Contenu du fichier SKILL.md qui sera ajouté au dépôt quand la proposition est acceptée. */
export function renderSkillFile(p: SkillProposal): { path: string; content: string } {
  return {
    path: `skills/${p.category}/${p.name}/SKILL.md`,
    content: `---\nname: ${p.name}\ndescription: ${p.description}\n---\n\n${p.body.trim()}\n`,
  };
}

/** Détecte les demandes qui reviennent souvent : candidates à un nouveau skill. */
export function detectRepetition(history: string[], threshold = 3): string | null {
  const counts = new Map<string, number>();
  for (const h of history) {
    const key = h.toLowerCase().split(/\s+/).slice(0, 3).join(" ");
    if (key.length < 8) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [k, n] of counts) if (n >= threshold) return k;
  return null;
}
