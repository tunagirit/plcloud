// A PLCloud project: the program, function blocks and functions (each in
// ST, ladder or FBD) and the global PLC tags, saved as one file.

import { type Variable, parseVariable } from "../graphical/codegen";
import type { BlockKind } from "../graphical/library";
import { type FbdProgram, newFbdProgram, parseFbdProgram, serializeFbdProgram } from "../fbd/model";
import { type LadderProgram, newId, newProgram, parseProgram, serializeProgram } from "../ladder/model";

export type Language = "st" | "ladder" | "fbd";

export type ProjectBlock =
  | { id: string; language: "st"; source: string }
  | { id: string; language: "ladder"; program: LadderProgram }
  | { id: string; language: "fbd"; program: FbdProgram };

export interface Project {
  format: "plcloud-project";
  version: 1;
  name: string;
  comment: string;
  /** Global variables (PLC tags), compiled to VAR_GLOBAL. */
  tags: Variable[];
  blocks: ProjectBlock[];
}

export const PROJECT_EXTENSION = ".plcproj.json";

export function newProject(name = "Project", main: ProjectBlock = stBlock(ST_MAIN)): Project {
  return { format: "plcloud-project", version: 1, name, comment: "", tags: [], blocks: [main] };
}

const ST_MAIN = `PROGRAM Main
VAR
END_VAR

END_PROGRAM
`;

export function stBlock(source: string): ProjectBlock {
  return { id: newId(), language: "st", source };
}

export function ladderBlock(program: LadderProgram): ProjectBlock {
  return { id: newId(), language: "ladder", program };
}

export function fbdBlock(program: FbdProgram): ProjectBlock {
  return { id: newId(), language: "fbd", program };
}

/** A new, empty block. */
export function createProjectBlock(language: Language, kind: BlockKind, name: string): ProjectBlock {
  if (language === "st") return stBlock(stTemplate(kind, name));
  const extra = kind === "program" ? {} : kind === "function" ? { kind, returnType: "BOOL" } : { kind };
  return language === "ladder" ? ladderBlock({ ...newProgram(name), ...extra }) : fbdBlock({ ...newFbdProgram(name), ...extra });
}

function stTemplate(kind: BlockKind, name: string): string {
  switch (kind) {
    case "program":
      return ST_MAIN.replace("Main", name);
    case "function_block":
      return `FUNCTION_BLOCK ${name}
VAR_INPUT
END_VAR
VAR_OUTPUT
END_VAR
VAR
END_VAR

END_FUNCTION_BLOCK
`;
    case "function":
      return `FUNCTION ${name} : BOOL
VAR_INPUT
END_VAR

    ${name} := FALSE;
END_FUNCTION
`;
  }
}

export interface BlockInfo {
  /** Name of the first unit (PROGRAM, FUNCTION_BLOCK, FUNCTION) in the block. */
  name: string;
  /** `null`: an ST block with only types or global variables. */
  kind: BlockKind | null;
}

const UNIT = /\b(PROGRAM|FUNCTION_BLOCK|FUNCTION)\s+"?([A-Za-z_]\w*)/i;

/** Removes comments and strings, keeping offsets. */
function blank(source: string): string {
  return source.replace(/\(\*[\s\S]*?\*\)|\/\/[^\n]*|'(?:\$.|[^'$])*'/g, (m) => m.replace(/[^\n]/g, " "));
}

/** All units declared in ST source, in order. */
export function stUnits(source: string): { kind: BlockKind; name: string }[] {
  const re = new RegExp(UNIT.source, "gi");
  return [...blank(source).matchAll(re)].map((m) => ({
    kind: m[1].toUpperCase() === "PROGRAM" ? "program" : m[1].toUpperCase() === "FUNCTION" ? "function" : "function_block",
    name: m[2],
  }));
}

export function blockInfo(block: ProjectBlock): BlockInfo {
  if (block.language !== "st") return { name: block.program.name.trim(), kind: block.program.kind ?? "program" };
  const first = stUnits(block.source)[0];
  if (first) return first;
  const text = blank(block.source);
  return { name: /\bTYPE\b/i.test(text) ? "TYPE" : /\bVAR_GLOBAL\b/i.test(text) ? "VAR_GLOBAL" : "ST", kind: null };
}

// ─── Files ──────────────────────────────────────────────────────────────────

/** Parses a saved project. Throws with a readable message. */
export function parseProject(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("not a project (invalid JSON)");
  }
  const p = data as Partial<Project> & { blocks?: unknown[] };
  if (p?.format !== "plcloud-project") throw new Error("not a PLCloud project");
  if (p.version !== 1) throw new Error(`unsupported project format version ${String(p.version)}`);
  const blocks = (p.blocks ?? []).map((raw, i): ProjectBlock => {
    const b = raw as { language?: string; source?: unknown; program?: unknown };
    const where = `block ${i + 1}`;
    try {
      if (b.language === "st") return stBlock(typeof b.source === "string" ? b.source : "");
      if (b.language === "ladder") return ladderBlock(parseProgram(JSON.stringify(b.program)));
      if (b.language === "fbd") return fbdBlock(parseFbdProgram(JSON.stringify(b.program)));
    } catch (e) {
      throw new Error(`${where}: ${e instanceof Error ? e.message : String(e)}`);
    }
    throw new Error(`${where}: unknown language '${String(b.language)}'`);
  });
  return {
    format: "plcloud-project",
    version: 1,
    name: p.name ?? "Project",
    comment: p.comment ?? "",
    tags: (p.tags ?? []).map(parseVariable),
    blocks,
  };
}

export function serializeProject(project: Project): string {
  const blocks = project.blocks.map((b) => {
    if (b.language === "st") return { language: "st", source: b.source };
    const program = JSON.parse(b.language === "ladder" ? serializeProgram(b.program) : serializeFbdProgram(b.program)) as unknown;
    return { language: b.language, program };
  });
  const { format, version, name, comment, tags } = project;
  return `${JSON.stringify({ format, version, name, comment, tags, blocks }, null, 2)}\n`;
}

/** A block saved on its own (`.st`, `.lad.json`, `.fbd.json`). */
export function exportBlock(block: ProjectBlock): { text: string; extension: string } {
  if (block.language === "st") return { text: block.source, extension: ".st" };
  if (block.language === "ladder") return { text: serializeProgram(block.program), extension: ".lad.json" };
  return { text: serializeFbdProgram(block.program), extension: ".fbd.json" };
}

/** What an opened file holds: a whole project or a single block. */
export function parseFile(name: string, text: string): { project: Project } | { block: ProjectBlock } {
  const json = /\.json$/i.test(name) || text.trimStart().startsWith("{");
  if (!json) return { block: stBlock(text) };
  const format = /"format"\s*:\s*"([\w-]+)"/.exec(text)?.[1];
  if (format === "plcloud-project") return { project: parseProject(text) };
  if (format === "plcloud-fbd") return { block: fbdBlock(parseFbdProgram(text)) };
  return { block: ladderBlock(parseProgram(text)) };
}

/** A name not used by another block: `Motor`, `Motor_2`, ... */
export function uniqueName(project: Project, wanted: string): string {
  const used = new Set(project.blocks.map((b) => blockInfo(b).name.toLowerCase()));
  if (!used.has(wanted.toLowerCase())) return wanted;
  for (let i = 2; ; i++) if (!used.has(`${wanted}_${i}`.toLowerCase())) return `${wanted}_${i}`;
}
