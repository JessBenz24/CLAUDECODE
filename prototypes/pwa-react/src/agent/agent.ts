import { selectSkills } from "./skills";
import type { AgentProvider, Message, ToolContext } from "./types";

/** Boucle de l'agent : choisir les skills utiles, puis déléguer au fournisseur. */
export async function runAgent(provider: AgentProvider, message: string, history: Message[], ctx: ToolContext): Promise<Message> {
  const skills = selectSkills(message);
  let text: string;
  try { text = await provider.respond({ message, skills, history, ctx }); }
  catch (e) { text = `Je n'ai pas pu répondre (${(e as Error).message}). Vérifie ta clé dans Réglages.`; }
  return { id: crypto.randomUUID(), role: "agent", text, skills: skills.map((s) => s.name), skillCategories: [...new Set(skills.map((s) => s.category))], at: Date.now() };
}
