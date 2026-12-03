// A PLCloud project: one PLC (S7 CPU) with its program blocks (OB, FB, FC
// in SCL, LAD or FBD), data blocks and PLC tags, saved as one file.

import { type Variable, parseVariable } from "../graphical/codegen";
import type { BlockKind } from "../graphical/library";
import { type FbdProgram, newFbdProgram, parseFbdProgram, serializeFbdProgram } from "../fbd/model";
import { type LadderProgram, newId, newProgram, parseProgram, serializeProgram } from "../ladder/model";
import { type BlockPrefix, DEFAULT_DEVICE, type Device, cpuOf, prefixOf } from "./s7";

export type Language = "st" | "ladder" | "fbd";

export type ProjectBlock = (
  | { id: string; language: "st"; source: string }
  | { id: string; language: "ladder"; program: LadderProgram }
  | { id: string; language: "fbd"; program: FbdProgram }
) & {
  /** Block number: OB1, FB1, FC1. */
  number?: number;
};

/** A data block: global (its own variables) or the instance of a function block or timer. */
export interface DataBlock {
  id: string;
  name: string;
  number: number;
  comment: string;
  /** Function block (or timer, counter) it is an instance of; "" for a global DB. */
  instanceOf: string;
  /** Variables of a global DB. */
  variables: Variable[];
}

export interface Project {
  format: "plcloud-project";
  version: 1;
  name: string;
  comment: string;
  /** The PLC: name and CPU. */
  device: Device;
  /** Global variables (PLC tags), compiled to VAR_GLOBAL. */
  tags: Variable[];
  blocks: ProjectBlock[];
  dbs: DataBlock[];
}

export const PROJECT_EXTENSION = ".plcproj.json";

export function newProject(name = "Project", main: ProjectBlock = stBlock(ST_MAIN)): Project {
  return numbered({
    format: "plcloud-project",
    version: 1,
    name,
    comment: "",
    device: { ...DEFAULT_DEVICE },
    tags: [],
    blocks: [main],
    dbs: [],
  });
}

/** A new global or instance data block. */
export function newDataBlock(project: Project, name: string, instanceOf = ""): DataBlock {
  return { id: newId(), name, number: nextNumber(project, "DB"), comment: "", instanceOf, variables: [] };
}

/** Numbers in use for a block kind. */
function usedNumbers(project: Project, prefix: BlockPrefix): Set<number> {
  if (prefix === "DB") return new Set(project.dbs.map((d) => d.number));
  return new Set(
    project.blocks.filter((b) => prefixOf(blockInfo(b).kind) === prefix && b.number).map((b) => b.number as number),
  );
}

/** The lowest free number: OB1, FB1, ... */
export function nextNumber(project: Project, prefix: BlockPrefix): number {
  const used = usedNumbers(project, prefix);
  for (let n = 1; ; n++) if (!used.has(n)) return n;
}

/** Gives every block without a number the next free one. */
export function numbered(project: Project): Project {
  let p = project;
  const blocks = p.blocks.map((b) => b);
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].number) continue;
    const prefix = prefixOf(blockInfo(blocks[i]).kind);
    blocks[i] = { ...blocks[i], number: nextNumber({ ...p, blocks }, prefix) };
    p = { ...p, blocks };
  }
  return { ...p, blocks };
}

export const blockPrefix = (b: ProjectBlock): BlockPrefix => prefixOf(blockInfo(b).kind);
export const cpu = (p: Project) => cpuOf(p.device.cpu);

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
    const b = raw as { language?: string; source?: unknown; program?: unknown; number?: unknown };
    const where = `block ${i + 1}`;
    const number = typeof b.number === "number" && b.number > 0 ? { number: Math.floor(b.number) } : {};
    try {
      if (b.language === "st") return { ...stBlock(typeof b.source === "string" ? b.source : ""), ...number };
      if (b.language === "ladder") return { ...ladderBlock(parseProgram(JSON.stringify(b.program))), ...number };
      if (b.language === "fbd") return { ...fbdBlock(parseFbdProgram(JSON.stringify(b.program))), ...number };
    } catch (e) {
      throw new Error(`${where}: ${e instanceof Error ? e.message : String(e)}`);
    }
    throw new Error(`${where}: unknown language '${String(b.language)}'`);
  });
  const device = (p.device ?? {}) as Partial<Device>;
  const dbs = ((p.dbs ?? []) as Partial<DataBlock>[]).map((d, i) => ({
    id: newId(),
    name: typeof d.name === "string" ? d.name : `Data_block_${i + 1}`,
    number: typeof d.number === "number" && d.number > 0 ? Math.floor(d.number) : 0,
    comment: typeof d.comment === "string" ? d.comment : "",
    instanceOf: typeof d.instanceOf === "string" ? d.instanceOf : "",
    variables: (Array.isArray(d.variables) ? d.variables : []).map(parseVariable),
  }));
  const project: Project = {
    format: "plcloud-project",
    version: 1,
    name: p.name ?? "Project",
    comment: p.comment ?? "",
    device: {
      name: typeof device.name === "string" && device.name ? device.name : DEFAULT_DEVICE.name,
      cpu: cpuOf(device.cpu).id,
    },
    tags: (p.tags ?? []).map(parseVariable),
    blocks,
    dbs: [],
  };
  // Data blocks without a number get the next free one.
  for (const d of dbs) project.dbs.push({ ...d, number: d.number || nextNumber(project, "DB") });
  return numbered(project);
}

export function serializeProject(project: Project): string {
  const blocks = project.blocks.map((b) => {
    const number = b.number ? { number: b.number } : {};
    if (b.language === "st") return { language: "st", ...number, source: b.source };
    const program = JSON.parse(b.language === "ladder" ? serializeProgram(b.program) : serializeFbdProgram(b.program)) as unknown;
    return { language: b.language, ...number, program };
  });
  const dbs = project.dbs.map(({ name, number, comment, instanceOf, variables }) =>
    instanceOf ? { name, number, comment, instanceOf } : { name, number, comment, variables },
  );
  const { format, version, name, comment, device, tags } = project;
  return `${JSON.stringify({ format, version, name, comment, device, tags, blocks, dbs }, null, 2)}\n`;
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
  const used = new Set([
    ...project.blocks.map((b) => blockInfo(b).name.toLowerCase()),
    ...project.dbs.map((d) => d.name.toLowerCase()),
    ...project.tags.map((t) => t.name.trim().toLowerCase()),
  ]);
  if (!used.has(wanted.toLowerCase())) return wanted;
  for (let i = 2; ; i++) if (!used.has(`${wanted}_${i}`.toLowerCase())) return `${wanted}_${i}`;
}
