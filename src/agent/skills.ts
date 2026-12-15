import type { SkillMeta } from "./types";
import raw from "../generated/skills.json";

export const allSkills = raw as SkillMeta[];

const STOP = new Set("le la les un une des de du et ou à a au aux en pour par sur dans que qui ce ces mon ma mes je tu il elle nous the and for with to of in on is it use when".split(" "));
const tokens = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !STOP.has(t));

/** Sélectionne les skills les plus pertinents pour une demande (recouvrement de mots-clés pondéré). */
export function selectSkills(message: string, skills: SkillMeta[] = allSkills, limit = 3): SkillMeta[] {
  const q = new Set(tokens(message));
  if (!q.size) return [];
  return skills
    .map((s) => {
      const nameT = new Set(tokens(s.name.replace(/-/g, " ")));
      const descT = new Set(tokens(s.description));
      let score = 0;
      for (const t of q) { if (nameT.has(t)) score += 3; else if (descT.has(t)) score += 1; }
      return { s, score };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.s);
}
