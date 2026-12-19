/** Documentation translation status and English source links (roadmap item 15). */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";

import { esReferencePages } from "../parser/referenceDocsEs";
import { extractMcpTools } from "../parser/mcpToolExtract";

const root = path.join(__dirname, "..", "..");
const filesIn = (dir: string, ext = ".md"): string[] =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(rel, ext);
    return entry.name.endsWith(ext) ? [rel] : [];
  });

test("every Spanish guide page states its translation status and links to its English source", () => {
  const english = filesIn("doc/guide").filter((f) => !f.endsWith("index.md")).sort();
  const spanish = filesIn("doc/es/guide").filter((f) => !f.endsWith("index.md")).sort();
  assert.equal(english.length, 62);
  assert.equal(spanish.length, 62);
  for (const file of english) {
    const slug = path.basename(file, ".md");
    const es = path.join("doc/es/guide", path.basename(file));
    assert.ok(fs.existsSync(path.join(root, es)), `missing Spanish counterpart for ${file}`);
    const head = fs.readFileSync(path.join(root, es), "utf8").split("\n").slice(0, 8).join("\n");
    assert.match(head, /traducción al español/i, es);
    assert.ok(head.includes(`(/guide/${slug})`), `${es} does not link to /guide/${slug}`);
  }
  for (const file of spanish) {
    const en = path.join("doc/guide", path.basename(file));
    assert.ok(fs.existsSync(path.join(root, en)), `Spanish page without English source: ${file}`);
  }
});

test("every Spanish generated reference page states its translation status and links to the English source", () => {
  const tools = extractMcpTools(fs.readFileSync(path.join(root, "src/mcp/register.ts"), "utf8"));
  const pages = esReferencePages(tools);
  assert.equal(pages.length, 26);
  for (const page of pages) {
    const content = fs.readFileSync(path.join(root, page.file), "utf8");
    const head = content.split("\n").slice(0, 8).join("\n");
    assert.match(head, /traducción al español/i, page.file);
    const english = page.file.replace(/^doc\/es\//, "").replace(/\.md$/, "");
    assert.ok(head.includes(`(/${english})`), `${page.file} links to /${english}`);
    assert.ok(fs.existsSync(path.join(root, "doc", english + ".md")), `English page exists for ${page.file}`);
  }
});
