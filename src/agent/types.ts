export type SkillMeta = { id: string; category: string; name: string; description: string; path: string };

export type Task = {
  id: string; title: string; done: boolean; due?: string;
  source: "manuel" | "mail" | "agenda" | "agent"; createdAt: number;
};

export type Message = { id: string; role: "user" | "agent"; text: string; skills?: string[]; skillCategories?: string[]; at: number };

/** Une amélioration proposée par l'agent : jamais active sans validation. */
export type SkillProposal = {
  id: string; kind: "nouveau" | "amelioration"; name: string; category: string;
  description: string; body: string; reason: string; status: "en_attente" | "accepte" | "refuse"; at: number;
};

export type ToolContext = { tasks: Task[]; addTask: (title: string, due?: string) => void };

export interface AgentProvider {
  id: string;
  respond(input: { message: string; skills: SkillMeta[]; history: Message[]; ctx: ToolContext }): Promise<string>;
}
