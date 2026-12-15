// Parcourt skills/<catégorie>/<nom>/SKILL.md, valide le frontmatter,
// puis génère skills/INDEX.md (lisible) et src/generated/skills.json (chargé par l'appli).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const skillsDir = join(root, "../../skills");

export function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) { key = kv[1]; out[key] = kv[2].replace(/^["']|["']$/g, "").replace(/^[>|]-?$/, ""); }
    else if (key && /^\s+\S/.test(line)) out[key] = (out[key] + " " + line.trim()).trim();
  }
  return out;
}

const skills = [];
const problems = [];
for (const cat of readdirSync(skillsDir).sort()) {
  const catPath = join(skillsDir, cat);
  if (!statSync(catPath).isDirectory()) continue;
  for (const name of readdirSync(catPath).sort()) {
    const file = join(catPath, name, "SKILL.md");
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, "utf8");
    const fm = parseFrontmatter(raw);
    if (!fm.name || !fm.description) problems.push(`${cat}/${name}: frontmatter name/description manquant`);
    skills.push({ id: `${cat}/${name}`, category: cat, name: fm.name || name,
      description: (fm.description || "").trim(), path: `skills/${cat}/${name}/SKILL.md` });
  }
}

const labels = { automatisation: "Automatisation", creation: "Création", design: "Design", documents: "Documents",
  marketing: "Marketing", meta: "Méta (skills & mémoire)", methode: "Méthode de travail",
  productivite: "Productivité", recherche: "Recherche", evolution: "Skills créés par Jarvis" };
let md = "# Index des skills\n\n> Fichier généré par `npm run skills:index`. Ne pas modifier à la main.\n\n";
for (const cat of [...new Set(skills.map((s) => s.category))]) {
  md += `## ${labels[cat] ?? cat}\n\n`;
  for (const s of skills.filter((x) => x.category === cat))
    md += `- **[${s.name}](${cat}/${s.id.split("/")[1]}/SKILL.md)** — ${s.description.slice(0, 220)}${s.description.length > 220 ? "…" : ""}\n`;
  md += "\n";
}
writeFileSync(join(skillsDir, "INDEX.md"), md);
mkdirSync(join(root, "src/generated"), { recursive: true });
writeFileSync(join(root, "src/generated/skills.json"), JSON.stringify(skills, null, 1));
console.log(`${skills.length} skills indexés`);
if (problems.length) { console.error(problems.join("\n")); process.exitCode = 1; }
