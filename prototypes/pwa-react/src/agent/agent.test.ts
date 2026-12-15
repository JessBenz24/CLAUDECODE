import { describe, expect, it } from "vitest";
import { selectSkills } from "./skills";
import { detectRepetition, proposeSkill, renderSkillFile } from "./evolution";
import { localProvider } from "./providers";
import type { SkillMeta, Task } from "./types";

const skills: SkillMeta[] = [
  { id: "documents/pdf", category: "documents", name: "pdf", description: "Lire, fusionner et créer des fichiers PDF", path: "" },
  { id: "design/ux-copy", category: "design", name: "ux-copy", description: "Écrire les textes d'interface et messages d'erreur", path: "" },
];

describe("selectSkills", () => {
  it("choisit le skill pertinent", () => expect(selectSkills("fusionner deux fichiers PDF", skills)[0]?.name).toBe("pdf"));
  it("ne renvoie rien si hors sujet", () => expect(selectSkills("bonjour", skills)).toEqual([]));
});

describe("évolution", () => {
  it("génère un SKILL.md valide, en attente de validation", () => {
    const p = proposeSkill("Résumé du matin", "Résumer mails et agenda chaque matin", "# Étapes", "demandé 3 fois");
    expect(p.status).toBe("en_attente");
    const f = renderSkillFile(p);
    expect(f.path).toBe("skills/evolution/resume-du-matin/SKILL.md");
    expect(f.content).toMatch(/^---\nname: resume-du-matin\ndescription: /);
  });
  it("détecte une demande répétée", () => {
    expect(detectRepetition(["fais le résumé du matin", "fais le résumé de ce soir", "fais le point", "fais le résumé x"])).toBe("fais le résumé");
  });
});

describe("agent hors-ligne", () => {
  it("ajoute une tâche", async () => {
    const added: string[] = [];
    const out = await localProvider.respond({ message: "ajoute acheter du pain", skills: [], history: [], ctx: { tasks: [] as Task[], addTask: (t) => added.push(t) } });
    expect(added).toEqual(["acheter du pain"]);
    expect(out).toContain("acheter du pain");
  });
});
