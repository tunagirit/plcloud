// A PLCloud project, organised like an S7-200 project: one CPU, the
// program blocks (MAIN and subroutines SBR_0, SBR_1, … in LAD or FBD),
// the symbol table, the status chart and the data block (V memory).

import { type FbdProgram, newFbdProgram, parseFbdProgram, serializeFbdProgram } from "../fbd/model";
import { type LadderProgram, newId, newProgram, parseProgram, serializeProgram } from "../ladder/model";
import { DEFAULT_CPU, type Symbol, cpuOf } from "./s7200";
import { type StlProgram, newStlProgram, parseStlProgram, serializeStlProgram } from "../stl/model";

export type Language = "ladder" | "fbd" | "stl";

/** MAIN (the main program, OB1) or a subroutine (SBR_n). */
export type BlockKind = "main" | "sbr";

export type ProjectBlock = (
  | { id: string; language: "ladder"; program: LadderProgram }
  | { id: string; language: "fbd"; program: FbdProgram }
  | { id: string; language: "stl"; program: StlProgram }
) & {
  kind: BlockKind;
  /** Subroutine number (SBR_0 is 0); 1 for MAIN (OB1). */
  number: number;
};

/** One line of the data block: an initial value in V memory. */
export interface DataLine {
  address: string;
  value: string;
  comment: string;
}

/** Display format of a status chart row. */
export type ChartFormat = "auto" | "signed" | "unsigned" | "hex" | "binary";

export interface ChartRow {
  /** Address or symbol. */
  address: string;
  format: ChartFormat;
}

export interface Project {
  format: "plcloud-s7200";
  version: 1;
  name: string;
  comment: string;
  /** One of `CPUS`. */
  cpu: string;
  blocks: ProjectBlock[];
  symbols: Symbol[];
  chart: ChartRow[];
  data: DataLine[];
}

export const PROJECT_EXTENSION = ".plc200.json";

/** Name of a block: MAIN, SBR_0, … */
export function blockName(b: { kind: BlockKind; number: number }): string {
  return b.kind === "main" ? "MAIN" : `SBR_${b.number}`;
}

/** "MAIN (OB1)", "SBR_0 (SBR0)" */
export function blockTitle(b: { kind: BlockKind; number: number }): string {
  return b.kind === "main" ? "MAIN (OB1)" : `SBR_${b.number} (SBR${b.number})`;
}

export function createBlock(kind: BlockKind, number: number, language: Language): ProjectBlock {
  const name = blockName({ kind, number });
  if (language === "stl") return { id: newId(), kind, number, language, program: newStlProgram(name) };
  return language === "ladder"
    ? { id: newId(), kind, number, language, program: newProgram(name) }
    : { id: newId(), kind, number, language, program: newFbdProgram(name) };
}

export function newProject(name = "Project1", cpu = DEFAULT_CPU, language: Language = "ladder"): Project {
  return {
    format: "plcloud-s7200",
    version: 1,
    name,
    comment: "",
    cpu: cpuOf(cpu).id,
    blocks: [createBlock("main", 1, language)],
    symbols: [],
    chart: [],
    data: [],
  };
}

/** The lowest free subroutine number. */
export function nextSubroutine(project: Project): number {
  const used = new Set(project.blocks.filter((b) => b.kind === "sbr").map((b) => b.number));
  for (let n = 0; ; n++) if (!used.has(n)) return n;
}

export const cpu = (p: Project) => cpuOf(p.cpu);

// ─── Files ──────────────────────────────────────────────────────────────────

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const FORMATS: ChartFormat[] = ["auto", "signed", "unsigned", "hex", "binary"];

/** Parses a saved project. Throws with a readable message. */
export function parseProject(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("not a project (invalid JSON)");
  }
  const p = data as Record<string, unknown>;
  if (p?.format !== "plcloud-s7200") throw new Error("not a PLCloud S7-200 project");
  if (p.version !== 1) throw new Error(`unsupported project format version ${String(p.version)}`);
  const blocks = (Array.isArray(p.blocks) ? p.blocks : []).map((raw, i): ProjectBlock => {
    const b = raw as { language?: string; kind?: string; number?: unknown; program?: unknown };
    const kind: BlockKind = b.kind === "sbr" ? "sbr" : "main";
    const number = typeof b.number === "number" && b.number >= 0 ? Math.floor(b.number) : kind === "main" ? 1 : i;
    const name = blockName({ kind, number });
    try {
      if (b.language === "ladder") return { id: newId(), kind, number, language: "ladder", program: { ...parseProgram(JSON.stringify(b.program)), name } };
      if (b.language === "fbd") return { id: newId(), kind, number, language: "fbd", program: { ...parseFbdProgram(JSON.stringify(b.program)), name } };
      if (b.language === "stl") return { id: newId(), kind, number, language: "stl", program: { ...parseStlProgram(JSON.stringify(b.program)), name } };
    } catch (e) {
      throw new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
    throw new Error(`${name}: unknown language '${String(b.language)}'`);
  });
  if (!blocks.some((b) => b.kind === "main")) blocks.unshift(createBlock("main", 1, "ladder"));
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  return {
    format: "plcloud-s7200",
    version: 1,
    name: str(p.name, "Project1"),
    comment: str(p.comment),
    cpu: cpuOf(str(p.cpu)).id,
    blocks,
    symbols: list(p.symbols).map((s) => ({ name: str(s.name), address: str(s.address), comment: str(s.comment) })),
    chart: list(p.chart).map((r) => ({
      address: str(r.address),
      format: FORMATS.includes(r.format as ChartFormat) ? (r.format as ChartFormat) : "auto",
    })),
    data: list(p.data).map((d) => ({ address: str(d.address), value: str(d.value), comment: str(d.comment) })),
  };
}

export function serializeProject(project: Project): string {
  const blocks = project.blocks.map((b) => {
    const text = b.language === "ladder" ? serializeProgram(b.program) : b.language === "fbd" ? serializeFbdProgram(b.program) : serializeStlProgram(b.program);
    const program = JSON.parse(text) as unknown;
    return { kind: b.kind, number: b.number, language: b.language, program };
  });
  const { format, version, name, comment, cpu, symbols, chart, data } = project;
  return `${JSON.stringify({ format, version, name, comment, cpu, blocks, symbols, chart, data }, null, 2)}\n`;
}
