// Regenerates doc/reference/*.md islands (roadmap item 84).
// Needs the compiled tests: `npm run build:tests` first (the npm script does it).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { REFERENCE_PAGES, mcpToolsPage, readmeToolsPage, applyIsland } = require(path.join(root, "out", "parser", "referenceDocs.js"));
const { esReferencePages } = require(path.join(root, "out", "parser", "referenceDocsEs.js"));
const { extractMcpTools } = require(path.join(root, "out", "parser", "mcpToolExtract.js"));

const tools = extractMcpTools(fs.readFileSync(path.join(root, "src", "mcp", "register.ts"), "utf8"));
// English pages plus their Spanish counterparts (roadmap item 15).
const pages = [...REFERENCE_PAGES, mcpToolsPage(tools), readmeToolsPage(tools), ...esReferencePages(tools)];

/** Spanish reference pages state their translation status and link to the English source page (roadmap item 15). */
function withSpanishStatus(page, text) {
  if (!page.file.startsWith("doc/es/reference/")) return text;
  const english = page.file.replace(/^doc\/es\//, "doc\/").replace(/\.md$/, "");
  const link = "/" + english.replace(/^doc\//, "");
  const notice = `> Esta página es una traducción al español de la [versión en inglés](${link}). El texto en inglés es la fuente de registro.`;
  const lines = text.split("\n");
  if (lines.slice(0, 8).some((line) => line.startsWith("> Esta página es una traducción al español"))) {
    return lines.map((line, i) => (i < 8 && line.startsWith("> Esta página es una traducción al español") ? notice : line)).join("\n");
  }
  const titleAt = lines.findIndex((line) => line.startsWith("# "));
  if (titleAt < 0) return `# ${page.title}\n\n${notice}\n\n${text}`;
  lines.splice(titleAt + 1, 0, "", notice);
  if (lines[titleAt + 3] !== undefined && lines[titleAt + 3] !== "") lines.splice(titleAt + 3, 0, "");
  return lines.join("\n");
}

for (const page of pages) {
  const file = path.join(root, page.file);
  const existing = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
  const next = withSpanishStatus(page, applyIsland(page, existing));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (next !== existing) fs.writeFileSync(file, next);
  console.log(`${next === existing ? "unchanged" : "wrote"} ${page.file}`);
}
