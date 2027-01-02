/**
 * Extracts MCP tool names and descriptions from `src/mcp/register.ts` with a
 * self-contained scanner so `referenceDocs.ts` stays free of
 * `@modelcontextprotocol/sdk`, `zod`, and the TypeScript compiler JS API
 * (removed from the `typescript` package root in TypeScript 7).
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { EXPORTABLE_EXTENSIONS } from "./writers/exportFormats";

export interface McpToolDoc {
  name: string;
  description: string;
}

const OPS_HELP_SUMMARY = "See the Operation reference for the full op vocabulary.";

function isIdentStart(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_" || ch === "$";
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function isWs(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\r" || ch === "\n";
}

class SourceCursor {
  constructor(readonly src: string, public pos = 0) {}

  get eof(): boolean {
    return this.pos >= this.src.length;
  }

  peek(offset = 0): string {
    return this.src[this.pos + offset] ?? "";
  }

  skipTrivia(): void {
    const s = this.src;
    while (this.pos < s.length) {
      const ch = s[this.pos];
      if (isWs(ch)) {
        this.pos++;
      } else if (ch === "/" && s[this.pos + 1] === "/") {
        this.pos += 2;
        while (this.pos < s.length && s[this.pos] !== "\n") this.pos++;
      } else if (ch === "/" && s[this.pos + 1] === "*") {
        this.pos += 2;
        while (this.pos < s.length && !(s[this.pos] === "*" && s[this.pos + 1] === "/")) this.pos++;
        this.pos += 2;
      } else {
        break;
      }
    }
  }

  readIdentifier(): string | undefined {
    this.skipTrivia();
    if (!isIdentStart(this.peek())) return undefined;
    const start = this.pos;
    this.pos++;
    while (this.pos < this.src.length && isIdentPart(this.src[this.pos])) this.pos++;
    return this.src.slice(start, this.pos);
  }

  private readEscape(): string {
    const ch = this.src[this.pos++];
    switch (ch) {
      case "n": return "\n";
      case "r": return "\r";
      case "t": return "\t";
      case "b": return "\b";
      case "f": return "\f";
      case "v": return "\v";
      case "0": return "\0";
      case "\\": return "\\";
      case "'": return "'";
      case "\"": return "\"";
      case "`": return "`";
      case "\n": return "";
      case "\r":
        if (this.src[this.pos] === "\n") this.pos++;
        return "";
      case "x": {
        const hex = this.src.slice(this.pos, this.pos + 2);
        this.pos += 2;
        return String.fromCharCode(parseInt(hex, 16));
      }
      case "u": {
        if (this.src[this.pos] === "{") {
          const end = this.src.indexOf("}", this.pos + 1);
          const hex = this.src.slice(this.pos + 1, end);
          this.pos = end + 1;
          return String.fromCodePoint(parseInt(hex, 16));
        }
        const hex = this.src.slice(this.pos, this.pos + 4);
        this.pos += 4;
        return String.fromCharCode(parseInt(hex, 16));
      }
      default:
        return ch;
    }
  }

  readStringLiteral(): string {
    const quote = this.src[this.pos++];
    let out = "";
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos++];
      if (ch === quote) return out;
      if (ch === "\\") {
        out += this.readEscape();
      } else {
        out += ch;
      }
    }
    throw new Error("Unterminated string literal in MCP register source");
  }

  /** Skip a JS/TS expression starting at `pos` (string, template, comment, or balanced brackets). */
  skipBalanced(stopAtTopLevel?: (ch: string) => boolean): void {
    const s = this.src;
    let depth = 0;
    while (this.pos < s.length) {
      this.skipTrivia();
      if (this.pos >= s.length) return;
      const ch = s[this.pos];
      if (depth === 0 && stopAtTopLevel?.(ch)) return;
      if (ch === "'" || ch === "\"") {
        this.readStringLiteral();
      } else if (ch === "`") {
        this.skipTemplateLiteral();
      } else if (ch === "(" || ch === "[" || ch === "{") {
        depth++;
        this.pos++;
      } else if (ch === ")" || ch === "]" || ch === "}") {
        if (depth === 0) return;
        depth--;
        this.pos++;
      } else {
        this.pos++;
      }
    }
  }

  skipTemplateLiteral(): void {
    const s = this.src;
    this.pos++; // opening `
    while (this.pos < s.length) {
      const ch = s[this.pos++];
      if (ch === "`") return;
      if (ch === "\\") {
        this.pos++;
      } else if (ch === "$" && s[this.pos] === "{") {
        this.pos++;
        this.skipBalanced((c) => c === "}");
        if (s[this.pos] === "}") this.pos++;
      }
    }
    throw new Error("Unterminated template literal in MCP register source");
  }

  readTemplateLiteral(evalInterp: (exprText: string) => string): string {
    const s = this.src;
    this.pos++; // opening `
    let out = "";
    while (this.pos < s.length) {
      const ch = s[this.pos++];
      if (ch === "`") return out;
      if (ch === "\r") {
        out += "\n";
        if (s[this.pos] === "\n") this.pos++;
      } else if (ch === "\\") {
        out += this.readEscape();
      } else if (ch === "$" && s[this.pos] === "{") {
        this.pos++;
        const start = this.pos;
        this.skipBalanced((c) => c === "}");
        const exprText = s.slice(start, this.pos);
        if (s[this.pos] === "}") this.pos++;
        out += evalInterp(exprText);
      } else {
        out += ch;
      }
    }
    throw new Error("Unterminated template literal in MCP register source");
  }
}

function evalStringExpr(
  src: string,
  consts: Map<string, string>,
  exportExts: string | undefined,
): string | undefined {
  const cur = new SourceCursor(src);

  const parseExpr = (): string | undefined => {
    let acc = parseAtom();
    if (acc === undefined) return undefined;
    while (true) {
      cur.skipTrivia();
      if (cur.peek() === "+") {
        cur.pos++;
        const rhs = parseAtom();
        if (rhs === undefined) return undefined;
        acc += rhs;
      } else {
        break;
      }
    }
    return acc;
  };

  const parseAtom = (): string | undefined => {
    cur.skipTrivia();
    const ch = cur.peek();
    if (ch === "'" || ch === "\"") {
      return cur.readStringLiteral();
    }
    if (ch === "`") {
      let ok = true;
      const val = cur.readTemplateLiteral((exprText) => {
        if (exportExts === undefined) {
          ok = false;
          return "";
        }
        const trimmed = exprText.trim();
        if (trimmed === 'EXPORTABLE_EXTENSIONS.join(", ")') return exportExts;
        const inner = evalStringExpr(exprText, consts, exportExts);
        if (inner === undefined) {
          throw new Error(`Unsupported expression in MCP tool description: ${trimmed}`);
        }
        return inner;
      });
      return ok ? val : undefined;
    }
    if (ch === "(") {
      cur.pos++;
      const inner = parseExpr();
      cur.skipTrivia();
      if (cur.peek() !== ")") return undefined;
      cur.pos++;
      return inner;
    }
    if (isIdentStart(ch)) {
      const name = cur.readIdentifier()!;
      const val = consts.get(name);
      if (val !== undefined) return val;
      if (exportExts !== undefined) {
        throw new Error(`Unsupported identifier in MCP tool description: ${name}`);
      }
      return undefined;
    }
    if (exportExts !== undefined) {
      const rest = src.slice(cur.pos).trim();
      throw new Error(`Unsupported expression in MCP tool description: ${rest}`);
    }
    return undefined;
  };

  const value = parseExpr();
  cur.skipTrivia();
  if (value === undefined || !cur.eof) return undefined;
  return value;
}

function readExprSource(cur: SourceCursor): string {
  const start = cur.pos;
  cur.skipBalanced((ch) => ch === "," || ch === ";" || ch === "}" || ch === ")");
  return cur.src.slice(start, cur.pos);
}

function collectStringConsts(src: string): Map<string, string> {
  const consts = new Map<string, string>();
  consts.set("OPS_HELP", OPS_HELP_SUMMARY);

  const cur = new SourceCursor(src);
  let braceDepth = 0;

  while (!cur.eof) {
    cur.skipTrivia();
    if (cur.eof) break;
    const ch = cur.peek();
    if (ch === "'" || ch === "\"") {
      cur.readStringLiteral();
    } else if (ch === "`") {
      cur.skipTemplateLiteral();
    } else if (ch === "{") {
      braceDepth++;
      cur.pos++;
    } else if (ch === "}") {
      if (braceDepth > 0) braceDepth--;
      cur.pos++;
    } else if (braceDepth === 0 && isIdentStart(ch)) {
      const kw = cur.readIdentifier()!;
      if (kw === "const" || kw === "let" || kw === "var") {
        while (!cur.eof) {
          const name = cur.readIdentifier();
          if (!name) break;
          cur.skipTrivia();
          if (cur.peek() === ":") {
            cur.pos++;
            cur.skipBalanced((c) => c === "=" || c === "," || c === ";");
            cur.skipTrivia();
          }
          if (cur.peek() === "=") {
            cur.pos++;
            const exprText = readExprSource(cur);
            if (name !== "OPS_HELP") {
              const val = evalStringExpr(exprText, consts, undefined);
              if (val !== undefined) consts.set(name, val);
            }
          }
          cur.skipTrivia();
          if (cur.peek() === ",") {
            cur.pos++;
            continue;
          }
          break;
        }
      }
    } else {
      cur.pos++;
    }
  }
  return consts;
}

function extractDescriptionFromObject(
  src: string,
  consts: Map<string, string>,
  exportExts: string,
): string {
  const cur = new SourceCursor(src);
  cur.skipTrivia();
  if (cur.peek() !== "{") return "";
  cur.pos++; // opening {

  while (!cur.eof) {
    cur.skipTrivia();
    if (cur.eof || cur.peek() === "}") break;
    const ch = cur.peek();
    if (ch === ",") {
      cur.pos++;
      continue;
    }
    let key: string | undefined;
    if (isIdentStart(ch)) {
      key = cur.readIdentifier();
    } else if (ch === "'" || ch === "\"") {
      key = cur.readStringLiteral();
    } else {
      cur.skipBalanced((c) => c === "," || c === "}");
      continue;
    }
    cur.skipTrivia();
    if (cur.peek() !== ":") {
      cur.skipBalanced((c) => c === "," || c === "}");
      continue;
    }
    cur.pos++; // :
    const valText = readExprSource(cur);
    if (key === "description") {
      const val = evalStringExpr(valText, consts, exportExts);
      if (val === undefined) {
        throw new Error(`Unsupported expression in MCP tool description: ${valText.trim()}`);
      }
      return val;
    }
  }
  return "";
}

/** Extract every `server.registerTool(name, { description, ... })` from `register.ts` source. */
export function extractMcpTools(registerSource: string): McpToolDoc[] {
  const consts = collectStringConsts(registerSource);
  const exportExts = EXPORTABLE_EXTENSIONS.join(", ");
  const tools: McpToolDoc[] = [];

  const cur = new SourceCursor(registerSource);
  let prevDot = false;

  while (!cur.eof) {
    cur.skipTrivia();
    if (cur.eof) break;
    const ch = cur.peek();
    if (ch === "'" || ch === "\"") {
      cur.readStringLiteral();
      prevDot = false;
    } else if (ch === "`") {
      cur.skipTemplateLiteral();
      prevDot = false;
    } else if (ch === ".") {
      prevDot = true;
      cur.pos++;
    } else if (isIdentStart(ch)) {
      const ident = cur.readIdentifier()!;
      const wasMethod = prevDot;
      prevDot = false;
      if (wasMethod && ident === "registerTool") {
        cur.skipTrivia();
        if (cur.peek() !== "(") continue;
        cur.pos++; // opening (
        cur.skipTrivia();
        const nameCh = cur.peek();
        if (nameCh !== "'" && nameCh !== "\"") {
          const nameText = readExprSource(cur).trim();
          throw new Error(`Expected string literal tool name: ${nameText}`);
        }
        const name = cur.readStringLiteral();
        cur.skipTrivia();
        if (cur.peek() !== ",") continue;
        cur.pos++; // ,
        cur.skipTrivia();
        let description = "";
        if (cur.peek() === "{") {
          const objStart = cur.pos;
          cur.pos++;
          cur.skipBalanced((c) => c === "}");
          if (cur.peek() === "}") cur.pos++;
          const objText = cur.src.slice(objStart, cur.pos);
          description = extractDescriptionFromObject(objText, consts, exportExts);
        }
        tools.push({ name, description });
      }
    } else {
      prevDot = false;
      cur.pos++;
    }
  }

  return tools;
}

/** Every tool the server registers: `register.ts` first, then any other `src/mcp/*Register.ts` (an assembled host adds its own). */
export function readMcpTools(root: string): McpToolDoc[] {
  const dir = path.join(root, "src", "mcp");
  const others = fs.readdirSync(dir).filter((file) => file.endsWith("Register.ts")).sort();
  return ["register.ts", ...others].flatMap((file) => extractMcpTools(fs.readFileSync(path.join(dir, file), "utf8")));
}
