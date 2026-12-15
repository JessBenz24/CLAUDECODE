import type { AgentProvider } from "./types";

/** Mode hors-ligne : comprend quelques intentions simples, sans clé d'API. */
export const localProvider: AgentProvider = {
  id: "local",
  async respond({ message, skills, ctx }) {
    const m = message.trim();
    const add = m.match(/^(?:ajoute|rappelle[- ]moi|ajouter|todo)\s*(?:de|:)?\s*(.+)$/i);
    if (add) { ctx.addTask(add[1]); return `C'est noté : « ${add[1]} » est dans ta liste de tâches.`; }
    if (/t[âa]ches?|à faire/i.test(m)) {
      const open = ctx.tasks.filter((t) => !t.done);
      return open.length ? `Il te reste ${open.length} tâche(s) :\n` + open.map((t) => `• ${t.title}`).join("\n") : "Rien en attente, tout est fait.";
    }
    if (skills.length) return `Je peux m'appuyer sur : ${skills.map((s) => s.name).join(", ")}. Branche une clé Claude dans Réglages pour que je l'exécute pour de bon.`;
    return "Je ne sais encore que gérer ta liste de tâches en mode hors-ligne. Ajoute une clé Claude dans Réglages pour débloquer le reste.";
  },
};

/** Fournisseur Claude (API Anthropic) : la clé reste dans le navigateur de l'utilisateur. */
export function claudeProvider(apiKey: string, model = "claude-sonnet-5-5"): AgentProvider {
  return {
    id: "claude",
    async respond({ message, skills, history, ctx }) {
      const system =
        "Tu es Jarvis, l'assistant personnel de l'utilisateur. Réponds en français, de façon concise et utile.\n" +
        `Tâches ouvertes : ${ctx.tasks.filter((t) => !t.done).map((t) => t.title).join("; ") || "aucune"}.\n` +
        (skills.length ? "Skills pertinents à appliquer :\n" + skills.map((s) => `- ${s.name}: ${s.description}`).join("\n") : "");
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true" },
        body: JSON.stringify({ model, max_tokens: 1024, system,
          messages: [...history.slice(-10).map((h) => ({ role: h.role === "user" ? "user" : "assistant", content: h.text })), { role: "user", content: message }] }),
      });
      if (!res.ok) throw new Error(`API Claude : ${res.status}`);
      const data = await res.json();
      return data.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "";
    },
  };
}
